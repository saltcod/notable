//! Watches the notes folder so the UI stays in sync when files are created,
//! edited, renamed or deleted by other apps (Finder, Obsidian, git, …).
//!
//! On any relevant change we emit a single `notes:changed` event; the frontend
//! debounces and re-lists the folder. Keeping the payload empty avoids racing
//! with our own writes — the folder is always re-read fresh.

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::Path;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

/// Holds the active watcher so it lives for as long as a folder is open.
/// Replacing the watcher (when the user switches folders) drops the old one.
#[derive(Default)]
pub struct WatcherState(pub Mutex<Option<RecommendedWatcher>>);

fn is_relevant(event: &Event) -> bool {
    matches!(
        event.kind,
        EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_)
    )
}

/// Begin watching `dir`, replacing any previously watched folder.
#[tauri::command]
pub fn watch_folder(app: AppHandle, dir: String) -> Result<(), String> {
    let path = Path::new(&dir);
    if !path.is_dir() {
        return Err(format!("Not a folder: {dir}"));
    }

    let emitter = app.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if let Ok(event) = res {
            if is_relevant(&event) {
                // Best-effort notification; the frontend re-reads the folder.
                let _ = emitter.emit("notes:changed", ());
            }
        }
    })
    .map_err(|e| e.to_string())?;

    watcher
        .watch(path, RecursiveMode::NonRecursive)
        .map_err(|e| e.to_string())?;

    let state = app.state::<WatcherState>();
    *state.0.lock().map_err(|e| e.to_string())? = Some(watcher);

    // If the folder is a git repo with a remote, keep it committed and pushed.
    crate::gitsync::start(&app, path);
    Ok(())
}

/// Stop watching the current folder.
#[tauri::command]
pub fn unwatch_folder(app: AppHandle) -> Result<(), String> {
    let state = app.state::<WatcherState>();
    *state.0.lock().map_err(|e| e.to_string())? = None;
    crate::gitsync::stop(&app);
    Ok(())
}
