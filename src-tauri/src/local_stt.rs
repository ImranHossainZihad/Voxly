//! On-device speech-to-text with whisper.cpp. Models are downloaded once, checked against a pinned
//! SHA-256, and stored in the app data folder. Audio never leaves the computer.
use crate::downloads::{Downloads, Progress};
use crate::error::{AppError, AppResult};
use crate::spell;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

#[derive(Clone, Copy)]
pub struct File {
    url: &'static str,
    /// Of the stored file, which for a converted model is the conversion output.
    sha256: &'static str,
    /// Downloaded and stored sizes.
    bytes: u64,
    disk_bytes: u64,
}

#[derive(Serialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
pub struct Model {
    pub id: &'static str,
    pub label: &'static str,
    pub description: &'static str,
    #[serde(skip)]
    files: &'static [File],
    pub min_ram_gb: u32,
    pub rec_ram_gb: u32,
}

/// Fine-tuned Whisper medium, converted to q5_0 while downloading (no whisper.cpp file exists for it).
const fn duo_file(url: &'static str, sha256: &'static str, bytes: u64) -> File {
    File { url, sha256, bytes, disk_bytes: 539_257_671 }
}

/// Ordered from lightest to best for Bangla; the last is the recommended one. Hashes from the Hugging
/// Face file listings (2026-12-11); the duo's are of our conversion output.
pub const CATALOG: &[Model] = &[
    Model {
        id: "whisper-small",
        label: "Whisper Small",
        description: "Fastest and lightest. For English; not recommended for Bangla.",
        files: &[File {
            url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin",
            sha256: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb",
            bytes: 190_085_487,
            disk_bytes: 190_085_487,
        }],
        min_ram_gb: 4,
        rec_ram_gb: 4,
    },
    Model {
        id: "whisper-large-v3-turbo",
        label: "Whisper Large v3 Turbo",
        description: "Good for English. Poor at Bangla: most words came out wrong in our test.",
        files: &[File {
            url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
            sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
            bytes: 574_041_195,
            disk_bytes: 574_041_195,
        }],
        min_ram_gb: 8,
        rec_ram_gb: 8,
    },
    Model {
        id: "bangla-whisper-medium",
        label: "Bangla Whisper Medium",
        description: "One model. Good for pure Bangla; often misses English words.",
        files: &[File {
            url: "https://huggingface.co/SayedShaun/bengali-whisper-medium-ggml/resolve/main/ggml-model-q4_0.bin",
            sha256: "6ccc65d58a7915f8d9a6d3d45ec2d6d10c784bd2c7b40a5a6b053712040b51d1",
            bytes: 444_538_567,
            disk_bytes: 444_538_567,
        }],
        min_ram_gb: 8,
        rec_ram_gb: 8,
    },
    Model {
        id: "bangla-english-duo",
        label: "Bangla + English",
        description: "Two models listen to every sentence and Gemma 4 settles where they differ. Best for Bangla, with or without English words.",
        files: &[
            // "omi": better Bangla
            duo_file(
                "https://huggingface.co/OmiKhan/bangla-asr-whisper-medium/resolve/7a8b7bdec7d5f9e7c2b26c71e47b0b65e37cd59d/model.safetensors",
                "6b7357a0386507ca7d12c675c0b8bbe12d71fda20527b9719d1e8a54c648a1df",
                3_055_544_304,
            ),
            // "cs": better English words
            duo_file(
                "https://huggingface.co/kayees/whisper-medium-bn-en-cs/resolve/b1946029eac6604220de41cd97ae9275e9915d6b/model.safetensors",
                "04fe663cbd4326fe1e6eea62d4a9cc7eaaae60948ada46f421ffe9cf36785c8f",
                1_527_827_760,
            ),
        ],
        min_ram_gb: 8,
        rec_ram_gb: 8,
    },
];

impl Model {
    fn bytes(&self) -> u64 {
        self.files.iter().map(|f| f.bytes).sum()
    }
}

fn find(id: &str) -> AppResult<&'static Model> {
    CATALOG.iter().find(|m| m.id == id).ok_or_else(|| AppError::InvalidInput("Unknown speech model.".into()))
}

fn dir(app: &AppHandle) -> AppResult<PathBuf> {
    let d = app.path().app_data_dir().map_err(AppError::internal)?.join("models").join("whisper");
    std::fs::create_dir_all(&d).map_err(AppError::internal)?;
    Ok(d)
}

