//! Local models through Ollama (http://127.0.0.1:11434). Nothing leaves the computer.
use super::{prompt, TranslateRequest, TranslationProvider};
use crate::downloads::{Downloads, Progress};
use crate::error::{AppError, AppResult};
use serde::Serialize;
use serde_json::{json, Value};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const BASE: &str = "http://127.0.0.1:11434";

fn not_running() -> AppError {
    AppError::Network("Ollama isn't running. Open the Ollama app (or install it from Settings → AI), then try again.".into())
}

fn http(timeout: u64) -> AppResult<reqwest::Client> {
    reqwest::Client::builder().timeout(Duration::from_secs(timeout)).build().map_err(AppError::internal)
}

/// Ollama model names: letters, digits and . _ : / - only.
pub fn valid_name(name: &str) -> bool {
    !name.is_empty() && name.len() <= 128 && name.chars().all(|c| c.is_ascii_alphanumeric() || "._:/-".contains(c))
}

#[derive(Serialize)]
pub struct Status {
    pub running: bool,
    pub version: Option<String>,
}

pub async fn status() -> Status {
    let Ok(c) = http(2) else { return Status { running: false, version: None } };
    match c.get(format!("{BASE}/api/version")).send().await {
        Ok(r) => {
            let v: Value = r.json().await.unwrap_or(Value::Null);
            Status { running: true, version: v["version"].as_str().map(String::from) }
        }
        Err(_) => Status { running: false, version: None },
    }
}

#[derive(Serialize)]
pub struct Installed {
    pub name: String,
    pub size: u64,
}

pub async fn installed() -> AppResult<Vec<Installed>> {
    let r = http(5)?.get(format!("{BASE}/api/tags")).send().await.map_err(|_| not_running())?;
    let v: Value = r.json().await.map_err(AppError::internal)?;
    Ok(v["models"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|m| Some(Installed { name: m["name"].as_str()?.to_string(), size: m["size"].as_u64().unwrap_or(0) }))
                .collect()
        })
        .unwrap_or_default())
}

/// Pulls a model, emitting `download-progress` events. Ollama keeps partial downloads, so a cancelled pull resumes later.
pub async fn pull(app: &AppHandle, name: &str) -> AppResult<()> {
    if !valid_name(name) {
        return Err(AppError::InvalidInput("Invalid model name.".into()));
    }
    let id = format!("ollama:{name}");
    let downloads = app.state::<Downloads>();
    let _guard = downloads.start(&id)?;
    let mut r = reqwest::Client::new()
        .post(format!("{BASE}/api/pull"))
        .json(&json!({ "model": name, "stream": true }))
        .send()
        .await
        .map_err(|_| not_running())?;
    if !r.status().is_success() {
        return Err(AppError::Provider(format!("Ollama couldn't download {name} (HTTP {}).", r.status().as_u16())));
    }
    let mut buf = Vec::new();
    while let Some(chunk) = r.chunk().await.map_err(|_| AppError::Network("The download was interrupted. Try again; it resumes where it stopped.".into()))? {
        if downloads.is_cancelled(&id) {
            return Err(AppError::InvalidInput("Download cancelled.".into()));
        }
        buf.extend_from_slice(&chunk);
        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let line: Vec<u8> = buf.drain(..=pos).collect();
            let Ok(v) = serde_json::from_slice::<Value>(&line) else { continue };
            if let Some(err) = v["error"].as_str() {
                return Err(AppError::Provider(format!("Ollama: {err}")));
            }
            let _ = app.emit(
                "download-progress",
                Progress {
                    id: id.clone(),
                    status: v["status"].as_str().unwrap_or("").to_string(),
                    completed: v["completed"].as_u64().unwrap_or(0),
                    total: v["total"].as_u64().unwrap_or(0),
                },
            );
        }
    }
    Ok(())
}

