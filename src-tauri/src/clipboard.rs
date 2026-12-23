//! Copies secrets, and removes them from the clipboard again after a while.

use std::{
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    thread,
    time::Duration,
};

use tauri::AppHandle;
use tauri_plugin_clipboard_manager::ClipboardExt;

#[derive(Clone, Default)]
pub struct Clipboard {
    state: Arc<Mutex<State>>,
}

#[derive(Default)]
struct State {
    /// Counts copies, so that a timer knows whether it's still about the current one.
    copies: u64,
    /// The secret we put on the clipboard and still have to remove.
    pending: Option<String>,
}

impl Clipboard {
    /// Copies `text`, clearing it after `clear_after_secs` seconds (0 = never).
    pub fn copy(&self, app: &AppHandle, text: String, clear_after_secs: u64) -> Result<(), String> {
        app.clipboard()
            .write_text(text.clone())
            .map_err(|e| format!("Could not copy to the clipboard: {e}"))?;

        let mut state = self.lock();
        state.copies += 1;
        state.pending = (clear_after_secs > 0).then_some(text);
        if state.pending.is_none() {
            return Ok(());
        }
        let copy = state.copies;
        drop(state);

        let (clipboard, app) = (self.clone(), app.clone());
        thread::spawn(move || {
            thread::sleep(Duration::from_secs(clear_after_secs));
            let state = clipboard.lock();
            if state.copies == copy {
                clear(&app, state);
            }
        });
        Ok(())
    }

    pub fn clear_now(&self, app: &AppHandle) {
        clear(app, self.lock());
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn clear(app: &AppHandle, mut state: MutexGuard<State>) {
    let Some(copied) = state.pending.take() else { return };
    // Leave the clipboard alone if the user has copied something else since.
    if app.clipboard().read_text().is_ok_and(|current| current == copied) {
        let _ = app.clipboard().clear();
    }
}
