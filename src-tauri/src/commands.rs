//! The commands the UI can call. All of them run off the main thread, so the window never freezes
//! while a password is being hashed or a file written.

use std::{fs, io::Write, path::Path};

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use envault_core::{dotenv, vault::Export, Error, HistoryEntry, Item, Snapshot, Status, Vault};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::{clipboard::Clipboard, keychain, paths, AppState};

const MAX_ENV_FILE_BYTES: u64 = 1024 * 1024;

#[derive(Debug, Serialize)]
pub struct CommandError {
    code: &'static str,
    message: String,
}

impl From<Error> for CommandError {
    fn from(error: Error) -> Self {
        let code = match error {
            Error::Locked => "locked",
            Error::WrongPassword => "wrongPassword",
            _ => "other",
        };
        Self { code, message: error.to_string() }
    }
}

impl From<String> for CommandError {
    fn from(message: String) -> Self {
        Self { code: "other", message }
    }
}

type Result<T> = std::result::Result<T, CommandError>;

// ── Account ─────────────────────────────────────────────────────────────────────────────────

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bootstrap {
    status: Status,
    folder: String,
    auto_unlock: bool,
    /// Whether files from EnVault 1.x are still around, and whether one holds the password.
    has_legacy_files: bool,
    has_plaintext_password: bool,
}

/// Called when the UI starts and whenever the account's state may have changed. Opens the vault
/// right away if the user has allowed this computer to.
#[tauri::command(async)]
pub fn bootstrap(try_auto_unlock: bool, state: State<AppState>) -> Bootstrap {
    let mut engine = state.engine();

    if try_auto_unlock && engine.status() == Status::Legacy {
        // Whoever used 1.x without a password shouldn't suddenly be asked for one.
        if let Some(password) = read_legacy_password() {
            if engine.unlock(&password).is_ok() {
                let _ = remember_key(&engine);
            }
        }
    }
    let device_key = engine.account_id().ok().and_then(|id| keychain::load(&id));
    if let (true, Status::Locked, Some(key)) = (try_auto_unlock, engine.status(), &device_key) {
        let _ = engine.unlock_with_device_key(key);
    }

    let has_plaintext_password = paths::legacy_password_file().exists();
    Bootstrap {
        status: engine.status(),
        folder: engine.folder().display().to_string(),
        auto_unlock: device_key.is_some(),
        has_legacy_files: engine.has_legacy_file() || has_plaintext_password,
        has_plaintext_password,
    }
}

#[tauri::command(async)]
pub fn create_vault(password: String, state: State<AppState>) -> Result<()> {
    Ok(state.engine().create(&password)?)
}

#[tauri::command(async)]
pub fn unlock(password: String, state: State<AppState>) -> Result<()> {
    Ok(state.engine().unlock(&password)?)
}

#[tauri::command(async)]
pub fn lock(state: State<AppState>) {
    state.engine().lock();
}

#[tauri::command(async)]
pub fn change_password(current: String, new: String, state: State<AppState>) -> Result<()> {
    Ok(state.engine().change_password(&current, &new)?)
}

#[tauri::command(async)]
pub fn set_auto_unlock(enabled: bool, state: State<AppState>) -> Result<()> {
    let engine = state.engine();
    if enabled {
        remember_key(&engine)
    } else {
        Ok(keychain::remove(&engine.account_id()?)?)
    }
}

fn remember_key(engine: &envault_core::Engine) -> Result<()> {
    Ok(keychain::save(&engine.account_id()?, &engine.device_key()?)?)
}

/// Deletes what EnVault 1.x left in the vault folder.
///
/// Requires the password: for someone who has been using 1.x's "YOLO mode", the file being deleted
/// may be the only place it is still written down.
#[tauri::command(async)]
pub fn delete_legacy_files(password: String, state: State<AppState>) -> Result<()> {
    let engine = state.engine();
    engine.verify_password(&password)?;
    if engine.has_legacy_file() {
        engine.delete_legacy_file()?;
    }
    let password_file = paths::legacy_password_file();
    if password_file.exists() {
        fs::remove_file(password_file).map_err(|e| format!("Could not delete the old password file: {e}"))?;
    }
    Ok(())
}

fn read_legacy_password() -> Option<String> {
    #[derive(Deserialize)]
    struct LegacyPassword {
        enabled: bool,
        token: String,
    }
    let text = fs::read_to_string(paths::legacy_password_file()).ok()?;
    let file: LegacyPassword = serde_json::from_str(&text).ok()?;
    file.enabled.then(|| B64.decode(file.token).ok())?.and_then(|bytes| String::from_utf8(bytes).ok())
}

// ── Items and vaults ────────────────────────────────────────────────────────────────────────

#[tauri::command(async)]
pub fn snapshot(state: State<AppState>) -> Result<Snapshot> {
    Ok(state.engine().snapshot()?)
}

#[tauri::command(async)]
pub fn get_item(id: String, state: State<AppState>) -> Result<Item> {
    Ok(state.engine().item(&id)?)
}

#[tauri::command(async)]
pub fn reveal_field(item_id: String, field_id: String, state: State<AppState>) -> Result<String> {
    Ok(state.engine().field_value(&item_id, &field_id)?)
}

#[tauri::command(async)]
pub fn field_history(item_id: String, field_id: String, state: State<AppState>) -> Result<Vec<HistoryEntry>> {
    Ok(state.engine().field_history(&item_id, &field_id)?)
}

