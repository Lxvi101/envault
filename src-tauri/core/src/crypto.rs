//! Bitwarden's key hierarchy and `EncString` format.
//!
//! ```text
//! master password --Argon2id(salt)--> master key --HKDF-Expand--> stretched master key
//! stretched master key --wraps--> user key (random, 512 bit)
//! user key             --wraps--> item key (random, 512 bit, one per item)
//! item key             --encrypts--> item JSON
//! ```
//!
//! Everything is an `EncString` of type 2: AES-256-CBC with PKCS#7 padding, then HMAC-SHA256 over
//! `iv || ciphertext`, serialized as `2.<iv>|<ciphertext>|<mac>`.

use std::fmt;

use aes::cipher::{block_padding::Pkcs7, BlockDecryptMut, BlockEncryptMut, KeyIvInit};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use rand::{rngs::OsRng, RngCore};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use crate::{Error, Result};

type HmacSha256 = Hmac<Sha256>;

pub const SALT_LEN: usize = 16;
const IV_LEN: usize = 16;
const MAC_LEN: usize = 32;

/// A 512-bit key: 256 bits for encryption, 256 bits for authentication.
#[derive(Clone, Zeroize, ZeroizeOnDrop)]
pub struct SymmetricKey {
    enc: [u8; 32],
    mac: [u8; 32],
}

impl SymmetricKey {
    pub fn generate() -> Self {
        let mut key = Self { enc: [0; 32], mac: [0; 32] };
        OsRng.fill_bytes(&mut key.enc);
        OsRng.fill_bytes(&mut key.mac);
        key
    }

    pub fn from_bytes(bytes: &[u8]) -> Result<Self> {
        if bytes.len() != 64 {
            return Err(Error::Corrupt("unexpected key length".into()));
        }
        let mut key = Self { enc: [0; 32], mac: [0; 32] };
        key.enc.copy_from_slice(&bytes[..32]);
        key.mac.copy_from_slice(&bytes[32..]);
        Ok(key)
    }

    pub fn to_bytes(&self) -> Zeroizing<Vec<u8>> {
        Zeroizing::new([self.enc, self.mac].concat())
    }

    pub fn to_base64(&self) -> Zeroizing<String> {
        Zeroizing::new(B64.encode(self.to_bytes().as_slice()))
    }

    pub fn from_base64(encoded: &str) -> Result<Self> {
        let bytes = Zeroizing::new(
            B64.decode(encoded.trim())
                .map_err(|_| Error::Corrupt("key is not valid base64".into()))?,
        );
        Self::from_bytes(&bytes)
    }

    pub fn encrypt(&self, plaintext: &[u8]) -> EncString {
        let mut iv = [0u8; IV_LEN];
        OsRng.fill_bytes(&mut iv);
        self.encrypt_with_iv(plaintext, iv)
    }

    fn encrypt_with_iv(&self, plaintext: &[u8], iv: [u8; IV_LEN]) -> EncString {
        let data = cbc::Encryptor::<aes::Aes256>::new((&self.enc).into(), (&iv).into())
            .encrypt_padded_vec_mut::<Pkcs7>(plaintext);
        let mac = self.authenticate(&iv, &data).finalize().into_bytes().into();
        EncString { iv, data, mac }
    }

    /// Verifies the MAC before touching the ciphertext, so tampered data is never decrypted.
    pub fn decrypt(&self, enc: &EncString) -> Result<Zeroizing<Vec<u8>>> {
        self.authenticate(&enc.iv, &enc.data)
            .verify_slice(&enc.mac)
            .map_err(|_| Error::Corrupt("authentication failed".into()))?;
        cbc::Decryptor::<aes::Aes256>::new((&self.enc).into(), (&enc.iv).into())
            .decrypt_padded_vec_mut::<Pkcs7>(&enc.data)
            .map(Zeroizing::new)
            .map_err(|_| Error::Corrupt("bad padding".into()))
    }

    pub fn wrap(&self, key: &SymmetricKey) -> EncString {
        self.encrypt(&key.to_bytes())
    }

    pub fn unwrap(&self, wrapped: &EncString) -> Result<SymmetricKey> {
        SymmetricKey::from_bytes(&self.decrypt(wrapped)?)
    }

    fn authenticate(&self, iv: &[u8], data: &[u8]) -> HmacSha256 {
        let mut mac = HmacSha256::new_from_slice(&self.mac).expect("HMAC accepts any key length");
        mac.update(iv);
        mac.update(data);
        mac
    }
}

impl fmt::Debug for SymmetricKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("SymmetricKey(..)")
    }
}

/// Bitwarden's `AesCbc256_HmacSha256_B64` encrypted string.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EncString {
    iv: [u8; IV_LEN],
    data: Vec<u8>,
    mac: [u8; MAC_LEN],
}

impl fmt::Display for EncString {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "2.{}|{}|{}", B64.encode(self.iv), B64.encode(&self.data), B64.encode(self.mac))
    }
}

impl std::str::FromStr for EncString {
    type Err = Error;

    fn from_str(s: &str) -> Result<Self> {
        let bad = || Error::Corrupt("malformed encrypted string".into());
        let body = s.strip_prefix("2.").ok_or_else(bad)?;
        let parts = body
            .split('|')
            .map(|part| B64.decode(part).map_err(|_| bad()))
            .collect::<Result<Vec<_>>>()?;
        let [iv, data, mac]: [Vec<u8>; 3] = parts.try_into().map_err(|_| bad())?;
        Ok(Self {
            iv: iv.try_into().map_err(|_| bad())?,
            data,
            mac: mac.try_into().map_err(|_| bad())?,
        })
    }
}