pub async fn delete(name: &str) -> AppResult<()> {
    if !valid_name(name) {
        return Err(AppError::InvalidInput("Invalid model name.".into()));
    }
    http(30)?
        .delete(format!("{BASE}/api/delete"))
        .json(&json!({ "model": name }))
        .send()
        .await
        .map_err(|_| not_running())?;
    Ok(())
}

/// Some local models wrap their reasoning in <think>…</think>; keep only the answer.
pub fn strip_think(s: &str) -> String {
    let out = match (s.find("<think>"), s.find("</think>")) {
        (Some(a), Some(b)) if b > a => format!("{}{}", &s[..a], &s[b + 8..]).trim().to_string(),
        _ => s.trim().to_string(),
    };
    // Small models sometimes wrap the whole answer in quotes.
    for (open, close) in [('"', '"'), ('“', '”')] {
        if out.len() > 2 && out.starts_with(open) && out.ends_with(close) && out.matches(['"', '“', '”']).count() == 2 {
            return out[open.len_utf8()..out.len() - close.len_utf8()].trim().to_string();
        }
    }
    // …or open a quote and never close it.
    match out.strip_prefix(['"', '“']) {
        Some(rest) if !rest.contains(['"', '“', '”']) => rest.trim().to_string(),
        _ => out,
    }
}

/// Options for every request. A different num_ctx or use_mmap makes Ollama reload the model. Without
/// mmap Ollama copies the whole model into memory (Gemma E2B took 4.6-8.4 GB of an 8 GB Mac; with it 1.2 GB).
fn options(temperature: f64, num_predict: u32) -> Value {
    let mut o = json!({ "temperature": temperature, "num_ctx": 4096, "num_predict": num_predict });
    if cfg!(target_os = "macos") {
        o["use_mmap"] = json!(true);
    }
    o
}

/// One /api/chat call. Returns the answer and whether it stopped at the num_predict limit.
async fn chat(model: &str, messages: Vec<Value>, temperature: f64, num_predict: u32, unload: bool) -> AppResult<(String, bool)> {
    let mut body = json!({ "model": model, "stream": false, "think": false, "messages": messages, "options": options(temperature, num_predict) });
    if unload {
        body["keep_alive"] = json!(0);
    }
    // Long timeout: the first request loads the model into memory.
    let r = http(300)?
        .post(format!("{BASE}/api/chat"))
        .json(&body)
        .send()
        .await
        .map_err(|e| if e.is_timeout() { AppError::Network("The local model took too long. Try a smaller model.".into()) } else { not_running() })?;
    let status = r.status();
    let v: Value = r.json().await.unwrap_or(Value::Null);
    if status.as_u16() == 404 {
        return Err(AppError::Provider(format!("{model} isn't downloaded yet. Download it in Settings → AI.")));
    }
    if !status.is_success() {
        return Err(AppError::Provider(format!("Ollama: {}", v["error"].as_str().unwrap_or("request failed"))));
    }
    Ok((strip_think(v["message"]["content"].as_str().unwrap_or("")), v["done_reason"] == "length"))
}

/// Loads a model into memory ahead of use, with the same options so it is not reloaded later.
pub async fn warm_up(model: &str) {
    if !valid_name(model) {
        return;
    }
    let body = json!({ "model": model, "think": false, "options": options(0.0, 1) });
    if let Ok(c) = http(300) {
        let _ = c.post(format!("{BASE}/api/generate")).json(&body).send().await;
    }
}

/// 16 kHz mono 16-bit WAV, the format Gemma 4 takes as audio.
fn wav(samples: &[f32]) -> Vec<u8> {
    let n = samples.len() as u32 * 2;
    let mut w = Vec::with_capacity(44 + n as usize);
    w.extend_from_slice(b"RIFF");
    w.extend_from_slice(&(36 + n).to_le_bytes());
    w.extend_from_slice(b"WAVEfmt ");
    for v in [16u32, 0x0001_0001, 16_000, 32_000, 0x0010_0002] {
        w.extend_from_slice(&v.to_le_bytes()); // fmt size; PCM, mono; rate; bytes/s; block align 2, 16 bits
    }
    w.extend_from_slice(b"data");
    w.extend_from_slice(&n.to_le_bytes());
    for s in samples {
        w.extend_from_slice(&((s.clamp(-1.0, 1.0) * 32767.0).round() as i16).to_le_bytes());
    }
    w
}

