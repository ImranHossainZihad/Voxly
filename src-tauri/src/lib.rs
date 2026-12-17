mod ai;
mod commands;
mod downloads;
mod error;
mod history;
mod insert;
mod local_stt;
mod secrets;
mod shortcuts;
mod spell;
mod sysinfo_cmd;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(shortcuts::plugin())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .manage(shortcuts::Bindings::default())
        .manage(insert::PrevApp::default())
        .manage(downloads::Downloads::default())
        .manage(local_stt::Loaded::default())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(history::History::open(&dir.join("history.db"))?);
            local_stt::free_when_idle(app.handle().clone());

            let open = MenuItem::with_id(app, "open", "Open Voxly", true, None::<&str>)?;
            let assistant = MenuItem::with_id(app, "assistant", "Open Assistant", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Voxly", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &assistant, &quit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Voxly AI")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "open" => shortcuts::show_main(app),
                    "assistant" => shortcuts::toggle_assistant(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            match event {
                // Closing keeps Voxly running in the tray / menu bar so the shortcut still works.
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    let _ = window.emit_to(window.label(), "window:hidden", ());
                    let _ = window.hide();
                }
                // The user clicked elsewhere: the assistant hides, unless it is listening or working.
                WindowEvent::Focused(false) if window.label() == "assistant" => {
                    let _ = window.emit_to(window.label(), "assistant:blur", ());
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::has_api_key,
            commands::set_api_key,
            commands::delete_api_key,
            commands::test_connection,
            commands::translate_text,
            commands::transcribe_audio,
            commands::transcribe_local,
            commands::warm_up,
            commands::system_info,
            commands::ollama_status,
            commands::ollama_installed,
            commands::ollama_pull,
            commands::ollama_delete,
            commands::whisper_models,
            commands::whisper_download,
            commands::whisper_delete,
            commands::cancel_download,
            commands::open_url,
            commands::history_add,
            commands::history_list,
            commands::history_delete,
            commands::history_clear,
            commands::insert_text,
            commands::accessibility_status,
            commands::open_permission_settings,
            commands::set_shortcut,
            commands::resize_assistant,
            commands::show_main_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Voxly");
}
