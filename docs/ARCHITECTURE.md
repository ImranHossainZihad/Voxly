# Voxly AI — Technical Architecture

Status: Phase 1 deliverable. Written 2026-12-10 after checking the Tauri 2 docs (v2.tauri.app) and the OpenAI API docs (developers.openai.com).

## 1. Environment found

| Item | Value |
|---|---|
| Machine | macOS 14.5, Apple Silicon (arm64) |
| Node / npm | v26.13.0 / 11.20.0 |
| Rust | not installed, so installed with rustup (stable). Tauri 2 plugins need Rust ≥ 1.94 |
| Xcode CLT | present |
| Windows machine | **none available**. Windows builds are configured but cannot be built or tested here |
| Repository | empty folder, no git |

## 2. Technology decisions

| Concern | Decision | Why |
|---|---|---|
| Desktop shell | **Tauri 2** | Small binaries, low idle CPU, one codebase for macOS and Windows, and the same core can later target iOS and Android |
| UI | React + TypeScript + Vite + Tailwind CSS v4 | As the PRD asks. Tailwind v4 uses CSS-first tokens, so no config file is needed |
| Native layer | Rust (in `src-tauri`) | Global shortcuts, clipboard, key injection, keychain, focus tracking |
| AI calls | **Made from Rust, not from the webview** | The API key never enters JS, the bundle or logs |
| Secrets | OS credential store through the `keyring` crate (macOS Keychain, Windows Credential Manager) | PRD §9 |
| Settings | `tauri-plugin-store` (JSON in the app data dir) | Official plugin. Settings are not secrets |
| History | SQLite through `rusqlite` (bundled) in Rust | Local by default, searchable, testable with `cargo test` |
| Audio capture | `AudioWorklet` in the webview (WKWebView / WebView2) → raw 16 kHz PCM to Rust | No native audio dependency. Device picker through `enumerateDevices` |
| Speech-to-text | OpenAI `POST /v1/audio/transcriptions`, default model `gpt-transcribe`, `language=bn` | Recommended model in the current docs. `whisper-1` and the `gpt-4o-*-transcribe` models are deprecated (shutdown 2027-02-26) |
| Translation | OpenAI `POST /v1/responses` with `instructions` + `input`. The default model is a setting (default `gpt-6-luna`, the low-cost tier); the user can pick any model returned by `GET /v1/models` | No hardcoded model lock-in |
| Global shortcuts | `tauri-plugin-global-shortcut` | Official |
| Clipboard | `tauri-plugin-clipboard-manager` | Official |
| Launch at login | `tauri-plugin-autostart` | Official |
| Tray / menu bar | Tauri core `tray-icon` feature | Official |
| Key injection | `enigo` crate (CGEvent on macOS, SendInput on Windows) | Cross-platform, maintained |

**No separate Node backend in the MVP.** The Rust core acts as the backend: it holds the key and calls the provider. That means no server to host and no user content passing through our servers. A `backend/` proxy service (auth, rate limits, validation) is planned for when mobile keyboards arrive, because iOS and Android keyboard extensions should not each hold a raw provider key. It reuses the same provider contracts (§4).

**No Supabase in the MVP.** Cloud sync is a roadmap item, and the PRD forbids uploading history without consent.

## 3. Layers

```
┌──────────────── React UI (src/) ────────────────┐
│ screens: Onboarding · Dashboard · Floating ·    │
│          History · Settings                     │
│ hooks: useTranslate · useRecorder · useSettings │
│ services/ (typed wrappers around invoke())      │
└────────────────────── IPC ───────────────────────┘
┌──────────────── Rust core (src-tauri/src) ──────┐
│ commands.rs    – IPC surface, input validation  │
│ ai/            – provider traits + OpenAI impl  │
│ history.rs     – SQLite                         │
│ secrets.rs     – keychain                       │
│ insert.rs      – focus tracking + paste         │
│ shortcuts.rs / tray / windows                   │
└──────────────────────────────────────────────────┘
```

Two windows, both from one React bundle (routed by window label):

- `main`: the full app (dashboard, history, settings, onboarding).
- `assistant`: the floating assistant. Always on top, frameless, hidden until the shortcut fires, and skipped in the taskbar. A 248×56 bar at the bottom middle of the screen the mouse is on; it grows upward to 480×340 to type, to review a result or to show an error.