/// `{id}.bin` for one file (the name older versions used), `{id}-1.bin`, `{id}-2.bin` for more.
fn paths(dir: &Path, m: &Model) -> Vec<PathBuf> {
    match m.files.len() {
        1 => vec![dir.join(format!("{}.bin", m.id))],
        n => (1..=n).map(|i| dir.join(format!("{}-{i}.bin", m.id))).collect(),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    #[serde(flatten)]
    pub model: Model,
    pub bytes: u64,
    pub disk_bytes: u64,
    pub downloaded: bool,
}

pub fn list(app: &AppHandle) -> AppResult<Vec<ModelStatus>> {
    let d = dir(app)?;
    Ok(CATALOG
        .iter()
        .map(|m| ModelStatus {
            model: *m,
            bytes: m.bytes(),
            disk_bytes: m.files.iter().map(|f| f.disk_bytes).sum(),
            downloaded: paths(&d, m).iter().all(|p| p.exists()),
        })
        .collect())
}

pub async fn download(app: &AppHandle, id: &str) -> AppResult<()> {
    let m = find(id)?;
    let key = format!("whisper:{id}");
    let downloads = app.state::<Downloads>();
    let _guard = downloads.start(&key)?;
    let (total, mut done) = (m.bytes(), 0u64);
    for (f, dest) in m.files.iter().zip(paths(&dir(app)?, m)) {
        if !dest.exists() {
            fetch(app, &downloads, &key, f, &dest, done, total).await?;
        }
        done += f.bytes;
    }
    Ok(())
}

/// Downloads one file; `before` and `total` are progress across all files of the model.
async fn fetch(app: &AppHandle, downloads: &Downloads, key: &str, f: &File, dest: &Path, before: u64, total: u64) -> AppResult<()> {
    let part = dest.with_extension("part");
    let net = || AppError::Network("The download was interrupted. Check your connection and try again.".into());
    let mut r = reqwest::Client::new().get(f.url).send().await.map_err(|_| net())?;
    if !r.status().is_success() {
        return Err(AppError::Provider(format!("Model download failed (HTTP {}).", r.status().as_u16())));
    }
    let mut file = std::fs::File::create(&part).map_err(AppError::internal)?;
    let mut hasher = Sha256::new();
    let mut conv = f.url.ends_with(".safetensors").then(Convert::default);
    let bad = |_| AppError::Provider("The downloaded model couldn't be read, so it was deleted. Try again.".into());
    let (mut done, mut last_emit, mut out) = (before, 0u64, Vec::new());
    let result: AppResult<()> = async {
        while let Some(chunk) = r.chunk().await.map_err(|_| net())? {
            if downloads.is_cancelled(key) {
                return Err(AppError::InvalidInput("Download cancelled.".into()));
            }
            let data: &[u8] = match conv.as_mut() {
                Some(c) => {
                    out.clear();
                    c.feed(&chunk, &mut out).map_err(bad)?;
                    &out
                }
                None => &chunk,
            };
            hasher.update(data);
            file.write_all(data).map_err(AppError::internal)?;
            done += chunk.len() as u64;
            if done - last_emit > 1_000_000 || done == total {
                last_emit = done;
                let _ = app.emit("download-progress", Progress { id: key.to_string(), status: "downloading".into(), completed: done, total });
            }
        }
        conv.map_or(Ok(()), |c| c.finish().map_err(bad))
    }
    .await;
    drop(file);
    if let Err(e) = result {
        let _ = std::fs::remove_file(&part);
        return Err(e);
    }
    let hash = format!("{:x}", hasher.finalize());
    if hash != f.sha256 {
        let _ = std::fs::remove_file(&part);
        return Err(AppError::Provider("The downloaded model failed its integrity check, so it was deleted. Try again.".into()));
    }
    std::fs::rename(&part, dest).map_err(AppError::internal)?;
    Ok(())
}

pub fn delete(app: &AppHandle, id: &str) -> AppResult<()> {
    let m = find(id)?;
    for p in paths(&dir(app)?, m) {
        if p.exists() {
            std::fs::remove_file(p).map_err(AppError::internal)?;
        }
    }
    if let Some(cache) = app.try_state::<Loaded>() {
        cache.0.lock().unwrap().take_if(|(loaded, ..)| loaded == id);
    }
    Ok(())
}

/// Header of a whisper.cpp medium file: hparams (ftype q5_0), mel filters and vocabulary. The same
/// for both duo models.
const GGML_HEAD: &[u8] = include_bytes!("../resources/whisper-medium-head.bin");

#[derive(Clone, Copy, PartialEq)]
enum Src {
    F32,
    F16,
}

struct Tensor {
    name: Option<String>, // None: skipped
    dims: Vec<i32>,       // ggml order (reversed)
    src: Src,
    ty: i32, // 0 f32, 1 f16, 6 q5_0
    start: u64,
    end: u64,
}

/// Turns a Hugging Face Whisper safetensors stream into a whisper.cpp q5_0 file as it arrives, the
/// way our conv.py plus whisper.cpp's quantize tool did. The output hash proves it matched.
#[derive(Default)]
pub struct Convert {
    buf: Vec<u8>,
    todo: Option<Vec<Tensor>>, // last = next in the data; None until the header is read
    at: u64,                   // data bytes consumed
    started: bool,             // tensor header of todo.last() written
    block: Vec<f32>,
}

fn ggml_name(k: &str) -> Result<Option<String>, String> {
    const FIXED: [(&str, &str); 7] = [
        ("encoder.layer_norm.bias", "encoder.ln_post.bias"),
        ("encoder.layer_norm.weight", "encoder.ln_post.weight"),
        ("encoder.embed_positions.weight", "encoder.positional_embedding"),
        ("decoder.layer_norm.bias", "decoder.ln.bias"),
        ("decoder.layer_norm.weight", "decoder.ln.weight"),
        ("decoder.embed_positions.weight", "decoder.positional_embedding"),
        ("decoder.embed_tokens.weight", "decoder.token_embedding.weight"),
    ];
    const LAYER: [(&str, &str); 13] = [
        ("self_attn.k_proj", "attn.key"),
        ("self_attn.q_proj", "attn.query"),
        ("self_attn.v_proj", "attn.value"),
        ("self_attn.out_proj", "attn.out"),
        ("self_attn_layer_norm", "attn_ln"),
        ("encoder_attn.k_proj", "cross_attn.key"),
        ("encoder_attn.q_proj", "cross_attn.query"),
        ("encoder_attn.v_proj", "cross_attn.value"),
        ("encoder_attn.out_proj", "cross_attn.out"),
        ("encoder_attn_layer_norm", "cross_attn_ln"),
        ("fc1", "mlp.0"),
        ("fc2", "mlp.2"),
        ("final_layer_norm", "mlp_ln"),
    ];
    let n = k.strip_prefix("model.").unwrap_or(k);
    if n == "proj_out.weight" {
        return Ok(None); // the same as the token embedding
    }
    if let Some((_, g)) = FIXED.iter().find(|(h, _)| *h == n) {
        return Ok(Some(g.to_string()));
    }
    let p: Vec<&str> = n.split('.').collect();
    if p.len() > 4 && p[1] == "layers" {
        let rest = p[3..p.len() - 1].join(".");
        let (_, g) = LAYER.iter().find(|(h, _)| *h == rest).ok_or_else(|| format!("unknown tensor {k}"))?;
        return Ok(Some(format!("{}.blocks.{}.{g}.{}", p[0], p[2], p[p.len() - 1])));
    }
    Ok(Some(n.to_string()))
}

fn tensors(header: &[u8]) -> Result<Vec<Tensor>, String> {
    let h: serde_json::Map<String, serde_json::Value> = serde_json::from_slice(header).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for (k, v) in h.iter().filter(|(k, _)| *k != "__metadata__") {
        let src = match v["dtype"].as_str() {
            Some("F32") => Src::F32,
            Some("F16") => Src::F16,
            d => return Err(format!("dtype {d:?}")),
        };
        let shape: Vec<u64> = v["shape"].as_array().ok_or("shape")?.iter().filter_map(|d| d.as_u64()).collect();
        let (start, end) = (v["data_offsets"][0].as_u64().ok_or("offsets")?, v["data_offsets"][1].as_u64().ok_or("offsets")?);
        let es = if src == Src::F32 { 4 } else { 2 };
        if end < start || end - start != shape.iter().product::<u64>() * es {
            return Err(format!("size of {k}"));
        }
        let name = ggml_name(k)?;
        let n = name.as_deref().unwrap_or("");
        let mut dims: Vec<u64> = shape.into_iter().filter(|&d| d != 1).collect(); // numpy squeeze
        if n == "encoder.conv1.bias" || n == "encoder.conv2.bias" {
            dims.push(1);
        }
        let keep_f32 = ["encoder.conv1.bias", "encoder.conv2.bias", "encoder.positional_embedding", "decoder.positional_embedding"].contains(&n);
        let ty = match dims.len() {
            2 if !keep_f32 => 6,
            3 => 1,
            _ => 0,
        };
        if ty == 6 && (end - start) / es % 32 != 0 {
            return Err(format!("{k} doesn't fit q5_0 blocks"));
        }
        out.push(Tensor { name, dims: dims.iter().rev().map(|&d| d as i32).collect(), src, ty, start, end });
    }
    out.sort_by_key(|t| std::cmp::Reverse(t.start));
    Ok(out)
}

/// ggml-quants.c quantize_row_q5_0_ref for one block of 32.
fn q5_0(x: &[f32], out: &mut Vec<u8>) {
    let (mut amax, mut max) = (0f32, 0f32);
    for &v in x {
        if amax < v.abs() {
            amax = v.abs();
            max = v;
        }
    }
    let d = max / -16.0;
    let id = if d != 0.0 { 1.0 / d } else { 0.0 };
    out.extend_from_slice(&half::f16::from_f32(d).to_bits().to_le_bytes());
    let (mut qh, mut qs) = (0u32, [0u8; 16]);
    for j in 0..16 {
        let xi0 = ((x[j] * id + 16.5) as i8).min(31) as u8;
        let xi1 = ((x[j + 16] * id + 16.5) as i8).min(31) as u8;
        qs[j] = (xi0 & 0x0F) | ((xi1 & 0x0F) << 4);
        qh |= ((xi0 as u32 & 0x10) >> 4) << j;
        qh |= ((xi1 as u32 & 0x10) >> 4) << (j + 16);
    }
    out.extend_from_slice(&qh.to_le_bytes());
    out.extend_from_slice(&qs);
}

impl Convert {
    /// Appends the output for this chunk to `out`. Chunks may split anything anywhere.
    pub fn feed(&mut self, chunk: &[u8], out: &mut Vec<u8>) -> Result<(), String> {
        self.buf.extend_from_slice(chunk);
        let mut i = 0;
        if self.todo.is_none() {
            let Some(n) = self.buf.get(..8).map(|b| u64::from_le_bytes(b.try_into().unwrap()) as usize) else { return Ok(()) };
            if n > 100_000_000 {
                return Err("header too large".into());
            }
            if self.buf.len() < 8 + n {
                return Ok(());
            }
            self.todo = Some(tensors(&self.buf[8..8 + n])?);
            out.extend_from_slice(GGML_HEAD);
            i = 8 + n;
        }
        let todo = self.todo.as_mut().unwrap();
        while let Some(t) = todo.last() {
            if self.at < t.start {
                let skip = (t.start - self.at).min((self.buf.len() - i) as u64);
                i += skip as usize;
                self.at += skip;
                if self.at < t.start {
                    break;
                }
            }
            if !self.started {
                if let Some(name) = &t.name {
                    for v in [t.dims.len() as i32, name.len() as i32, t.ty].iter().chain(&t.dims) {
                        out.extend_from_slice(&v.to_le_bytes());
                    }
                    out.extend_from_slice(name.as_bytes());
                }
                self.started = true;
            }
            let es = if t.src == Src::F32 { 4 } else { 2 };
            let n = ((self.buf.len() - i) as u64).min(t.end - self.at) as usize / es * es;
            for e in self.buf[i..i + n].chunks_exact(es) {
                if t.name.is_none() {
                    break;
                }
                let (v, h) = match t.src {
                    Src::F32 => {
                        let v = f32::from_le_bytes(e.try_into().unwrap());
                        (v, half::f16::from_f32(v))
                    }
                    Src::F16 => {
                        let h = half::f16::from_bits(u16::from_le_bytes(e.try_into().unwrap()));
                        (h.to_f32(), h)
                    }
                };
                match t.ty {
                    0 => out.extend_from_slice(&v.to_le_bytes()),
                    1 => out.extend_from_slice(&h.to_bits().to_le_bytes()),
                    _ => {
                        self.block.push(h.to_f32()); // quantized from the f16-rounded values, as the quantize tool saw them
                        if self.block.len() == 32 {
                            q5_0(&self.block, out);
                            self.block.clear();
                        }
                    }
                }
            }
            i += n;
            self.at += n as u64;
            if self.at < t.end {
                break;
            }
            todo.pop();
            self.started = false;
        }
        self.buf.drain(..i);
        Ok(())
    }

    pub fn finish(self) -> Result<(), String> {
        match self.todo {
            Some(t) if t.is_empty() && self.buf.is_empty() => Ok(()),
            _ => Err("the file ended early".into()),
        }
    }
}

/// The contexts of the current model (both files for the duo) stay in memory so the next recording
/// starts fast, and are freed after 5 idle minutes (over 1 GB).
#[derive(Default)]
pub struct Loaded(pub Mutex<Slot>);

/// Model id, its contexts, last use.
type Slot = Option<(String, Vec<WhisperContext>, Instant)>;

const IDLE: Duration = Duration::from_secs(300);

/// One background thread. Holding the lock means a context is in use, so it is never dropped then.
pub fn free_when_idle(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(30));
        app.state::<Loaded>().0.lock().unwrap().take_if(|(.., used)| used.elapsed() > IDLE);
    });
}

