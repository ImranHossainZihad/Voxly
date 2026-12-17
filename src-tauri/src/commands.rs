//! IPC surface. Validates input; the webview never sees API keys.
use crate::ai::anthropic::Claude;
use crate::ai::ollama::{self, Ollama};
use crate::ai::openai::OpenAi;
use crate::ai::{SpeechRecognitionProvider, TranslateRequest, TranslationProvider};
use crate::error::{AppError, AppResult};
use crate::history::{Entry, History};
use crate::{downloads::Downloads, insert, local_stt, secrets, shortcuts, sysinfo_cmd};
use tauri::{AppHandle, State};

/// Cloud providers that use a stored API key.
fn key_provider(p: &str) -> AppResult<&'static str> {
    match p {
        "openai" => Ok("openai"),
        "anthropic" => Ok("anthropic"),
        _ => Err(AppError::InvalidInput("Unknown provider.".into())),
    }
}

#[tauri::command]
pub fn has_api_key(provider: String) -> bool {
    key_provider(&provider).and_then(secrets::get).is_ok()
}

#[tauri::command]
pub fn set_api_key(provider: String, key: String) -> AppResult<()> {
    secrets::set(key_provider(&provider)?, &key)
}

#[tauri::command]
pub fn delete_api_key(provider: String) -> AppResult<()> {
    secrets::delete(key_provider(&provider)?)
}

/// Checks the stored key and returns the models it can use.
#[tauri::command]
pub async fn test_connection(provider: String) -> AppResult<Vec<String>> {
    match key_provider(&provider)? {
        "anthropic" => Claude::new(secrets::get("anthropic")?)?.list_models().await,
        _ => OpenAi::new(secrets::get("openai")?)?.list_models().await,
    }
}

#[tauri::command]
pub async fn translate_text(req: TranslateRequest) -> AppResult<String> {
    if req.model.trim().is_empty() {
        return Err(AppError::InvalidInput("Choose a model in Settings → AI.".into()));
    }
    match req.provider.as_str() {
        "openai" => OpenAi::new(secrets::get("openai")?)?.translate(&req).await,
        "anthropic" => Claude::new(secrets::get("anthropic")?)?.translate(&req).await,
        "ollama" => Ollama.translate(&req).await,
        _ => Err(AppError::InvalidInput("Unknown AI provider.".into())),
    }
}

fn header(request: &tauri::ipc::Request<'_>, name: &str, default: &str) -> String {
    request.headers().get(name).and_then(|v| v.to_str().ok()).unwrap_or(default).to_string()
}

/// Cloud speech-to-text. Raw audio bytes in the body; metadata in headers (avoids JSON-encoding the audio).
#[tauri::command]
pub async fn transcribe_audio(request: tauri::ipc::Request<'_>) -> AppResult<String> {
    let tauri::ipc::InvokeBody::Raw(audio) = request.body() else {
        return Err(AppError::InvalidInput("Expected raw audio.".into()));
    };
    let (mime, lang, model) = (header(&request, "x-mime", "audio/webm"), header(&request, "x-lang", "bn"), header(&request, "x-model", "gpt-transcribe"));
    OpenAi::new(secrets::get("openai")?)?.transcribe(audio.clone(), &mime, &lang, &model).await
}

/// On-device speech-to-text. Body: 16 kHz mono f32 little-endian PCM. For a model with two files,
/// `x-merge-model` (Ollama) settles where their transcripts differ; `x-piece` is the piece's index.
#[tauri::command]
pub async fn transcribe_local(app: AppHandle, request: tauri::ipc::Request<'_>) -> AppResult<String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::InvalidInput("Expected raw audio.".into()));
    };
    let samples = local_stt::level(&local_stt::pcm_from_bytes(bytes)?);
    let (model, lang, merge_model) = (header(&request, "x-model", ""), header(&request, "x-lang", "bn"), header(&request, "x-merge-model", ""));
    let piece = header(&request, "x-piece", "0").parse().unwrap_or(0);
    let (mut texts, samples) = tauri::async_runtime::spawn_blocking(move || local_stt::transcribe(&app, &model, &samples, &lang).map(|t| (t, samples)))
        .await
        .map_err(AppError::internal)??;
    match (texts.pop(), texts.pop()) {
        (Some(text2), Some(text1)) => ollama::merge(&merge_model, text1, text2, &samples, piece).await,
        (text, _) => text.ok_or_else(local_stt::no_speech),
    }
}

