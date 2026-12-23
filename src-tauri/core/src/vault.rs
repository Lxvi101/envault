//! The unlocked vault: everything the app can do with its data.

use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs, mem,
    path::{Path, PathBuf},
};

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use chrono::Utc;
use serde::Serialize;
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

use crate::{
    crypto::{random_salt, Kdf, SymmetricKey},
    dotenv, legacy,
    model::{new_id, Environment, Field, HistoryEntry, Item, Vault, HISTORY_LIMIT},
    store::{Account, Kind, Record, Store, DIRECTORY, FORMAT},
    Error, Result,
};

pub const MIN_PASSWORD_LENGTH: usize = 8;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    /// Nothing here yet.
    New,
    /// Only an EnVault 1.x vault exists. Unlocking it upgrades it.
    Legacy,
    /// Items exist but the account file doesn't: most likely still syncing. Creating a new
    /// account now would make those items permanently unreadable.
    Incomplete,
    Locked,
    Unlocked,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub vaults: Vec<Vault>,
    /// Items with their secret values withheld.
    pub items: Vec<Item>,
    /// Items that exist but can't be read: damaged, or not downloaded by the sync service yet.
    pub unreadable: usize,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Export {
    pub text: String,
    pub count: usize,
    /// Keys that several items define with different values. Only the last one takes effect.
    pub conflicts: Vec<String>,
}

/// A decrypted object, and the exact ciphertext it came from. Comparing that ciphertext with the
/// file on disk tells us whether another computer has changed it since.
struct Loaded<T> {
    value: T,
    seen: String,
}

struct Session {
    user_key: SymmetricKey,
    items: HashMap<String, Loaded<Item>>,
    vaults: HashMap<String, Loaded<Vault>>,
    unreadable: HashSet<String>,
}

pub struct Engine {
    folder: PathBuf,
    store: Store,
    session: Option<Session>,
}

impl Engine {
    /// `folder` is the directory that holds (or will hold) the vault.
    pub fn new(folder: impl Into<PathBuf>) -> Self {
        let folder = folder.into();
        Self { store: Store::new(folder.join(DIRECTORY)), folder, session: None }
    }

    pub fn folder(&self) -> &Path {
        &self.folder
    }

    fn legacy_file(&self) -> PathBuf {
        self.folder.join(legacy::VAULT_FILE)
    }

    pub fn has_legacy_file(&self) -> bool {
        self.legacy_file().exists()
    }

    pub fn status(&self) -> Status {
        if self.session.is_some() {
            Status::Unlocked
        } else if self.store.has_account() {
            Status::Locked
        } else if self.store.has_any_data() {
            Status::Incomplete
        } else if self.has_legacy_file() {
            Status::Legacy
        } else {
            Status::New
        }
    }

    // ── Account ─────────────────────────────────────────────────────────────────────────────

    pub fn create(&mut self, password: &str) -> Result<()> {
        match self.status() {
            Status::New => {}
            Status::Incomplete => return Err(incomplete()),
            _ => return Err(Error::Invalid("A vault already exists here".into())),
        }
        check_password_strength(password)?;
        let vault = Vault {
            id: new_id(),
            name: "Personal".into(),
            icon: String::new(),
            color: String::new(),
            created_at: Utc::now(),
        };
        let user_key = self.initialize(password, &vault, &[])?;
        self.open_session(user_key)
    }

    pub fn unlock(&mut self, password: &str) -> Result<()> {
        match self.status() {
            Status::Legacy => {
                let (vault, items) = legacy::read(&self.legacy_file(), password)?;
                let user_key = self.initialize(password, &vault, &items)?;
                self.open_session(user_key)
            }
            Status::Locked | Status::Unlocked => {
                let user_key = self.unwrap_user_key(password)?;
                self.open_session(user_key)
            }
            Status::Incomplete => Err(incomplete()),
            Status::New => Err(Error::NotFound("Vault")),
        }
    }

    /// Unlocks with a key previously returned by [`Engine::device_key`].
    pub fn unlock_with_device_key(&mut self, encoded: &str) -> Result<()> {
        let user_key = SymmetricKey::from_base64(encoded)?;
        self.open_session(user_key)
    }

    /// The user key, for keeping in the operating system's keychain.
    pub fn device_key(&self) -> Result<Zeroizing<String>> {
        Ok(self.session()?.user_key.to_base64())
    }