pub fn no_speech() -> AppError {
    AppError::InvalidInput("No speech was detected. Try again closer to the mic.".into())
}

fn loaded<'a>(models_dir: &Path, cache: &'a Loaded, m: &Model) -> AppResult<MutexGuard<'a, Slot>> {
    let ps = paths(models_dir, m);
    if !ps.iter().all(|p| p.exists()) {
        return Err(AppError::InvalidInput(format!("{} isn't downloaded yet. Download it in Settings → AI.", m.label)));
    }
    let mut slot = cache.0.lock().unwrap();
    if slot.as_ref().map(|(id, ..)| id != m.id).unwrap_or(true) {
        *slot = None; // free the old model before loading the new one
        let ctxs = ps
            .iter()
            .map(|p| {
                let mut params = WhisperContextParameters::default();
                params.flash_attn(true); // whisper-cli's default, which the duo was measured with
                WhisperContext::new_with_params(p, params)
            })
            .collect::<Result<Vec<_>, _>>()
            .map_err(|_| AppError::Internal("Couldn't load the speech model. Delete and download it again.".into()))?;
        *slot = Some((m.id.to_string(), ctxs, Instant::now()));
    }
    Ok(slot)
}

/// Loads a model ahead of the first recording.
pub fn warm_up(app: &AppHandle, id: &str) -> AppResult<()> {
    loaded(&dir(app)?, &app.state::<Loaded>(), find(id)?).map(drop)
}

