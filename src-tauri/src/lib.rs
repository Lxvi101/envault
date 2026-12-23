//! The desktop shell: windowing, dialogs, clipboard, keychain and file watching around
//! [`envault_core`], which holds all vault logic.

mod clipboard;
mod commands;
mod keychain;
mod paths;
mod watcher;

use std::sync::{Mutex, MutexGuard, PoisonError};

use envault_core::Engine;
use tauri::{Manager, RunEvent};

pub struct AppState {
    engine: Mutex<Engine>,
}

impl AppState {
    fn engine(&self) -> MutexGuard<'_, Engine> {
        // Engine methods write to disk before they update memory, so its state is still sound
        // after a panic, and refusing every later command would only make things worse.
        self.engine.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_os::init())
        .manage(AppState { engine: Mutex::new(Engine::new(paths::vault_folder())) })
        .manage(clipboard::Clipboard::default())
        .setup(|app| {
            watcher::start(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap,
            commands::create_vault,
            commands::unlock,
            commands::lock,
            commands::change_password,
            commands::set_auto_unlock,
            commands::delete_legacy_files,
            commands::snapshot,
            commands::get_item,
            commands::reveal_field,
            commands::field_history,
            commands::save_item,
            commands::set_favorite,
            commands::set_trashed,
            commands::move_item,
            commands::delete_item,
            commands::save_vault,
            commands::delete_vault,
            commands::parse_env,
            commands::pick_env_file,
            commands::export_env,
            commands::copy_env,
            commands::save_env_file,
            commands::copy_field,
            commands::copy_text,
        ])
        .build(tauri::generate_context!())
        .expect("error while building EnVault");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            handle.state::<clipboard::Clipboard>().clear_now(handle);
        }
    });
}