    /// Identifies this vault, so that a keychain can hold keys for several.
    pub fn account_id(&self) -> Result<String> {
        self.store.read_account().map(|account| account.id)
    }

    pub fn lock(&mut self) {
        self.session = None;
    }

    pub fn verify_password(&self, password: &str) -> Result<()> {
        self.unwrap_user_key(password).map(drop)
    }

    /// Re-wraps the user key. The items themselves don't need to be re-encrypted.
    pub fn change_password(&mut self, current: &str, new: &str) -> Result<()> {
        check_password_strength(new)?;
        let user_key = self.unwrap_user_key(current)?;
        let id = self.store.read_account()?.id;
        self.store.write_account(&account(id, new, &user_key)?)
    }

    /// Deletes the EnVault 1.x file that upgrading leaves behind as a backup.
    pub fn delete_legacy_file(&self) -> Result<()> {
        self.session()?;
        fs::remove_file(self.legacy_file()).map_err(Error::io("Could not delete the old vault file"))
    }

    fn unwrap_user_key(&self, password: &str) -> Result<SymmetricKey> {
        let account = self.store.read_account()?;
        let salt = B64
            .decode(&account.salt)
            .map_err(|_| Error::Corrupt("account.json: bad salt".into()))?;
        account
            .kdf
            .stretch(password, &salt)?
            .unwrap(&account.protected_key)
            .map_err(|_| Error::WrongPassword)
    }

    /// Writes a complete new vault next to its final location, then moves it into place, so that
    /// an interrupted upgrade starts over instead of losing the items it hadn't reached.
    fn initialize(&self, password: &str, vault: &Vault, items: &[Item]) -> Result<SymmetricKey> {
        let staging = Store::new(self.folder.join(format!(".{DIRECTORY}.{}", new_id())));
        let user_key = SymmetricKey::generate();
        let result = (|| {
            staging.write(Kind::Vault, &Record::seal(&vault.id, vault, &user_key)?)?;
            for item in items {
                staging.write(Kind::Item, &Record::seal(&item.id, item, &user_key)?)?;
            }
            staging.write_account(&account(new_id(), password, &user_key)?)?;
            fs::rename(staging.root(), self.store.root())
                .map_err(Error::io("Could not create the vault"))
        })();
        if result.is_err() {
            let _ = fs::remove_dir_all(staging.root());
        }
        result.map(|()| user_key)
    }

    fn open_session(&mut self, user_key: SymmetricKey) -> Result<()> {
        let mut session = Session {
            user_key,
            items: HashMap::new(),
            vaults: HashMap::new(),
            unreadable: HashSet::new(),
        };
        session.reload(&self.store)?;
        // A device key from another vault decrypts nothing.
        if session.vaults.is_empty() && session.items.is_empty() && !session.unreadable.is_empty() {
            return Err(Error::Corrupt("none of the items could be decrypted".into()));
        }
        self.session = Some(session);
        Ok(())
    }

    fn session(&self) -> Result<&Session> {
        self.session.as_ref().ok_or(Error::Locked)
    }

    fn session_mut(&mut self) -> Result<(&Store, &mut Session)> {
        Ok((&self.store, self.session.as_mut().ok_or(Error::Locked)?))
    }

    // ── Reading ─────────────────────────────────────────────────────────────────────────────

    pub fn snapshot(&self) -> Result<Snapshot> {
        let session = self.session()?;
        let mut vaults: Vec<_> = session.vaults.values().map(|v| v.value.clone()).collect();
        vaults.sort_by(|a, b| (a.created_at, &a.id).cmp(&(b.created_at, &b.id)));
        Ok(Snapshot {
            vaults,
            items: session.items.values().map(|i| i.value.masked()).collect(),
            unreadable: session.unreadable.len(),
        })
    }

    /// Picks up changes made by other computers. Returns whether there were any.
    pub fn reload(&mut self) -> Result<bool> {
        let (store, session) = self.session_mut()?;
        session.reload(store)
    }

    /// The full item, including its secrets, for editing.
    pub fn item(&self, id: &str) -> Result<Item> {
        self.session()?.items.get(id).map(|i| i.value.clone()).ok_or(Error::NotFound("Item"))
    }

    pub fn field_value(&self, item_id: &str, field_id: &str) -> Result<String> {
        self.field(item_id, field_id).map(|field| field.value.clone().unwrap_or_default())
    }