/// `samples`: levelled 16 kHz mono f32 PCM. One text per model file; the duo's may be empty.
pub fn transcribe(app: &AppHandle, id: &str, samples: &[f32], lang: &str) -> AppResult<Vec<String>> {
    transcribe_in(&dir(app)?, &app.state::<Loaded>(), id, samples, lang)
}

pub fn transcribe_in(models_dir: &Path, cache: &Loaded, id: &str, samples: &[f32], lang: &str) -> AppResult<Vec<String>> {
    let m = find(id)?;
    if samples.len() < 16_000 / 4 {
        return Err(AppError::InvalidInput("That was too short. Hold on a moment longer and try again.".into()));
    }
    let mut slot = loaded(models_dir, cache, m)?;
    let (_, ctxs, used) = slot.as_mut().unwrap();
    let lang = if ctxs.len() > 1 { "bn" } else { lang }; // the duo models are Bangla fine-tunes
    let texts = ctxs.iter().enumerate().map(|(i, c)| decode(c, samples, lang, i == 1)).collect::<AppResult<Vec<_>>>()?;
    *used = Instant::now();
    if texts.len() == 1 && texts[0].is_empty() {
        return Err(no_speech());
    }
    Ok(texts)
}

/// Greedy, no fallback. Whisper stops after about 220 tokens per pass, which silently dropped the end
/// of fast Bangla, so a piece that reaches that is cut at a pause and decoded in two halves.
/// `spells`: for the duo's second model, which needs help with English words (see spell.rs).
pub fn decode(ctx: &WhisperContext, samples: &[f32], lang: &str, spells: bool) -> AppResult<String> {
    let mut state = ctx.create_state().map_err(AppError::internal)?;
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_language(Some(if lang == "auto" { "auto" } else { lang }));
    let threads = std::thread::available_parallelism().map(|n| n.get().min(8)).unwrap_or(4);
    params.set_n_threads(threads as i32);
    params.set_no_timestamps(true);
    params.set_temperature_inc(0.0);
    if samples.len() <= 15 * 16_000 {
        params.set_audio_ctx(768); // 20-25% faster at the same accuracy
    }
    if spells {
        params.set_max_tokens(1); // only hear the audio; spell::decode writes the text
    }
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    // No initial prompt: on 12 FLEURS Bangla clips a prompt raised word errors from 4% to 25%,
    // turning long sentences into short garbled ones.
    state.full(params, samples).map_err(|_| AppError::Internal("Speech recognition failed. Try again.".into()))?;
    let (text, tokens) = if spells {
        let Some(silence) = state.get_segment(0).map(|s| s.no_speech_probability()) else {
            return decode(ctx, samples, lang, false); // maybe silence: the usual way looks at more than one token
        };
        let (ids, mean) = spell::decode(ctx, &mut state, threads)?;
        if silence > 0.6 && mean < -1.0 {
            return Ok(String::new()); // Whisper's own rule
        }
        let bytes: Vec<u8> = ids.iter().filter_map(|&t| ctx.token_to_bytes(t).ok()).flatten().copied().collect();
        (String::from_utf8_lossy(&bytes).into_owned(), ids.len() as i32)
    } else {
        let texts: Vec<_> = state.as_iter().filter_map(|s| s.to_str_lossy().ok().map(|t| t.into_owned())).collect();
        (texts.join(" "), state.as_iter().map(|s| s.n_tokens()).sum())
    };
    drop(state);
    if tokens >= 215 && samples.len() > 8 * 16_000 {
        let cut = quietest_cut(samples);
        let halves = [decode(ctx, &samples[..cut], lang, spells)?, decode(ctx, &samples[cut..], lang, spells)?];
        return Ok(halves.join(" ").trim().to_string());
    }
    Ok(text.split_whitespace().collect::<Vec<_>>().join(" "))
}

