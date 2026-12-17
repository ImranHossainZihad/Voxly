//! Claude (Anthropic API, API-key auth). Raw HTTP: there is no official Rust SDK.
//! Claude.ai subscription sign-in is deliberately not offered: Anthropic does not permit
//! third-party apps to use Free/Pro/Max credentials. Users bring a Console API key.
use super::http::{client, send};
use super::{prompt, TranslateRequest, TranslationProvider};
use crate::error::{AppError, AppResult};
use serde_json::{json, Value};

const BASE: &str = "https://api.anthropic.com/v1";
const VERSION: &str = "2026-10-21";

/// Models that accept server-side refusal fallbacks (`fallbacks: "default"`).
const FALLBACK_MODELS: &[&str] = &["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"];

pub struct Claude {
    key: String,
    http: reqwest::Client,
}

impl Claude {
    pub fn new(key: String) -> AppResult<Self> {
        Ok(Self { key, http: client(90)? })
    }

    fn auth(&self, r: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        r.header("x-api-key", &self.key).header("anthropic-version", VERSION)
    }

    pub async fn list_models(&self) -> AppResult<Vec<String>> {
        let body = send(|| Ok(self.auth(self.http.get(format!("{BASE}/models?limit=100"))))).await?;
        Ok(body["data"]
            .as_array()
            .map(|a| a.iter().filter_map(|m| m["id"].as_str().map(String::from)).collect())
            .unwrap_or_default())
    }
}

pub fn request_body(req: &TranslateRequest, input: &str) -> Value {
    let mut body = json!({
        "model": req.model,
        "max_tokens": 4096,
        "system": prompt::instructions(req),
        "messages": [{ "role": "user", "content": input }],
    });
    let m = req.model.as_str();
    if m.starts_with("claude-opus-5") || m.starts_with("claude-sonnet-5") || m.starts_with("claude-haiku-5") || m.starts_with("claude-fable-5") {
        // Translation is a simple task: low effort keeps it fast and cheap (thinking can't be turned off on these).
        body["output_config"] = json!({ "effort": "low" });
    }
    if FALLBACK_MODELS.contains(&m) {
        body["fallbacks"] = json!("default");
    }
    body
}

/// Joins the text blocks; a refusal becomes a clear error.
pub fn extract_text(body: &Value) -> AppResult<String> {
    if body["stop_reason"] == "refusal" {
        return Err(AppError::Provider("Claude declined to process this text.".into()));
    }
    let text: String = body["content"]
        .as_array()
        .map(|a| a.iter().filter(|b| b["type"] == "text").filter_map(|b| b["text"].as_str()).collect())
        .unwrap_or_default();
    let text = text.trim().to_string();
    if text.is_empty() {
        return Err(AppError::Provider("Claude returned an empty result. Try again.".into()));
    }
    Ok(text)
}

impl TranslationProvider for Claude {
    async fn translate(&self, req: &TranslateRequest) -> AppResult<String> {
        let input = prompt::validate_text(&req.text)?;
        let payload = request_body(req, input);
        let uses_fallback = payload.get("fallbacks").is_some();
        let body = send(|| {
            let mut r = self.auth(self.http.post(format!("{BASE}/messages")).json(&payload));
            if uses_fallback {
                r = r.header("anthropic-beta", "server-side-fallback-2026-07-01");
            }
            Ok(r)
        })
        .await?;
        extract_text(&body)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::Tone;

    fn req(model: &str) -> TranslateRequest {
        TranslateRequest { text: "x".into(), source_lang: "bn".into(), target_lang: "en".into(), tone: Tone::Casual, model: model.into(), provider: "anthropic".into(), again: false }
    }

    #[test]
    fn body_has_effort_and_fallbacks_only_where_supported() {
        let b = request_body(&req("claude-opus-5-5"), "আমি");
        assert_eq!(b["output_config"]["effort"], "low");
        assert_eq!(b["fallbacks"], "default");
        assert!(b.get("temperature").is_none()); // rejected on API version 2026-10-21
        let h = request_body(&req("claude-haiku-5-5"), "আমি");
        assert_eq!(h["output_config"]["effort"], "low");
        assert!(h.get("fallbacks").is_none());
        let old = request_body(&req("claude-haiku-4-5"), "আমি");
        assert!(old.get("output_config").is_none());
    }

    #[test]
    fn extracts_text_and_handles_refusal() {
        let ok = json!({"stop_reason":"end_turn","content":[{"type":"thinking","thinking":""},{"type":"text","text":" Hello "}]});
        assert_eq!(extract_text(&ok).unwrap(), "Hello");
        assert!(extract_text(&json!({"stop_reason":"refusal","content":[]})).is_err());
        assert!(extract_text(&json!({"stop_reason":"end_turn","content":[]})).is_err());
    }
}
