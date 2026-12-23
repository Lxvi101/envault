//! Notices when a sync service brings in changes from another computer.

use std::{
    fs,
    sync::mpsc::{channel, RecvTimeoutError},
    thread,
    time::Duration,
};

use envault_core::store::DIRECTORY;
use notify::{Event, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter, Manager};

use crate::{paths, AppState};

/// Wait for the folder to be quiet for this long: sync services write many files at once.
const SETTLE: Duration = Duration::from_millis(400);

pub fn start(app: AppHandle) {
    thread::spawn(move || {
        if let Err(e) = watch(&app) {
            eprintln!("EnVault: not watching the vault folder for changes: {e}");
        }
    });
}

fn watch(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let folder = paths::vault_folder();
    fs::create_dir_all(&folder)?;
    let (events, incoming) = channel();
    let mut watcher = notify::recommended_watcher(events)?;
    watcher.watch(&folder, RecursiveMode::Recursive)?;

    let is_relevant = |event: notify::Result<Event>| {
        event.is_ok_and(|event| {
            !event.kind.is_access()
                && event.paths.iter().any(|path| path.components().any(|c| c.as_os_str() == DIRECTORY))
        })
    };
    while let Ok(event) = incoming.recv() {
        if !is_relevant(event) {
            continue;
        }
        while !matches!(incoming.recv_timeout(SETTLE), Err(RecvTimeoutError::Timeout)) {}
        // This also runs after our own writes, for which `reload` reports no changes.
        if app.state::<AppState>().engine().reload().unwrap_or(false) {
            app.emit("vault-changed", ())?;
        }
    }
    Ok(())
}