/// Middle of the quietest 300 ms between 40% and 60% of the piece.
fn quietest_cut(samples: &[f32]) -> usize {
    const W: usize = 4_800;
    let mut sq = vec![0f64; samples.len() + 1];
    for (i, v) in samples.iter().enumerate() {
        sq[i + 1] = sq[i] + (*v as f64) * (*v as f64);
    }
    let (lo, hi) = (samples.len() * 2 / 5, (samples.len() * 3 / 5).saturating_sub(W));
    let start = (lo..=hi.max(lo)).step_by(160).min_by(|&a, &b| (sq[a + W] - sq[a]).total_cmp(&(sq[b + W] - sq[b]))).unwrap_or(lo);
    start + W / 2
}

/// Brings quiet speech to a steady level: gain = 0.7 / the 98th percentile of 20 ms frame peaks, at
/// most 60x. Scaling to the single highest peak failed because the Enter key that ends a recording
/// clicks far louder than quiet speech. Near-silence is left alone so room noise isn't blown up.
pub fn level(samples: &[f32]) -> Vec<f32> {
    let mut peaks: Vec<f32> = samples.chunks(320).map(|f| f.iter().fold(0f32, |m, v| m.max(v.abs()))).collect();
    peaks.sort_by(f32::total_cmp);
    let Some(&top) = peaks.last() else { return Vec::new() };
    let pos = 0.98 * (peaks.len() - 1) as f32;
    let lo = peaks[pos as usize];
    let p98 = lo + (peaks.get(pos as usize + 1).unwrap_or(&top) - lo) * pos.fract(); // numpy's linear percentile
    if p98 < 0.0005 {
        return samples.to_vec();
    }
    let gain = (0.7 / p98).min(60.0);
    samples.iter().map(|v| (v * gain).clamp(-1.0, 1.0)).collect()
}

