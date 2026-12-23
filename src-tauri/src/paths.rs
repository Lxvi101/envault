use std::path::PathBuf;

/// Where the vault lives. Set `ENVAULT_DIR` to keep it elsewhere, such as another synced folder.
pub fn vault_folder() -> PathBuf {
    if let Some(dir) = std::env::var_os("ENVAULT_DIR").filter(|dir| !dir.is_empty()) {
        return PathBuf::from(dir);
    }
    let home = dirs_next::home_dir().unwrap_or_else(|| PathBuf::from("."));
    if cfg!(target_os = "macos") {
        home.join("Library/Mobile Documents/com~apple~CloudDocs/EnVault")
    } else {
        home.join(".envault").join("data")
    }
}

/// EnVault 1.x kept the master password here, base64-encoded, when "YOLO mode" was on.
pub fn legacy_password_file() -> PathBuf {
    vault_folder().join(".yolo")
}