#[tauri::command(async)]
pub fn save_item(item: Item, state: State<AppState>) -> Result<Item> {
    Ok(state.engine().save_item(item)?)
}

#[tauri::command(async)]
pub fn set_favorite(id: String, favorite: bool, state: State<AppState>) -> Result<Item> {
    Ok(state.engine().set_favorite(&id, favorite)?)
}

#[tauri::command(async)]
pub fn set_trashed(id: String, trashed: bool, state: State<AppState>) -> Result<Item> {
    Ok(state.engine().set_trashed(&id, trashed)?)
}

#[tauri::command(async)]
pub fn move_item(id: String, vault_id: String, state: State<AppState>) -> Result<Item> {
    Ok(state.engine().move_item(&id, &vault_id)?)
}

#[tauri::command(async)]
pub fn delete_item(id: String, state: State<AppState>) -> Result<()> {
    Ok(state.engine().delete_item(&id)?)
}

#[tauri::command(async)]
pub fn save_vault(vault: Vault, state: State<AppState>) -> Result<Vault> {
    Ok(state.engine().save_vault(vault)?)
}

#[tauri::command(async)]
pub fn delete_vault(id: String, state: State<AppState>) -> Result<()> {
    Ok(state.engine().delete_vault(&id)?)
}

// ── .env files ──────────────────────────────────────────────────────────────────────────────

#[tauri::command(async)]
pub fn parse_env(text: String) -> Vec<dotenv::Entry> {
    dotenv::parse(&text)
}

/// Lets the user choose a file and returns its text, or `None` if they cancelled.
#[tauri::command(async)]
pub fn pick_env_file(app: AppHandle) -> Result<Option<String>> {
    // No filter: on macOS, one would grey out dotfiles such as `.env.local`.
    let picked = app.dialog().file().set_title("Import .env file").blocking_pick_file();
    let Some(FilePath::Path(path)) = picked else { return Ok(None) };
    let read = || -> std::io::Result<Vec<u8>> {
        if fs::metadata(&path)?.len() > MAX_ENV_FILE_BYTES {
            return Err(std::io::Error::other("it is larger than 1 MB"));
        }
        fs::read(&path)
    };
    let bytes = read().map_err(|e| format!("Could not read the file: {e}"))?;
    let text = String::from_utf8(bytes).map_err(|_| "This is not a text file".to_string())?;
    Ok(Some(text))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportScope {
    vault_id: String,
    item_id: Option<String>,
    environment: String,
}

impl ExportScope {
    fn render(&self, state: &AppState) -> Result<Export> {
        Ok(state.engine().export(&self.vault_id, self.item_id.as_deref(), &self.environment)?)
    }
}

/// What an export would contain, without its text.
#[derive(Serialize)]
pub struct ExportSummary {
    count: usize,
    conflicts: Vec<String>,
}

#[tauri::command(async)]
pub fn export_env(scope: ExportScope, state: State<AppState>) -> Result<ExportSummary> {
    let Export { count, conflicts, .. } = scope.render(&state)?;
    Ok(ExportSummary { count, conflicts })
}

#[tauri::command(async)]
pub fn copy_env(
    scope: ExportScope,
    clear_after_secs: u64,
    app: AppHandle,
    state: State<AppState>,
    clipboard: State<Clipboard>,
) -> Result<usize> {
    let export = scope.render(&state)?;
    clipboard.copy(&app, export.text, clear_after_secs)?;
    Ok(export.count)
}

/// Asks where to save, and returns the path, or `None` if the user cancelled.
#[tauri::command(async)]
pub fn save_env_file(scope: ExportScope, app: AppHandle, state: State<AppState>) -> Result<Option<String>> {
    let export = scope.render(&state)?;
    let name = match scope.environment.trim().to_lowercase().as_str() {
        "default" => ".env".to_string(),
        environment => format!(".env.{}", environment.replace(|c: char| !c.is_alphanumeric(), "-")),
    };
    let picked = app.dialog().file().set_title("Export .env file").set_file_name(name).blocking_save_file();
    let Some(FilePath::Path(path)) = picked else { return Ok(None) };
    write_private(&path, &export.text).map_err(|e| format!("Could not write the file: {e}"))?;
    Ok(Some(path.display().to_string()))
}

/// Writes a file only its owner can read.
fn write_private(path: &Path, text: &str) -> std::io::Result<()> {
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(path)?.write_all(text.as_bytes())
}

// ── Clipboard ───────────────────────────────────────────────────────────────────────────────

/// Copies a field without its value ever reaching the UI.
#[tauri::command(async)]
pub fn copy_field(
    item_id: String,
    field_id: String,
    clear_after_secs: u64,
    app: AppHandle,
    state: State<AppState>,
    clipboard: State<Clipboard>,
) -> Result<()> {
    let value = state.engine().field_value(&item_id, &field_id)?;
    Ok(clipboard.copy(&app, value, clear_after_secs)?)
}

/// Copies something the UI already has, such as a variable's name or a previous value.
#[tauri::command(async)]
pub fn copy_text(
    text: String,
    clear_after_secs: u64,
    app: AppHandle,
    clipboard: State<Clipboard>,
) -> Result<()> {
    Ok(clipboard.copy(&app, text, clear_after_secs)?)
}
