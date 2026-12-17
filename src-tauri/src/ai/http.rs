//! Shared HTTP plumbing for cloud providers: timeouts, one retry, safe error messages.
use crate::error::{AppError, AppResult};
use serde_json::Value;
use std::time::Duration;

pub fn client(timeout_secs: u64) -> AppResult<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .connect_timeout(Duration::from_secs(10))
        .build()
        .map_err(AppError::internal)
}

pub async fn sleep_ms(ms: u64) {
    tauri::async_runtime::spawn_blocking(move || std::thread::sleep(Duration::from_millis(ms)))
        .await
        .ok();
}

/// Sends the request (built fresh per attempt, auth included), retrying once on network errors, 429, 529 and 5xx.
pub async fn send(build: impl Fn() -> AppResult<reqwest::RequestBuilder>) -> AppResult<Value> {
    let mut attempt = 0;
    loop {
        attempt += 1;
        match build()?.send().await {
            Ok(r) => {
                let status = r.status();
                if (status.as_u16() == 429 || status.is_server_error()) && attempt < 2 {
                    sleep_ms(800).await;
                    continue;
                }
                let body: Value = r.json().await.unwrap_or(Value::Null);
                return if status.is_success() { Ok(body) } else { Err(map_status(status.as_u16(), &body)) };
            }
            Err(e) if attempt < 2 && (e.is_connect() || e.is_timeout()) => sleep_ms(800).await,
            Err(e) if e.is_timeout() => {
                return Err(AppError::Network("The AI service took too long to respond. Try again.".into()))
            }
            Err(_) => {
                return Err(AppError::Network("Can't reach the AI service. Check your internet connection.".into()))
            }
        }
    }
}

pub fn map_status(status: u16, body: &Value) -> AppError {
    // OpenAI and Anthropic both use { error: { message } }. It describes the request, not the user's text.
    let msg = body["error"]["message"].as_str().unwrap_or("").to_string();
    match status {
        401 => AppError::NoApiKey("The API key was rejected. Check it in Settings → AI.".into()),
        403 => AppError::Provider(format!("Access denied by the AI provider. {msg}")),
        404 => AppError::Provider(format!("Model not available for this key. Pick another model in Settings → AI. {msg}")),
        429 => AppError::Provider("Rate limit or quota reached at the AI provider. Wait a moment or check your plan.".into()),
        529 => AppError::Provider("The AI service is overloaded right now. Try again in a moment.".into()),
        400 | 413 | 422 => AppError::Provider(format!("The AI provider refused the request. {msg}")),
        _ => AppError::Provider(format!("The AI service had a problem (HTTP {status}). Try again.")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_status_codes() {
        assert!(matches!(map_status(401, &Value::Null), AppError::NoApiKey(_)));
        assert!(matches!(map_status(503, &Value::Null), AppError::Provider(_)));
        let body = serde_json::json!({"error": {"message": "bad model"}});
        assert_eq!(map_status(400, &body), AppError::Provider("The AI provider refused the request. bad model".into()));
    }
}