## 4. Provider contracts

```rust
trait SpeechRecognitionProvider { async fn transcribe(&self, audio: Vec<u8>, mime: &str, lang: &str) -> Result<String>; }
trait TranslationProvider       { async fn translate(&self, req: TranslateRequest) -> Result<String>; }
// TranslateRequest { text, source_lang, target_lang, tone }
```

Writing style (tone) is applied inside the translation prompt. A separate `WritingEnhancementProvider` (same-language polish) is deferred until a feature needs it. Adding a provider means one new struct implementing the traits plus one entry in the provider list.

Source and target languages are BCP-47 codes in the request, so adding Hindi, Arabic and others only needs list entries and a prompt that already names the languages.

### Engines (added 2026-12-11)

| Job | Cloud | Local |
|---|---|---|
| Writing (translation) | OpenAI (`ai/openai.rs`), Claude (`ai/anthropic.rs`) | Ollama (`ai/ollama.rs`) |
| Speech-to-text | OpenAI | whisper.cpp via `whisper-rs` (`local_stt.rs`) |

Local speech: the webview captures raw samples (`services/recorder.ts`), resamples them to 16 kHz mono f32 as they arrive (`services/audio.ts`), cuts long recordings at pauses into pieces of at most 28 s (`utils/chunk.ts`) and sends each to `transcribe_local` (`services/transcriber.ts`). Pieces go out while the user is still speaking: when more than 28 s are waiting, the first 14-24 s are sent, cut at the quietest pause. The default model, `bangla-english-duo`, is two Whisper-medium fine-tunes: both transcribe the piece, then Gemma 4 in Ollama hears it and settles where they differ (`ai/ollama.rs: merge`; text 1 is kept if that fails). Speech models stay loaded for 5 idle minutes.