/// About 1 merge in 50 has a word in Hindi letters. The two Unicode blocks run in parallel, 0x80 apart.
fn bangla_letters(s: &str) -> String {
    s.chars()
        .filter_map(|c| match c {
            'व' => Some('ব'),
            'ऑ' => Some('অ'),
            'ॉ' | 'ॅ' => None, // no Bangla twin; কল reads as call
            '।' | '॥' => Some(c), // shared by both scripts
            '\u{0900}'..='\u{097F}' => char::from_u32(c as u32 + 0x80),
            _ => Some(c),
        })
        .collect()
}

/// Gemma 4 hears the piece and settles where the two transcripts differ. Falls back to text 1 on any
/// problem, so a missing model or Ollama never loses the recording. Never logs the texts.
pub async fn merge(model: &str, text1: String, text2: String, samples: &[f32], piece: u32) -> AppResult<String> {
    if text1.is_empty() && text2.is_empty() {
        return Err(crate::local_stt::no_speech());
    }
    if text1.is_empty() || text2.is_empty() {
        return Ok(text1 + &text2);
    }
    if !valid_name(model) {
        return Ok(text1);
    }
    use base64::Engine;
    let mut m = prompt::merge_messages(&text1, &text2);
    m.last_mut().unwrap()["images"] = json!([base64::engine::general_purpose::STANDARD.encode(wav(samples))]);
    // Ollama keeps 40-100 MB per merge in a row; unloading every 10th piece frees it.
    let Ok((out, _)) = chat(model, m, 0.0, 600, piece % 10 == 9).await else { return Ok(text1) };
    let (len, a, b) = (out.chars().count() as f64, text1.chars().count() as f64, text2.chars().count() as f64);
    // Real answers were 0.86-1.12 of the inputs; outside this the model rambled or cut.
    Ok(if len >= 0.6 * a.min(b) && len <= 1.5 * a.max(b) { bangla_letters(&out) } else { text1 })
}

/// Gemma 4 from Bangla: step 1 of two, a faithful English version.
pub async fn literal(req: &TranslateRequest, input: &str) -> AppResult<String> {
    // At temperature 0 a loop would repeat exactly, so the second try gets some randomness.
    for temperature in [0.0, 0.5] {
        let (out, cut) = chat(&req.model, prompt::translate_messages(input), temperature, 800, false).await?;
        if !cut {
            return nonempty(out);
        }
    }
    Err(AppError::Provider("The local model got stuck. Try again.".into()))
}

/// Step 2: the tone. None when it fails, stops at the limit or drops a fact; step 1 then stands.
pub async fn retone(req: &TranslateRequest, english: &str) -> Option<String> {
    let (out, cut) = chat(&req.model, prompt::tone_messages(english, req.tone), if req.again { 0.7 } else { 0.0 }, 800, false).await.ok()?;
    (!cut && !out.is_empty() && prompt::keeps_facts(english, &out, req.tone)).then_some(out)
}

fn nonempty(out: String) -> AppResult<String> {
    if out.is_empty() {
        return Err(AppError::Provider("The local model returned nothing. Try again or pick another model.".into()));
    }
    Ok(out)
}

pub struct Ollama;