impl Serialize for EncString {
    fn serialize<S: serde::Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        s.collect_str(self)
    }
}

impl<'de> Deserialize<'de> for EncString {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        String::deserialize(d)?.parse().map_err(serde::de::Error::custom)
    }
}

/// Password hashing parameters. Stored next to the wrapped key so they can be raised later.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Kdf {
    #[serde(rename_all = "camelCase")]
    Argon2id { iterations: u32, memory_mib: u32, parallelism: u32 },
}

impl Default for Kdf {
    /// Bitwarden's defaults.
    fn default() -> Self {
        Kdf::Argon2id { iterations: 3, memory_mib: 64, parallelism: 4 }
    }
}

impl Kdf {
    /// Derives the stretched master key that wraps the user key.
    pub fn stretch(&self, password: &str, salt: &[u8]) -> Result<SymmetricKey> {
        let Kdf::Argon2id { iterations, memory_mib, parallelism } = *self;
        // The parameters come from a file on disk, so refuse values that would exhaust memory.
        if !(1..=20).contains(&iterations)
            || !(1..=1024).contains(&memory_mib)
            || !(1..=16).contains(&parallelism)
        {
            return Err(Error::Corrupt("unsupported key derivation parameters".into()));
        }
        let params = Params::new(memory_mib * 1024, iterations, parallelism, Some(32))
            .map_err(|e| Error::Corrupt(e.to_string()))?;
        let mut master = Zeroizing::new([0u8; 32]);
        Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
            .hash_password_into(password.as_bytes(), salt, master.as_mut())
            .map_err(|e| Error::Corrupt(e.to_string()))?;
        Ok(stretch_master_key(&master))
    }
}

fn stretch_master_key(master: &[u8; 32]) -> SymmetricKey {
    let hkdf = Hkdf::<Sha256>::from_prk(master).expect("32 bytes is a valid PRK");
    let mut key = SymmetricKey { enc: [0; 32], mac: [0; 32] };
    hkdf.expand(b"enc", &mut key.enc).expect("valid length");
    hkdf.expand(b"mac", &mut key.mac).expect("valid length");
    key
}

pub fn random_salt() -> [u8; SALT_LEN] {
    let mut salt = [0; SALT_LEN];
    OsRng.fill_bytes(&mut salt);
    salt
}

#[cfg(test)]
mod tests {
    use super::*;

    fn counting_key() -> SymmetricKey {
        SymmetricKey::from_bytes(&(0..64).collect::<Vec<u8>>()).unwrap()
    }

    #[test]
    fn round_trips_through_the_string_form() {
        let key = SymmetricKey::generate();
        for plaintext in ["", "x", "exactly sixteen!", "sk-live-🔑\nmulti\nline"] {
            let encoded = key.encrypt(plaintext.as_bytes()).to_string();
            assert!(encoded.starts_with("2."));
            let decoded: EncString = encoded.parse().unwrap();
            assert_eq!(key.decrypt(&decoded).unwrap().as_slice(), plaintext.as_bytes());
        }
    }

    #[test]
    fn rejects_the_wrong_key_and_any_flipped_bit() {
        let key = SymmetricKey::generate();
        let enc = key.encrypt(b"secret");
        assert!(SymmetricKey::generate().decrypt(&enc).is_err());

        let mut tampered = enc.clone();
        tampered.data[0] ^= 1;
        assert!(key.decrypt(&tampered).is_err());
        let mut tampered = enc.clone();
        tampered.iv[0] ^= 1;
        assert!(key.decrypt(&tampered).is_err());
        let mut tampered = enc;
        tampered.mac[0] ^= 1;
        assert!(key.decrypt(&tampered).is_err());
    }

    #[test]
    fn rejects_malformed_strings() {
        for bad in ["", "2.", "0.AAAA|AAAA", "2.AAAA|AAAA|AAAA", "2.a|b", "2.!|!|!"] {
            assert!(bad.parse::<EncString>().is_err(), "accepted {bad:?}");
        }
    }

    // The expected values in the next two tests were produced by an independent implementation
    // (Python `cryptography` and `argon2-cffi`); see `core/tests/fixtures/vectors.py`.

    #[test]
    fn encryption_matches_independent_implementation() {
        let iv: [u8; 16] = std::array::from_fn(|i| 0xa0 + i as u8);
        let enc = counting_key().encrypt_with_iv(b"FAL_KEY=abc123", iv);
        assert_eq!(enc.to_string(), include_str!("../tests/fixtures/encstring.txt").trim());
    }

    #[test]
    fn key_derivation_matches_independent_implementation() {
        let salt: [u8; SALT_LEN] = std::array::from_fn(|i| i as u8);
        let key = Kdf::default().stretch("correct horse battery staple", &salt).unwrap();
        assert_eq!(key.to_base64().as_str(), include_str!("../tests/fixtures/kdf.txt").trim());
    }

    #[test]
    fn refuses_dangerous_kdf_parameters_from_disk() {
        for kdf in [
            Kdf::Argon2id { iterations: 0, memory_mib: 64, parallelism: 4 },
            Kdf::Argon2id { iterations: 3, memory_mib: 1_000_000, parallelism: 4 },
        ] {
            assert!(kdf.stretch("pw", &[0; 16]).is_err());
        }
    }
}
