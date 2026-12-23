//! Keeps the vault's key in the operating system's keychain, so it opens without a password.
//!
//! The entry stays on this computer. It is the vault's key, not the password, and never touches
//! the synced folder.

use keyring::{Entry, Error};

const SERVICE: &str = "com.envault.app";

fn entry(account_id: &str) -> Result<Entry, String> {
    Entry::new(SERVICE, account_id).map_err(describe)
}

pub fn load(account_id: &str) -> Option<String> {
    entry(account_id).ok()?.get_password().ok()
}

pub fn save(account_id: &str, key: &str) -> Result<(), String> {
    let entry = entry(account_id)?;
    entry.set_password(key).map_err(describe)?;
    // Some platforms accept writes they don't keep.
    match entry.get_password() {
        Ok(stored) if stored == key => Ok(()),
        _ => Err("Your system keychain did not keep the key".into()),
    }
}

pub fn remove(account_id: &str) -> Result<(), String> {
    match entry(account_id)?.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(e) => Err(describe(e)),
    }
}

fn describe(error: Error) -> String {
    format!("Your system keychain is not available ({error})")
}