/// Loads the speech model and the Ollama model in the background; returns at once, never fails.
#[tauri::command]
pub fn warm_up(app: AppHandle, stt_model: String, ollama_model: String) {
    if !stt_model.is_empty() {
        tauri::async_runtime::spawn_blocking(move || local_stt::warm_up(&app, &stt_model));
    }
    if !ollama_model.is_empty() {
        tauri::async_runtime::spawn(async move { ollama::warm_up(&ollama_model).await });
    }
}

#[tauri::command]
pub fn system_info() -> sysinfo_cmd::SystemInfo {
    sysinfo_cmd::get()
}

#[tauri::command]
pub async fn ollama_status() -> ollama::Status {
    ollama::status().await
}

#[tauri::command]
pub async fn ollama_installed() -> AppResult<Vec<ollama::Installed>> {
    ollama::installed().await
}

#[tauri::command]
pub async fn ollama_pull(app: AppHandle, name: String) -> AppResult<()> {
    ollama::pull(&app, &name).await
}

#[tauri::command]
pub async fn ollama_delete(name: String) -> AppResult<()> {
    ollama::delete(&name).await
}

#[tauri::command]
pub fn whisper_models(app: AppHandle) -> AppResult<Vec<local_stt::ModelStatus>> {
    local_stt::list(&app)
}

#[tauri::command]
pub async fn whisper_download(app: AppHandle, id: String) -> AppResult<()> {
    local_stt::download(&app, &id).await
}

#[tauri::command]
pub fn whisper_delete(app: AppHandle, id: String) -> AppResult<()> {
    local_stt::delete(&app, &id)
}

#[tauri::command]
pub fn cancel_download(downloads: State<'_, Downloads>, id: String) {
    downloads.cancel(&id);
}

/// Opens a fixed set of help/download pages in the default browser.
#[tauri::command]
pub fn open_url(url: String) -> AppResult<()> {
    const ALLOWED: &[&str] = &["https://ollama.com/download", "https://platform.claude.com/", "https://platform.openai.com/"];
    if !ALLOWED.iter().any(|a| url.starts_with(a)) || url.contains(['"', '&', '|', ' ']) {
        return Err(AppError::InvalidInput("That link can't be opened.".into()));
    }
    #[cfg(target_os = "macos")]
    std::process::Command::new("open").arg(&url).spawn().map_err(AppError::internal)?;
    #[cfg(windows)]
    std::process::Command::new("cmd").args(["/C", "start", "", &url]).spawn().map_err(AppError::internal)?;
    Ok(())
}

#[tauri::command]
pub fn history_add(h: State<'_, History>, entry: Entry) -> AppResult<i64> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    h.add(&entry, now)
}

#[tauri::command]
pub fn history_list(h: State<'_, History>, query: String) -> AppResult<Vec<Entry>> {
    h.list(query.trim(), 500)
}

#[tauri::command]
pub fn history_delete(h: State<'_, History>, id: i64) -> AppResult<()> {
    h.delete(id)
}

#[tauri::command]
pub fn history_clear(h: State<'_, History>) -> AppResult<()> {
    h.clear()
}

#[tauri::command]
pub async fn insert_text(app: AppHandle, text: String) -> AppResult<&'static str> {
    tauri::async_runtime::spawn_blocking(move || insert::insert(&app, &text))
        .await
        .map_err(AppError::internal)?
}

#[tauri::command]
pub fn accessibility_status(prompt: bool) -> bool {
    insert::accessibility_trusted(prompt)
}

#[tauri::command]
pub fn open_permission_settings(kind: String) {
    match kind.as_str() {
        "accessibility" => insert::open_accessibility_settings(),
        "microphone" => insert::open_microphone_settings(),
        _ => {}
    }
}

#[tauri::command]
pub fn set_shortcut(app: AppHandle, kind: String, accelerator: String) -> AppResult<()> {
    shortcuts::set(&app, &kind, &accelerator)
}

#[tauri::command]
pub fn resize_assistant(app: AppHandle, width: f64, height: f64) -> AppResult<()> {
    shortcuts::resize_assistant(&app, width, height).map_err(AppError::internal)
}

#[tauri::command]
pub fn show_main_window(app: AppHandle) {
    shortcuts::show_main(&app);
}