/// Raw little-endian f32 bytes from the webview → samples.
pub fn pcm_from_bytes(bytes: &[u8]) -> AppResult<Vec<f32>> {
    if bytes.len() % 4 != 0 {
        return Err(AppError::InvalidInput("Audio data is malformed.".into()));
    }
    if bytes.len() > 16_000 * 4 * 600 {
        return Err(AppError::InvalidInput("Recording is too long for local transcription (10 minutes max).".into()));
    }
    Ok(bytes.chunks_exact(4).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_is_sane_and_pcm_parses() {
        for m in CATALOG {
            for f in m.files {
                assert_eq!(f.sha256.len(), 64);
                assert!(f.url.starts_with("https://huggingface.co/"));
            }
            assert!(m.min_ram_gb <= m.rec_ram_gb);
        }
        let duo = CATALOG.last().unwrap();
        assert_eq!((duo.id, duo.bytes()), ("bangla-english-duo", 4_583_372_064));
        let d = Path::new("/m");
        assert_eq!(paths(d, find("whisper-small").unwrap()), vec![d.join("whisper-small.bin")]);
        assert_eq!(paths(d, duo), vec![d.join("bangla-english-duo-1.bin"), d.join("bangla-english-duo-2.bin")]);
        let bytes: Vec<u8> = [0.5f32, -1.0].iter().flat_map(|f| f.to_le_bytes()).collect();
        assert_eq!(pcm_from_bytes(&bytes).unwrap(), vec![0.5, -1.0]);
        assert!(pcm_from_bytes(&[0, 1, 2]).is_err());
    }

    #[test]
    fn levels_speech_not_clicks_or_silence() {
        // 1 s of quiet speech (peaks 0.01) ending in a loud key click.
        let mut x: Vec<f32> = (0..16_000).map(|i| if i % 320 == 0 { 0.01 } else { 0.001 }).collect();
        x.extend([0.9, -0.9]);
        let y = level(&x);
        assert!((y[0] - 0.6).abs() < 1e-4, "gain capped at 60x"); // 0.7/0.01 = 70 → 60
        assert_eq!(y[16_000], 1.0, "clamped");
        let z = level(&vec![0.02; 3_200]);
        assert!((z[0] - 0.7).abs() < 1e-4);
        assert_eq!(level(&[0.0004, -0.0002]), vec![0.0004, -0.0002]);
    }

    #[test]
    fn cuts_at_the_pause_in_the_middle() {
        let mut x = vec![0.5f32; 16_000 * 10];
        x[16_000 * 9 / 2..16_000 * 9 / 2 + 4_800].fill(0.0); // pause at 4.5-4.8 s
        assert_eq!(quietest_cut(&x), 16_000 * 9 / 2 + 2_400);
    }

    /// A tiny safetensors with every kind of tensor, fed one byte at a time, out of data order.
    #[test]
    fn converts_safetensors_to_ggml() {
        let ramp: Vec<f32> = (0..32).map(|j| j as f32 - 16.0).collect();
        let f16s = |v: &[f32]| v.iter().flat_map(|x| half::f16::from_f32(*x).to_le_bytes()).collect::<Vec<u8>>();
        let f32s = |v: &[f32]| v.iter().flat_map(|x| x.to_le_bytes()).collect::<Vec<u8>>();
        let ints = |v: &[i32]| v.iter().flat_map(|x| x.to_le_bytes()).collect::<Vec<u8>>();
        let q = [ramp.clone(), vec![0.0; 32]].concat();
        let data = [f16s(&ramp), f32s(&[1.5, -2.0]), f32s(&[7.0; 32]), f16s(&[0.5; 12]), f32s(&q)].concat();
        let header = serde_json::json!({
            "__metadata__": { "format": "pt" },
            "model.decoder.layers.3.encoder_attn.q_proj.weight": { "dtype": "F32", "shape": [2, 32], "data_offsets": [224, 480] },
            "model.encoder.layers.0.fc1.weight": { "dtype": "F16", "shape": [1, 32], "data_offsets": [0, 64] },
            "model.encoder.conv1.bias": { "dtype": "F32", "shape": [2], "data_offsets": [64, 72] },
            "proj_out.weight": { "dtype": "F32", "shape": [1, 32], "data_offsets": [72, 200] },
            "model.encoder.conv1.weight": { "dtype": "F16", "shape": [2, 2, 3], "data_offsets": [200, 224] },
        })
        .to_string();
        let file = [&(header.len() as u64).to_le_bytes()[..], header.as_bytes(), &data].concat();
        let (mut c, mut out) = (Convert::default(), Vec::new());
        for b in file.chunks(1) {
            c.feed(b, &mut out).unwrap();
        }
        c.finish().unwrap();

        let mut want = GGML_HEAD.to_vec();
        want.extend(ints(&[1, 29, 0, 32])); // squeezed to 1 dim: f32
        want.extend(b"encoder.blocks.0.mlp.0.weight");
        want.extend(f32s(&ramp));
        want.extend(ints(&[2, 18, 0, 1, 2])); // reshaped to (2, 1), dims reversed, kept f32
        want.extend(b"encoder.conv1.bias");
        want.extend(f32s(&[1.5, -2.0]));
        want.extend(ints(&[3, 20, 1, 3, 2, 2])); // proj_out skipped; 3 dims: f16
        want.extend(b"encoder.conv1.weight");
        want.extend(f16s(&[0.5; 12]));
        want.extend(ints(&[2, 40, 6, 32, 2])); // 2 dims: q5_0
        want.extend(b"decoder.blocks.3.cross_attn.query.weight");
        q5_0(&ramp, &mut want);
        q5_0(&[0.0; 32], &mut want);
        assert_eq!(out.len(), want.len());
        assert!(out == want);

        let mut cut = Convert::default();
        cut.feed(&file[..file.len() - 1], &mut Vec::new()).unwrap();
        assert!(cut.finish().is_err());
    }

    #[test]
    fn q5_0_matches_ggml_reference() {
        let x: Vec<f32> = (0..32).map(|j| j as f32 - 16.0).collect();
        let mut out = Vec::new();
        q5_0(&x, &mut out);
        let mut want = half::f16::from_f32(1.0).to_le_bytes().to_vec(); // d = max / -16 = -16 / -16
        want.extend(0xFFFF_0000u32.to_le_bytes()); // 5th bit set for the upper half (16..31)
        want.extend((0..16u8).map(|j| j | (j << 4)));
        assert_eq!(out, want);
        out.clear();
        q5_0(&[0.0; 32], &mut out); // d = 0 / -16 = -0.0 (as in C): every value becomes 16
        assert_eq!(out, [&[0, 0x80, 0xFF, 0xFF, 0xFF, 0xFF][..], &[0; 16]].concat());
    }

    /// The real sources must convert to the pinned files. Reads in uneven chunks:
    /// VOXLY_SAFETENSORS=<model.safetensors> cargo test --release -- --ignored converts_real_model --nocapture
    #[test]
    #[ignore]
    fn converts_real_model() {
        use std::io::Read;
        let mut f = std::fs::File::open(std::env::var("VOXLY_SAFETENSORS").unwrap()).unwrap();
        let (mut c, mut out, mut h, mut n) = (Convert::default(), Vec::new(), Sha256::new(), 0u64);
        let mut buf = vec![0u8; 1 << 20];
        for size in [1usize, 7, 3, 65_536, 1_000_003, 13, 333_333].iter().cycle() {
            let k = f.read(&mut buf[..*size]).unwrap();
            if k == 0 {
                break;
            }
            out.clear();
            c.feed(&buf[..k], &mut out).unwrap();
            h.update(&out);
            n += out.len() as u64;
        }
        c.finish().unwrap();
        let hash = format!("{:x}", h.finalize());
        println!("CONVERTED {n} bytes sha256 {hash}");
        assert!(CATALOG.last().unwrap().files.iter().any(|f| f.sha256 == hash && f.disk_bytes == n));
    }

    /// The app's path for every *.raw (16 kHz mono f32) piece in a folder: level, decode with each
    /// model, merge, translate, tone. VOXLY_STT_DIR holds the model files.
    /// VOXLY_STT_DIR=.. VOXLY_EVAL_DIR=.. [VOXLY_STT_MODEL VOXLY_MODEL VOXLY_TONE] cargo test --release -- --ignored transcribes_real_audio --nocapture
    #[test]
    #[ignore]
    fn transcribes_real_audio() {
        use crate::ai::{ollama, Tone, TranslateRequest};
        let var = |k: &str, d: &str| std::env::var(k).unwrap_or(d.into());
        let dir = PathBuf::from(var("VOXLY_STT_DIR", ""));
        let (model, llm) = (var("VOXLY_STT_MODEL", "bangla-english-duo"), var("VOXLY_MODEL", "gemma4:e2b-it-qat"));
        let tone: Tone = serde_json::from_value(serde_json::json!(var("VOXLY_TONE", "casual"))).unwrap();
        let cache = Loaded::default();
        let t0 = Instant::now();
        drop(loaded(&dir, &cache, find(&model).unwrap()).unwrap());
        println!("LOAD {:.1}s", t0.elapsed().as_secs_f32());
        for (piece, clip) in clips().iter().enumerate() {
            let samples = level(&pcm_from_bytes(&std::fs::read(clip).unwrap()).unwrap());
            let mut secs = Vec::new();
            let mut t = Instant::now();
            let mut lap = |secs: &mut Vec<String>| {
                secs.push(format!("{:.1}", t.elapsed().as_secs_f32()));
                t = Instant::now();
            };
            let mut texts = Vec::new();
            {
                let slot = cache.0.lock().unwrap();
                for (i, c) in slot.as_ref().unwrap().1.iter().enumerate() {
                    texts.push(decode(c, &samples, "bn", i == 1).unwrap());
                    lap(&mut secs);
                }
            }
            let merged = match <[String; 2]>::try_from(texts.clone()) {
                Ok([a, b]) => tauri::async_runtime::block_on(ollama::merge(&llm, a, b, &samples, piece as u32)).unwrap(),
                Err(t) => t.concat(),
            };
            lap(&mut secs);
            let req = TranslateRequest { text: merged.clone(), source_lang: "bn".into(), target_lang: "en".into(), tone, model: llm.clone(), provider: "ollama".into(), again: false };
            let english = tauri::async_runtime::block_on(ollama::literal(&req, &merged)).unwrap();
            lap(&mut secs);
            let toned = tauri::async_runtime::block_on(ollama::retone(&req, &english));
            lap(&mut secs);
            println!("CLIP\t{}\t{:.1}s audio\tsecs {}", clip.file_stem().unwrap().to_string_lossy(), samples.len() as f32 / 16_000.0, secs.join(" "));
            for (i, t) in texts.iter().enumerate() {
                println!("  text {}: {t}", i + 1);
            }
            println!("  merged: {merged}\n  english: {english}\n  {}: {}", var("VOXLY_TONE", "casual"), toned.as_deref().unwrap_or("(kept step 1)"));
        }
    }

    fn clips() -> Vec<PathBuf> {
        let dir = PathBuf::from(std::env::var("VOXLY_EVAL_DIR").unwrap());
        let mut clips: Vec<_> = std::fs::read_dir(&dir).unwrap().filter_map(|e| e.ok()).map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "raw")).collect();
        clips.sort();
        clips
    }

    /// Accuracy comparison. VOXLY_EVAL_DIR holds *.raw (16 kHz f32) clips; VOXLY_EVAL_MODELS is a
    /// comma list of ggml files. Prints one TSV line per model × clip.
    #[test]
    #[ignore]
    fn eval_models() {
        for m in std::env::var("VOXLY_EVAL_MODELS").unwrap().split(',') {
            let ctx = WhisperContext::new_with_params(m, WhisperContextParameters::default()).unwrap();
            let t0 = Instant::now();
            for c in clips() {
                let samples = level(&pcm_from_bytes(&std::fs::read(&c).unwrap()).unwrap());
                let text = decode(&ctx, &samples, "bn", false).unwrap_or_default();
                println!("EVAL\t{m}\t{}\t{text}", c.file_stem().unwrap().to_string_lossy());
            }
            println!("TIME\t{m}\t{:?}", t0.elapsed());
        }
    }
}