    pub fn field_history(&self, item_id: &str, field_id: &str) -> Result<Vec<HistoryEntry>> {
        self.field(item_id, field_id).map(|field| field.history.clone())
    }

    fn field(&self, item_id: &str, field_id: &str) -> Result<&Field> {
        self.session()?
            .items
            .get(item_id)
            .ok_or(Error::NotFound("Item"))?
            .value
            .field(field_id)
            .ok_or(Error::NotFound("Field"))
    }

    // ── Items ───────────────────────────────────────────────────────────────────────────────

    /// Creates the item (when its id is empty) or updates it. Returns it with secrets withheld.
    pub fn save_item(&mut self, mut item: Item) -> Result<Item> {
        let (store, session) = self.session_mut()?;
        item.title = item.title.trim().to_string();
        if item.title.is_empty() {
            return Err(Error::Invalid("Give the item a title".into()));
        }
        if !session.vaults.contains_key(&item.vault_id) {
            return Err(Error::NotFound("Vault"));
        }

        let now = Utc::now();
        if item.id.is_empty() {
            item.id = new_id();
            item.created_at = now;
            carry_over_fields(&mut item, None)?;
        } else {
            let stored = session.items.get(&item.id).ok_or(Error::NotFound("Item"))?;
            item.created_at = stored.value.created_at;
            carry_over_fields(&mut item, Some(&stored.value))?;
        }
        item.updated_at = now;
        session.write_item(store, item)
    }

    pub fn set_favorite(&mut self, id: &str, favorite: bool) -> Result<Item> {
        self.modify(id, |item| item.favorite = favorite)
    }

    pub fn set_trashed(&mut self, id: &str, trashed: bool) -> Result<Item> {
        self.modify(id, |item| item.trashed_at = trashed.then(Utc::now))
    }

    pub fn move_item(&mut self, id: &str, vault_id: &str) -> Result<Item> {
        if !self.session()?.vaults.contains_key(vault_id) {
            return Err(Error::NotFound("Vault"));
        }
        self.modify(id, |item| item.vault_id = vault_id.to_string())
    }

    fn modify(&mut self, id: &str, change: impl FnOnce(&mut Item)) -> Result<Item> {
        let (store, session) = self.session_mut()?;
        let mut item =
            session.items.get(id).ok_or(Error::NotFound("Item"))?.value.clone();
        change(&mut item);
        session.write_item(store, item)
    }

    /// Permanently deletes an item. It has to be in the trash first.
    pub fn delete_item(&mut self, id: &str) -> Result<()> {
        let (store, session) = self.session_mut()?;
        let item = &session.items.get(id).ok_or(Error::NotFound("Item"))?.value;
        if item.trashed_at.is_none() {
            return Err(Error::Invalid("Move the item to the trash first".into()));
        }
        store.delete(Kind::Item, id)?;
        session.items.remove(id);
        Ok(())
    }

    // ── Vaults ──────────────────────────────────────────────────────────────────────────────

    pub fn save_vault(&mut self, mut vault: Vault) -> Result<Vault> {
        let (store, session) = self.session_mut()?;
        vault.name = vault.name.trim().to_string();
        if vault.name.is_empty() {
            return Err(Error::Invalid("Give the vault a name".into()));
        }
        if vault.id.is_empty() {
            vault.id = new_id();
            vault.created_at = Utc::now();
        } else {
            let stored = session.vaults.get(&vault.id).ok_or(Error::NotFound("Vault"))?;
            vault.created_at = stored.value.created_at;
        }
        let record = Record::seal(&vault.id, &vault, &session.user_key)?;
        store.write(Kind::Vault, &record)?;
        let loaded = Loaded { value: vault.clone(), seen: record.data.to_string() };
        session.vaults.insert(vault.id.clone(), loaded);
        Ok(vault)
    }

    /// Deletes an empty vault. Items in the trash count: they could still be restored into it.
    pub fn delete_vault(&mut self, id: &str) -> Result<()> {
        let (store, session) = self.session_mut()?;
        if !session.vaults.contains_key(id) {
            return Err(Error::NotFound("Vault"));
        }
        if session.vaults.len() == 1 {
            return Err(Error::Invalid("You need at least one vault".into()));
        }
        let remaining = session.items.values().filter(|i| i.value.vault_id == id).count();
        if remaining > 0 {
            return Err(Error::Invalid(format!(
                "This vault still has {remaining} item{} (including the trash). Move or delete them first.",
                if remaining == 1 { "" } else { "s" }
            )));
        }
        store.delete(Kind::Vault, id)?;
        session.vaults.remove(id);
        Ok(())
    }

