//! Provider-neutral AI contracts. Add a provider by implementing these traits.
pub mod anthropic;
pub mod http;
pub mod ollama;
pub mod openai;
pub mod prompt;

use crate::error::AppResult;
use serde::Deserialize;
use std::future::Future;

pub const MAX_TEXT_CHARS: usize = 5_000;
pub const MAX_AUDIO_BYTES: usize = 25 * 1024 * 1024; // provider limit

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Tone {
    Professional,
    Casual,
    Formal,
    Friendly,
    Concise,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslateRequest {
    pub text: String,
    pub source_lang: String,
    pub target_lang: String,
    pub tone: Tone,
    pub model: String,
    /// "openai" | "anthropic" | "ollama"
    #[serde(default = "default_provider")]
    pub provider: String,
    /// The user pressed Regenerate and wants different wording.
    #[serde(default)]
    pub again: bool,
}

fn default_provider() -> String {
    "openai".into()
}

pub trait TranslationProvider {
    fn translate(&self, req: &TranslateRequest) -> impl Future<Output = AppResult<String>> + Send;
}

pub trait SpeechRecognitionProvider {
    fn transcribe(
        &self,
        audio: Vec<u8>,
        mime: &str,
        lang: &str,
        model: &str,
    ) -> impl Future<Output = AppResult<String>> + Send;
}