The duo's second model writes English letter by letter, by ear ("recearce", "wining"). `spell.rs` runs that model itself: at each English word it searches for a word from `words.txt` that is close to the model's own spelling and that the model finds likely too. Names and unknown words without a good match stay as they are. `words.txt` (25,158 words, each with a weight from 1 to 10000) is made of the words of the [English Speller Database](https://wordlist.aspell.net) (size 60, US and GB, copyright 2000-2026 Kevin Atkinson, free to use with this notice) that occur at least once in a million words, by the mean of [FrequencyWords 2018](https://github.com/hermitdave/FrequencyWords) (film subtitles, CC BY-SA 4.0) and [Google web counts](https://norvig.com/ngrams/), plus common Bangladeshi names and design and office words; vulgar words are left out. To add a word, put `word<TAB>10000` at its place in the alphabet.

Local translation with Gemma 4 is two calls: a faithful English version, then a rewrite in the chosen tone that is dropped if it loses a name or number. Prompts are in `ai/prompts.json`. Every Ollama request uses the same `num_ctx` and `use_mmap`, or Ollama reloads the model. Model catalogs with download URLs and SHA-256 hashes live in Rust, so the webview cannot make Voxly download arbitrary files. `sysinfo_cmd.rs` reports RAM/CPU for recommendations (`utils/recommend.ts`).

## 5. Key flows

**Text:** UI → `translate_text` → validate (non-empty, ≤ 5,000 chars) → provider → result → optional history insert.

**Voice:** the user presses the mic → `getUserMedia` (only at that moment) → raw samples through an `AudioWorklet` → stop (by the user, at the max-length setting, or when the window is hidden, which throws the audio away) → tracks stopped right away → PCM to `transcribe_local`, or WAV to `transcribe_audio` (≤ 25 MB) → transcripts joined → Bangla transcript shown → `translate_text`. With a local speech model, recordings over 28 s are worked through during the recording; audio for a cloud provider leaves only after stop, so a cancelled recording was never sent. Raw audio stays in memory only and is never written to disk.

**Insert (the hardest part):**
1. When the shortcut fires, Rust records the frontmost app **before** showing the assistant (macOS: `NSWorkspace.frontmostApplication` pid. Windows: `GetForegroundWindow` HWND).
2. On Insert (by itself after speaking, if "Insert automatically" is on): write the result to the clipboard → hide the assistant, which gives focus back → wait 180 ms → send ⌘V / Ctrl+V. The result stays on the clipboard, so the user can paste it again.
3. If permission is missing or the target cannot be re-activated: the text stays on the clipboard and the UI says "Copied. Press ⌘V to paste." and hides after 1.5 s. macOS's own permission dialog appears once per run.
4. A click elsewhere (for example into the text field) hides the assistant only when it is idle. While it listens or works it stays, and the shortcut still finishes the recording. Hidden with ⌘H, it closes the mic.

## 6. Technical risks

| Risk | Impact | Mitigation |
|---|---|---|
| **macOS Accessibility permission** is needed to post the ⌘V keystroke | Insert silently does nothing | Check `AXIsProcessTrusted()` before inserting. Onboarding explains it and opens System Settings. Copy fallback |
| Accessibility trust is tied to the code signature; dev builds change signature on rebuild | Permission "lost" after each rebuild in dev | `npm run app` signs with a fixed local certificate, so it stays (DEVELOPMENT.md) |
| **Windows foreground lock**: `SetForegroundWindow` is refused unless the caller is foreground | Paste goes to the wrong window | We are the foreground window at the moment of Insert, which is allowed. Fall back to copy if the HWND is gone |
| Windows UIPI: cannot inject into elevated (admin) apps | Insert fails into admin apps | Documented limitation + copy fallback. No bypass attempted |
| Secure input fields (passwords) block synthetic input | By design | Not bypassed (PRD) |
| **Default shortcut conflicts**: ⌥Space is used by ChatGPT desktop and Alfred on macOS; Alt+Space opens the window system menu on Windows | Shortcut does nothing or steals a system key | Default **Alt+Shift+Space** (⌥⇧Space) on both. Registration errors are shown in Settings and the user can rebind |
| **Microphone in the webview**: macOS needs `NSMicrophoneUsageDescription` in Info.plist (Tauri issue #10898), and signed builds need the `com.apple.security.device.audio-input` entitlement | `getUserMedia` fails | Ship `src-tauri/Info.plist` + `Entitlements.plist`. Error states for denied and no-device |
| **A mic and speakers at different sample rates** (a 48 kHz mic next to 44.1 kHz speakers): WebKit opens a plain mic (`echoCancellation: false`) at the speakers' rate, and macOS then refuses every read | The mic opens without an error and WebKit sends only zeros | The recorder asks for 48 kHz. If no sound comes within 2 s, it reopens the mic through Apple's voice processing, which takes any rate |
| Floating window steals focus from the target app | Insert lands in the wrong place | Steps 1–2 above. A non-activating NSPanel is a later improvement |
| Transparent windows on macOS | Rendering glitches | `macOSPrivateApi` is a no-op from Tauri 2.12.1 on. Keep a solid rounded background as a fallback |
| Bangla STT quality (`bn` is not listed explicitly in the docs) | Poor transcripts | `language=bn`, no prompt hint (it raised word errors from 4% to 25%). Transcript is shown and editable before translation |
| Provider/model names change | Broken defaults | Model is a setting. The list comes from `GET /v1/models` |
| No Windows machine here | Windows untested | Configured only. Testing checklist in TESTING.md. CI build suggested |

## 7. Project structure

```
src/                     React app
  components/            Button, Select, Toast, Textarea, ToneChips, …
  screens/               Onboarding, Dashboard, Assistant, History, Settings
  hooks/                 useTranslate, useRecorder, useSettings
  services/              ipc.ts (typed invoke), recorder.ts, transcriber.ts, settings.ts
  types/                 shared TS types
  styles/                tokens.css (design system)
src-tauri/
  src/                   lib.rs, commands.rs, ai/, history.rs, secrets.rs, insert.rs
  capabilities/          per-window permission files
  Info.plist, Entitlements.plist
docs/                    PRD, ARCHITECTURE, DEVELOPMENT, CHECKLIST, API_SETUP, TESTING, RELEASE
```

`backend/` is deliberately absent until the mobile phase (see §2).

## 8. Security notes

- The API key is written once to the keychain and read only in Rust. The webview only learns whether a key exists.
- CSP enabled. The webview makes no network calls; all HTTP happens in Rust.
- Logs contain error kinds and HTTP status codes, never transcript or translation text.
- History can be turned off. Clear-all deletes the rows and runs `VACUUM`.