impl TranslationProvider for Ollama {
    async fn translate(&self, req: &TranslateRequest) -> AppResult<String> {
        let input = prompt::validate_text(&req.text)?;
        if !valid_name(&req.model) {
            return Err(AppError::InvalidInput("Choose a local model in Settings → AI.".into()));
        }
        if req.model.starts_with("gemma4:") && matches!(req.source_lang.as_str(), "bn" | "auto") && req.target_lang == "en" {
            let english = literal(req, input).await?;
            return Ok(retone(req, &english).await.unwrap_or(english));
        }
        let messages = match prompt::translategemma_prompt(req, input).filter(|_| req.model.starts_with("translategemma")) {
            Some(p) => vec![json!({ "role": "user", "content": p })],
            None => vec![json!({ "role": "system", "content": prompt::instructions(req) }), json!({ "role": "user", "content": input })],
        };
        nonempty(chat(&req.model, messages, 0.2, 2000, false).await?.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_and_think_tags() {
        assert!(valid_name("translategemma:4b"));
        assert!(valid_name("library/gemma4:e2b"));
        assert!(!valid_name("a b"));
        assert!(!valid_name("x;rm -rf"));
        assert!(!valid_name(""));
        assert_eq!(strip_think("<think>hmm</think>\nHello"), "Hello");
        assert_eq!(strip_think(" Hello "), "Hello");
        assert_eq!(strip_think("\"Hi Zahid, I need access.\""), "Hi Zahid, I need access.");
        assert_eq!(strip_think("He said \"hi\""), "He said \"hi\"");
        assert_eq!(strip_think("\"Zahid Bhai, I need access."), "Zahid Bhai, I need access.");
    }

    #[test]
    fn options_and_wav() {
        let o = options(0.0, 600);
        assert_eq!((o["num_ctx"].as_u64(), o["num_predict"].as_u64()), (Some(4096), Some(600)));
        #[cfg(target_os = "macos")]
        assert_eq!(o["use_mmap"], true);
        let w = wav(&[0.5, -2.0]);
        assert_eq!(w.len(), 48);
        assert_eq!(&w[..4], b"RIFF");
        assert_eq!(&w[20..24], &[1, 0, 1, 0]);
        assert_eq!(u32::from_le_bytes(w[24..28].try_into().unwrap()), 16_000);
        assert_eq!(&w[44..], &[0x00, 0x40, 0x01, 0x80]); // 16384, -32767
    }

    #[test]
    fn merge_without_ollama_keeps_text_1() {
        let run = |a: &str, b: &str| tauri::async_runtime::block_on(merge("no model", a.into(), b.into(), &[], 0));
        assert_eq!(run("", "খ").unwrap(), "খ");
        assert_eq!(run("ক", "").unwrap(), "ক");
        assert!(run("", "").is_err());
        assert_eq!(run("ক", "খ").unwrap(), "ক"); // invalid name: no request at all
    }

    #[test]
    fn hindi_letters_become_bangla() {
        assert_eq!(bangla_letters("आल्सो sign করেন।"), "আল্সো sign করেন।");
        assert_eq!(bangla_letters("कॉल ऑफिस ९ वार"), "কল অফিস ৯ বার");
        assert_eq!(bangla_letters("আচ্ছা, Google Meet এ।"), "আচ্ছা, Google Meet এ।");
    }

    /// Needs Ollama running with translategemma:4b. Run with: cargo test -- --ignored translates_with_ollama --nocapture
    #[test]
    #[ignore]
    fn translates_with_ollama() {
        let req = TranslateRequest {
            text: std::env::var("VOXLY_TEXT").unwrap_or("ভাই, আমি আজকে ক্লায়েন্টের ফিডব্যাক নিয়ে কাজ করছি।".into()),
            source_lang: "bn".into(),
            target_lang: "en".into(),
            tone: crate::ai::Tone::Professional,
            model: std::env::var("VOXLY_MODEL").unwrap_or("translategemma:4b".into()),
            provider: "ollama".into(),
            again: false,
        };
        let out = tauri::async_runtime::block_on(Ollama.translate(&req)).unwrap();
        println!("OLLAMA: {out}");
        assert!(!out.is_empty());
    }
}
