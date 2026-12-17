//! Put text into the app the user was in before Voxly appeared.
//! Clipboard + simulated paste. Never touches secure input or elevated windows (the OS blocks that, and we do not bypass it).
use crate::error::{AppError, AppResult};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_clipboard_manager::ClipboardExt;

/// Windows: HWND of the window that was in front when the shortcut fired.
#[derive(Default)]
#[cfg_attr(not(windows), allow(dead_code))]
pub struct PrevApp(pub Mutex<Option<isize>>);

pub fn remember_foreground(app: &AppHandle) {
    #[cfg(windows)]
    {
        let hwnd = unsafe { windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow() } as isize;
        if hwnd != 0 {
            *app.state::<PrevApp>().0.lock().unwrap() = Some(hwnd);
        }
    }
    #[cfg(not(windows))]
    let _ = app; // macOS: hiding our app re-activates the previous app on its own.
}

pub fn accessibility_trusted(prompt: bool) -> bool {
    #[cfg(target_os = "macos")]
    {
        if prompt {
            macos_accessibility_client::accessibility::application_is_trusted_with_prompt()
        } else {
            macos_accessibility_client::accessibility::application_is_trusted()
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = prompt;
        true
    }
}

fn hand_focus_back(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("assistant") {
        let _ = w.hide();
    }
    #[cfg(target_os = "macos")]
    let _ = app.hide();
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::WindowsAndMessaging::{IsWindow, SetForegroundWindow};
        if let Some(main) = app.get_webview_window("main") {
            let _ = main.minimize();
        }
        if let Some(h) = *app.state::<PrevApp>().0.lock().unwrap() {
            unsafe {
                if IsWindow(h as _) != 0 {
                    SetForegroundWindow(h as _);
                }
            }
        }
    }
}

fn send_paste() -> AppResult<()> {
    use enigo::{Direction, Enigo, Key, Keyboard, Settings};
    let mut e = Enigo::new(&Settings::default())
        .map_err(|_| AppError::Permission("Voxly can't send keystrokes. Text was copied instead.".into()))?;
    #[cfg(target_os = "macos")]
    let (modifier, v) = (Key::Meta, Key::Other(9)); // kVK_ANSI_V: layout-independent
    #[cfg(not(target_os = "macos"))]
    let (modifier, v) = (Key::Control, Key::Unicode('v'));
    let run = |e: &mut Enigo| -> Result<(), enigo::InputError> {
        e.key(modifier, Direction::Press)?;
        e.key(v, Direction::Click)?;
        e.key(modifier, Direction::Release)
    };
    run(&mut e).map_err(|_| AppError::Permission("Paste keystroke failed. Text was copied instead.".into()))
}

/// Returns "inserted" or "copied" (copy fallback, with the text left on the clipboard).
pub fn insert(app: &AppHandle, text: &str) -> AppResult<&'static str> {
    if text.trim().is_empty() {
        return Err(AppError::InvalidInput("Nothing to insert.".into()));
    }
    // The text stays on the clipboard, so the user can paste it again or somewhere else.
    app.clipboard().write_text(text.to_string()).map_err(AppError::internal)?;

    // macOS shows its own permission dialog, once per run.
    static ASKED: AtomicBool = AtomicBool::new(false);
    if !accessibility_trusted(false) {
        if !ASKED.swap(true, Ordering::Relaxed) {
            accessibility_trusted(true);
        }
        return Ok("copied");
    }

    hand_focus_back(app);
    std::thread::sleep(Duration::from_millis(180));
    send_paste()?;
    Ok("inserted")
}

pub fn open_accessibility_settings() {
    #[cfg(target_os = "macos")]
    let _ = std::process::Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
        .spawn();
}

pub fn open_microphone_settings() {
    #[cfg(target_os = "macos")]
    let _ = std::process::Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone")
        .spawn();
    #[cfg(windows)]
    let _ = std::process::Command::new("cmd").args(["/C", "start", "ms-settings:privacy-microphone"]).spawn();
}
