//! OpenAI implementation. Docs checked 2026-12-10:
//! POST /v1/responses, POST /v1/audio/transcriptions, GET /v1/models.
use super::http::{client, send};
use super::{prompt, SpeechRecognitionProvider, TranslateRequest, TranslationProvider, MAX_AUDIO_BYTES};
use crate::error::{AppError, AppResult};
use serde_json::{json, Value};

const BASE: &str = "https://api.openai.com/v1";

pub struct OpenAi {
    key: String,
    http: reqwest::Client,
}

impl OpenAi {
    pub fn new(key: String) -> AppResult<Self> {
        Ok(Self { key, http: client(60)? })
    }

    fn auth(&self, r: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        r.bearer_auth(&self.key)
    }

    pub async fn list_models(&self) -> AppResult<Vec<String>> {
        let body = send(|| Ok(self.auth(self.http.get(format!("{BASE}/models"))))).await?;
        let mut ids: Vec<String> = body["data"]
            .as_array()
            .map(|a| a.iter().filter_map(|m| m["id"].as_str().map(String::from)).collect())
            .unwrap_or_default();
        ids.sort();
        Ok(ids)
    }
}

/// Joins every `output_text` part of a Responses API result.
pub fn extract_output_text(body: &Value) -> Option<String> {
    if let Some(s) = body["output_text"].as_str() {
        return Some(s.trim().to_string());
    }
    let text: String = body["output"]
        .as_array()?
        .iter()
        .filter(|item| item["type"] == "message")
        .flat_map(|item| item["content"].as_array().cloned().unwrap_or_default())
        .filter(|c| c["type"] == "output_text")
        .filter_map(|c| c["text"].as_str().map(String::from))
        .collect();
    let text = text.trim().to_string();
    (!text.is_empty()).then_some(text)
}

impl TranslationProvider for OpenAi {
    async fn translate(&self, req: &TranslateRequest) -> AppResult<String> {
        let input = prompt::validate_text(&req.text)?;
        let payload = json!({
            "model": req.model,
            "instructions": prompt::instructions(req),
            "input": input,
            "store": false,
        });
        let body = send(|| Ok(self.auth(self.http.post(format!("{BASE}/responses")).json(&payload)))).await?;
        extract_output_text(&body)
            .ok_or_else(|| AppError::Provider("The AI returned an empty result. Try again.".into()))
    }
}

impl SpeechRecognitionProvider for OpenAi {
    async fn transcribe(&self, audio: Vec<u8>, mime: &str, lang: &str, model: &str) -> AppResult<String> {
        if audio.is_empty() {
            return Err(AppError::InvalidInput("No audio was recorded.".into()));
        }
        if audio.len() > MAX_AUDIO_BYTES {
            return Err(AppError::InvalidInput("Recording is too long. Keep it under 25 MB.".into()));
        }
        let ext = if mime.contains("mp4") || mime.contains("m4a") {
            "m4a"
        } else if mime.contains("ogg") {
            "ogg"
        } else if mime.contains("wav") {
            "wav"
        } else {
            "webm"
        };
        let base_mime = mime.split(';').next().unwrap_or("audio/webm").to_string();
        let body = send(|| {
                let part = reqwest::multipart::Part::bytes(audio.clone())
                    .file_name(format!("audio.{ext}"))
                    .mime_str(&base_mime)
                    .map_err(AppError::internal)?;
                let mut form = reqwest::multipart::Form::new()
                    .part("file", part)
                    .text("model", model.to_string())
                    .text("response_format", "json");
                if lang != "auto" {
                    form = form.text("language", lang.to_string());
                }
                if lang == "bn" {
                    // Hint in the audio language, as the docs advise; helps with mixed Bangla-English.
                    form = form.text("prompt", "আমি অফিসের কাজ, client meeting, feedback আর deadline নিয়ে কথা বলছি।");
                }
                Ok(self.auth(self.http.post(format!("{BASE}/audio/transcriptions")).multipart(form)))
            })
            .await?;
        let text = body["text"].as_str().unwrap_or("").trim().to_string();
        if text.is_empty() {
            return Err(AppError::InvalidInput("No speech was detected. Try again closer to the mic.".into()));
        }
        Ok(text)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_text_from_output_items() {
        let body = json!({"output":[
            {"type":"reasoning","summary":[]},
            {"type":"message","content":[{"type":"output_text","text":"I'm working on "},{"type":"output_text","text":"the client's feedback today."}]}
        ]});
        assert_eq!(extract_output_text(&body).unwrap(), "I'm working on the client's feedback today.");
    }

    #[test]
    fn extracts_convenience_field_and_rejects_empty() {
        assert_eq!(extract_output_text(&json!({"output_text":" Hi "})).unwrap(), "Hi");
        assert!(extract_output_text(&json!({"output":[]})).is_none());
    }

}
