mod notes;
mod watcher;

use watcher::WatcherState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(WatcherState::default())
        .setup(|app| {
            // Honour the dock's "Assign To ▸ All Desktops" option: by default
            // a macOS window only lives on the space it was created in. Setting
            // the collection behaviour to join all spaces makes the window
            // follow the user across Spaces (and appear over fullscreen apps).
            #[cfg(target_os = "macos")]
            {
                use tauri::Manager;
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_visible_on_all_workspaces(true);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            notes::list_notes,
            notes::read_note,
            notes::write_note,
            notes::create_note,
            notes::rename_note,
            notes::delete_note,
            notes::save_image,
            notes::import_image,
            notes::read_media,
            watcher::watch_folder,
            watcher::unwatch_folder,
        ])
        .on_window_event(|window, event| {
            // On macOS, closing the window (Cmd+W) should just hide it,
            // not quit the app. The process stays alive so reopening is instant.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                #[cfg(target_os = "macos")]
                {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|_app, event| {
            // Keep the app running in the background when the last window
            // is "closed" so it can be reopened quickly.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::ExitRequested { api, code, .. } = &event {
                // Only block implicit exits (last window closed), not an
                // explicit Quit (Cmd+Q), which carries an exit code.
                if code.is_none() {
                    api.prevent_exit();
                }
            }

            // Reactivating the app via the dock icon (or Cmd+Tab) re-shows
            // the hidden window.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = &event {
                use tauri::Manager;
                if let Some(window) = _app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
        });
}