    // ── .env ────────────────────────────────────────────────────────────────────────────────

    /// Renders one environment as `.env` text, for one item or for a whole vault.
    ///
    /// Each item contributes its shared ("default") fields, overridden by those of `environment`.
    pub fn export(&self, vault_id: &str, item_id: Option<&str>, environment: &str) -> Result<Export> {
        let session = self.session()?;
        let mut items: Vec<&Item> = session
            .items
            .values()
            .map(|loaded| &loaded.value)
            .filter(|item| match item_id {
                Some(id) => item.id == id,
                None => item.vault_id == vault_id && item.trashed_at.is_none(),
            })
            .collect();
        items.sort_by_key(|item| (item.title.to_lowercase(), item.id.clone()));

        let mut text = String::new();
        let mut values: BTreeMap<&str, &str> = BTreeMap::new();
        let mut conflicts: Vec<String> = Vec::new();
        for item in items {
            let fields = effective_fields(item, environment);
            if fields.is_empty() {
                continue;
            }
            if !text.is_empty() {
                text.push('\n');
            }
            if item_id.is_none() {
                text.push_str(&format!("# ── {} ──\n", item.title.replace(['\n', '\r'], " ")));
            }
            for field in fields {
                let value = field.value.as_deref().unwrap_or_default();
                dotenv::write_entry(&mut text, &field.key, value, &field.note);
                if values.insert(&field.key, value).is_some_and(|previous| previous != value)
                    && !conflicts.contains(&field.key)
                {
                    conflicts.push(field.key.clone());
                }
            }
        }
        Ok(Export { count: values.len(), text, conflicts })
    }
}

impl Session {
    fn reload(&mut self, store: &Store) -> Result<bool> {
        let mut changed = self.adopt_duplicates(store)?;
        let mut unreadable = HashSet::new();
        changed |= sync_kind(store, Kind::Item, &self.user_key, &mut self.items, &mut unreadable)?;
        changed |= sync_kind(store, Kind::Vault, &self.user_key, &mut self.vaults, &mut unreadable)?;
        changed |= unreadable != self.unreadable;
        self.unreadable = unreadable;
        Ok(changed)
    }

    /// Turns the extra files a sync service leaves after a conflict into visible items.
    fn adopt_duplicates(&mut self, store: &Store) -> Result<bool> {
        let duplicates = store.list(Kind::Item)?.duplicates;
        let mut adopted = false;
        for (path, record) in duplicates {
            let Ok(item) = record.open::<Item>(&self.user_key) else { continue };
            let original = store.read(Kind::Item, &record.id).ok().flatten();
            let same = original
                .and_then(|r| r.open::<Item>(&self.user_key).ok())
                .is_some_and(|original| original == item);
            if !same {
                self.keep_as_copy(store, item, &record)?;
                adopted = true;
            }
            let _ = fs::remove_file(path);
        }
        Ok(adopted)
    }

    /// Saves another computer's version of an item under a new id.
    fn keep_as_copy(&mut self, store: &Store, mut item: Item, source: &Record) -> Result<()> {
        // Deriving the id from the contents means every computer that notices the same conflict
        // creates the same copy.
        let digest = Sha256::digest(source.data.to_string());
        item.id = digest[..16].iter().map(|byte| format!("{byte:02x}")).collect();
        item.title = format!("{} (conflicted copy)", item.title);
        let record = Record::seal(&item.id, &item, &self.user_key)?;
        store.write(Kind::Item, &record)?;
        let loaded = Loaded { value: item, seen: record.data.to_string() };
        self.items.insert(loaded.value.id.clone(), loaded);
        Ok(())
    }

    fn write_item(&mut self, store: &Store, item: Item) -> Result<Item> {
        if let Some(on_disk) = store.read(Kind::Item, &item.id)? {
            let seen = self.items.get(&item.id).map(|loaded| loaded.seen.as_str());
            if seen != Some(on_disk.data.to_string().as_str()) {
                // Another computer saved this item since we loaded it. Keep both versions.
                if let Ok(theirs) = on_disk.open::<Item>(&self.user_key) {
                    self.keep_as_copy(store, theirs, &on_disk)?;
                }
            }
        }
        let record = Record::seal(&item.id, &item, &self.user_key)?;
        store.write(Kind::Item, &record)?;
        let masked = item.masked();
        self.items
            .insert(item.id.clone(), Loaded { value: item, seen: record.data.to_string() });
        Ok(masked)
    }
}

