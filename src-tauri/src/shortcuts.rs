use crate::error::{AppError, AppResult};
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewWindow};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

/// kind ("assistant" | "translator") → registered shortcut
#[derive(Default)]
pub struct Bindings(pub Mutex<HashMap<String, Shortcut>>);

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
            if event.state() != ShortcutState::Pressed {
                return;
            }
            let kind = app
                .state::<Bindings>()
                .0
                .lock()
                .unwrap()
                .iter()
                .find(|(_, s)| *s == shortcut)
                .map(|(k, _)| k.clone());
            match kind.as_deref() {
                Some("assistant") => toggle_assistant(app),
                Some("translator") => show_main(app),
                _ => {}
            }
        })
        .build()
}

pub fn set(app: &AppHandle, kind: &str, accelerator: &str) -> AppResult<()> {
    if !matches!(kind, "assistant" | "translator") {
        return Err(AppError::InvalidInput("Unknown shortcut.".into()));
    }
    let gs = app.global_shortcut();
    let state = app.state::<Bindings>();
    let mut map = state.0.lock().unwrap();
    if let Some(old) = map.remove(kind) {
        let _ = gs.unregister(old);
    }
    if accelerator.trim().is_empty() {
        return Ok(()); // disabled
    }
    let sc: Shortcut = accelerator
        .parse()
        .map_err(|_| AppError::InvalidInput(format!("\"{accelerator}\" is not a valid shortcut.")))?;
    if map.values().any(|s| *s == sc) {
        return Err(AppError::InvalidInput("That shortcut is already used by another Voxly action.".into()));
    }
    gs.register(sc).map_err(|_| {
        AppError::InvalidInput(format!(
            "{accelerator} is taken by the system or another app. Choose a different shortcut."
        ))
    })?;
    map.insert(kind.to_string(), sc);
    Ok(())
}

pub fn toggle_assistant(app: &AppHandle) {
    let Some(w) = app.get_webview_window("assistant") else { return };
    if w.is_visible().unwrap_or(false) {
        // The UI decides: stop an active recording, or hide. Without focus too: the user may have clicked into
        // a text field while speaking.
        let _ = app.emit_to("assistant", "assistant:toggle", ());
        return;
    }
    crate::insert::remember_foreground(app);
    place_assistant(&w);
    let _ = w.show();
    let _ = w.set_focus();
    let _ = app.emit_to("assistant", "assistant:open", ());
}

/// Bottom middle of the screen the mouse is on, out of the way of the text field.
fn place_assistant(w: &WebviewWindow) {
    let monitor = || {
        let at = w.cursor_position().ok()?;
        // On macOS the cursor comes in pixels of the main screen, while the lookup wants points.
        let scale = if cfg!(target_os = "macos") { w.primary_monitor().ok()??.scale_factor() } else { 1.0 };
        w.monitor_from_point(at.x / scale, at.y / scale).ok()?
    };
    let (Some(m), Ok(size)) = (monitor(), w.outer_size()) else {
        let _ = w.center();
        return;
    };
    let scale = m.scale_factor();
    let (at, area) = (m.work_area().position.to_logical::<f64>(scale), m.work_area().size.to_logical::<f64>(scale));
    let size = size.to_logical::<f64>(w.scale_factor().unwrap_or(scale));
    let _ = w.set_position(LogicalPosition::new(at.x + (area.width - size.width) / 2.0, at.y + area.height - size.height - 12.0));
}

/// Resizes the assistant around its bottom middle, so it grows up from the small bar.
pub fn resize_assistant(app: &AppHandle, width: f64, height: f64) -> tauri::Result<()> {
    let Some(w) = app.get_webview_window("assistant") else { return Ok(()) };
    let scale = w.scale_factor()?;
    let (at, old) = (w.outer_position()?.to_logical::<f64>(scale), w.outer_size()?.to_logical::<f64>(scale));
    let top = w.current_monitor()?.map_or(f64::MIN, |m| m.work_area().position.to_logical::<f64>(m.scale_factor()).y);
    w.set_size(LogicalSize::new(width, height))?;
    w.set_position(LogicalPosition::new(at.x + (old.width - width) / 2.0, (at.y + old.height - height).max(top)))
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        crate::insert::remember_foreground(app);
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}
