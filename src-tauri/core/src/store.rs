//! Encrypted records on disk, one file each.
//!
//! ```text
//! vault-v2/
//!   account.json        password parameters and the wrapped user key
//!   items/<id>.json     one encrypted item
//!   vaults/<id>.json    one encrypted vault (name, icon, colour)
//! ```
//!
//! The directory is meant to live in a synced folder. Separate files mean two computers editing
//! different items never conflict, and nothing in a file but its random id is readable.

use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

use serde::{de::DeserializeOwned, Deserialize, Serialize};
use zeroize::Zeroizing;

use crate::{
    crypto::{EncString, Kdf, SymmetricKey},
    Error, Result,
};

pub const FORMAT: u32 = 2;
pub const DIRECTORY: &str = "vault-v2";
const ACCOUNT_FILE: &str = "account.json";

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub format: u32,
    pub id: String,
    pub kdf: Kdf,
    pub salt: String,
    /// The user key, wrapped by the stretched master key.
    pub protected_key: EncString,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Kind {
    Item,
    Vault,
}

impl Kind {
    const ALL: [Kind; 2] = [Kind::Item, Kind::Vault];

    fn directory(self) -> &'static str {
        match self {
            Kind::Item => "items",
            Kind::Vault => "vaults",
        }
    }
}

/// An encrypted object. `data` holds the object's JSON, encrypted with `key`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Record {
    pub format: u32,
    pub id: String,
    pub key: EncString,
    pub data: EncString,
}

impl Record {
    pub fn seal<T: Serialize>(id: &str, value: &T, user_key: &SymmetricKey) -> Result<Record> {
        let json = Zeroizing::new(
            serde_json::to_vec(&Sealed { id, value }).map_err(|e| Error::Invalid(e.to_string()))?,
        );
        let item_key = SymmetricKey::generate();
        Ok(Record {
            format: FORMAT,
            id: id.to_string(),
            key: user_key.wrap(&item_key),
            data: item_key.encrypt(&json),
        })
    }

    pub fn open<T: DeserializeOwned>(&self, user_key: &SymmetricKey) -> Result<T> {
        let json = user_key.unwrap(&self.key)?.decrypt(&self.data)?;
        let sealed: Sealed<String, T> =
            serde_json::from_slice(&json).map_err(|e| Error::Corrupt(e.to_string()))?;
        // The id is authenticated along with the contents, so files can't be swapped around.
        if sealed.id != self.id {
            return Err(Error::Corrupt("record id does not match its contents".into()));
        }
        Ok(sealed.value)
    }
}

#[derive(Serialize, Deserialize)]
struct Sealed<I, T> {
    id: I,
    value: T,
}

/// What a directory scan found.
#[derive(Default)]
pub struct Listing {
    pub records: Vec<Record>,
    /// Ids whose files exist but can't be read right now: damaged, or not downloaded yet.
    pub unreadable: Vec<String>,
    /// Extra versions of a record, saved by the sync service under a name like `<id> 2.json` when
    /// two computers wrote the same file.
    pub duplicates: Vec<(PathBuf, Record)>,
}

#[derive(Clone, Debug)]
pub struct Store {
    root: PathBuf,
}

impl Store {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    fn account_path(&self) -> PathBuf {
        self.root.join(ACCOUNT_FILE)
    }

    fn record_path(&self, kind: Kind, id: &str) -> Result<PathBuf> {
        // Ids become file names, and they can arrive from the UI.
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return Err(Error::Invalid("Invalid id".into()));
        }
        Ok(self.root.join(kind.directory()).join(format!("{id}.json")))
    }

    pub fn has_account(&self) -> bool {
        self.account_path().exists()
    }

    /// True if there are records, including ones the sync service hasn't downloaded yet.
    pub fn has_any_data(&self) -> bool {
        let non_empty = |dir: PathBuf| {
            fs::read_dir(dir).is_ok_and(|mut entries| {
                entries.any(|e| e.is_ok_and(|e| record_file(&e.file_name().to_string_lossy()).is_some()))
            })
        };
        self.root.join(format!(".{ACCOUNT_FILE}.icloud")).exists()
            || Kind::ALL.iter().any(|kind| non_empty(self.root.join(kind.directory())))
    }

    pub fn read_account(&self) -> Result<Account> {
        let account: Account = read_json(&self.account_path())?;
        if account.format > FORMAT {
            return Err(Error::Invalid(
                "This vault was created by a newer version of EnVault. Update to open it.".into(),
            ));
        }
        Ok(account)
    }

    pub fn write_account(&self, account: &Account) -> Result<()> {
        write_json(&self.account_path(), account)
    }

    pub fn read(&self, kind: Kind, id: &str) -> Result<Option<Record>> {
        let path = self.record_path(kind, id)?;
        if path.exists() {
            read_json(&path).map(Some)
        } else {
            Ok(None)
        }
    }

    pub fn write(&self, kind: Kind, record: &Record) -> Result<()> {
        write_json(&self.record_path(kind, &record.id)?, record)
    }

    pub fn delete(&self, kind: Kind, id: &str) -> Result<()> {
        match fs::remove_file(self.record_path(kind, id)?) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                Err(Error::io("Could not delete the file")(e))
            }
            _ => Ok(()),
        }
    }

    pub fn list(&self, kind: Kind) -> Result<Listing> {
        let dir = self.root.join(kind.directory());
        if !dir.exists() {
            return Ok(Listing::default());
        }
        let mut listing = Listing::default();
        for entry in fs::read_dir(&dir).map_err(Error::io("Could not read the vault folder"))? {
            let entry = entry.map_err(Error::io("Could not read the vault folder"))?;
            let name = entry.file_name().to_string_lossy().into_owned();
            let Some((id, downloaded)) = record_file(&name) else { continue };
            match downloaded.then(|| read_json::<Record>(&entry.path())) {
                Some(Ok(record)) if record.id == id => listing.records.push(record),
                Some(Ok(record)) => listing.duplicates.push((entry.path(), record)),
                Some(Err(_)) | None => listing.unreadable.push(id.to_string()),
            }
        }
        Ok(listing)
    }
}

/// Splits a file name into the record id and whether its contents are on this computer.
/// iCloud replaces files it has offloaded with a `.name.icloud` placeholder.
fn record_file(name: &str) -> Option<(&str, bool)> {
    match name.strip_prefix('.') {
        Some(rest) => rest.strip_suffix(".json.icloud").map(|id| (id, false)),
        None => name.strip_suffix(".json").map(|id| (id, true)),
    }
}

fn read_json<T: DeserializeOwned>(path: &Path) -> Result<T> {
    let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let bytes = fs::read(path).map_err(Error::io(format!("Could not read {name}")))?;
    serde_json::from_slice(&bytes).map_err(|e| Error::Corrupt(format!("{name}: {e}")))
}

/// Writes through a temporary file, so a crash leaves either the old file or the new one.
fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<()> {
    let context = || Error::io("Could not save to the vault folder");
    let dir = path.parent().expect("vault files have a parent directory");
    fs::create_dir_all(dir).map_err(context())?;

    let json = serde_json::to_vec_pretty(value).map_err(|e| Error::Invalid(e.to_string()))?;
    let temporary = dir.join(format!(".{}.tmp", uuid::Uuid::new_v4()));
    let written = fs::File::create(&temporary)
        .and_then(|mut file| file.write_all(&json).and_then(|()| file.sync_all()))
        .and_then(|()| fs::rename(&temporary, path));
    if written.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    written.map_err(context())
}