/// Brings `loaded` in line with the files on disk, decrypting only what changed.
fn sync_kind<T: serde::de::DeserializeOwned>(
    store: &Store,
    kind: Kind,
    user_key: &SymmetricKey,
    loaded: &mut HashMap<String, Loaded<T>>,
    unreadable: &mut HashSet<String>,
) -> Result<bool> {
    let listing = store.list(kind)?;
    let mut changed = false;
    let mut previous = mem::take(loaded);

    for record in listing.records {
        let seen = record.data.to_string();
        match previous.remove(&record.id) {
            Some(current) if current.seen == seen => {
                loaded.insert(record.id, current);
            }
            current => match record.open(user_key) {
                Ok(value) => {
                    changed = true;
                    loaded.insert(record.id, Loaded { value, seen });
                }
                Err(_) => {
                    unreadable.insert(record.id.clone());
                    // Keep showing the last good version instead of making the item vanish.
                    loaded.extend(current.map(|current| (record.id, current)));
                }
            },
        }
    }
    for id in listing.unreadable {
        loaded.extend(previous.remove(&id).map(|current| (id.clone(), current)));
        unreadable.insert(id);
    }
    // Whatever is left has no file any more.
    Ok(changed || !previous.is_empty())
}

/// Fills in what the UI doesn't send (withheld values, history) from the stored item, and records
/// replaced values.
fn carry_over_fields(item: &mut Item, stored: Option<&Item>) -> Result<()> {
    let now = Utc::now();
    let mut seen_ids = HashSet::new();
    for env in &mut item.environments {
        env.name = env.name.trim().to_string();
        if env.name.is_empty() {
            return Err(Error::Invalid("Give the environment a name".into()));
        }
        if env.id.is_empty() {
            env.id = new_id();
        }
        let mut keys = HashSet::new();
        for field in &mut env.fields {
            field.key = field.key.trim().to_string();
            if !dotenv::is_valid_key(&field.key) {
                return Err(Error::Invalid(format!(
                    "“{}” is not a valid variable name. Use letters, digits and underscores.",
                    field.key
                )));
            }
            if !keys.insert(field.key.clone()) {
                return Err(Error::Invalid(format!("{} is listed twice", field.key)));
            }

            let previous = stored.and_then(|item| item.field(&field.id));
            field.history = previous.map(|p| p.history.clone()).unwrap_or_default();
            let old = previous.and_then(|p| p.value.clone()).unwrap_or_default();
            let new = field.value.get_or_insert_with(|| old.clone());
            if *new != old && !old.is_empty() {
                field.history.insert(0, HistoryEntry { value: Some(old), replaced_at: now });
                field.history.truncate(HISTORY_LIMIT);
            }
            if field.id.is_empty() || !seen_ids.insert(field.id.clone()) {
                field.id = new_id();
            }
        }
    }
    Ok(())
}

fn effective_fields<'a>(item: &'a Item, environment: &str) -> Vec<&'a Field> {
    let matching = |filter: &dyn Fn(&Environment) -> bool| {
        item.environments.iter().filter(|env| filter(env)).flat_map(|env| &env.fields).collect::<Vec<_>>()
    };
    let specific = matching(&|env| env.is_named(environment) && !env.is_shared());
    let mut fields = matching(&Environment::is_shared);
    fields.retain(|shared| !specific.iter().any(|field| field.key == shared.key));
    fields.extend(specific);
    fields
}

fn account(id: String, password: &str, user_key: &SymmetricKey) -> Result<Account> {
    let kdf = Kdf::default();
    let salt = random_salt();
    let protected_key = kdf.stretch(password, &salt)?.wrap(user_key);
    Ok(Account { format: FORMAT, id, kdf, salt: B64.encode(salt), protected_key })
}

fn check_password_strength(password: &str) -> Result<()> {
    if password.chars().count() < MIN_PASSWORD_LENGTH {
        return Err(Error::Invalid(format!(
            "Use at least {MIN_PASSWORD_LENGTH} characters for your password"
        )));
    }
    Ok(())
}

fn incomplete() -> Error {
    Error::Invalid(
        "The vault folder is missing its account file. It is probably still syncing: wait for it to finish, then try again."
            .into(),
    )
}
