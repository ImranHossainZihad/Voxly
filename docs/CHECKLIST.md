# Implementation Checklist

Legend: `[x]` done and verified · `[~]` done but not verified on real hardware/OS · `[ ]` pending

Order: a working Bangla **text → English** loop end to end first, then voice, then the floating assistant, then native integrations.

## Phase 1 — Research & Architecture
- [x] Inspect the environment (macOS 14.5 arm64, Node 26, no Rust → installed)
- [x] Check the Tauri 2 docs (plugins, capabilities, tray, mic in the webview)
- [x] Check the OpenAI docs (transcriptions, responses, models)
- [x] PRD.md, ARCHITECTURE.md, DEVELOPMENT.md, this checklist
- [x] Risks identified (ARCHITECTURE §6)

## Phase 2 — Foundation + text translation (first end-to-end slice)
- [x] Scaffold Tauri 2 + React + TS + Vite + Tailwind v4
- [x] Design tokens (color, type, spacing, radius, motion; light + dark)
- [x] Core components: Button, Textarea, Select, ToneChips, Toast, empty/error states
- [~] Rust: keychain secrets (set / has / delete)
- [~] Rust: provider traits + OpenAI translation (Responses API), timeout + retry
- [~] Rust: `test_connection` (GET /v1/models) + model list
- [x] Dashboard: input, tone, translate, editable output, copy, regenerate, clear
- [~] Settings persistence (plugin-store)
- [x] Unit tests: prompt building, input validation, response parsing
- [ ] Verify: a real Bangla sentence translates in the running app (needs API key)

## Phase 3 — Voice
- [x] Info.plist mic description + entitlements
- [~] useRecorder (MediaRecorder, max length, level meter, cleanup)
- [~] Rust: transcription (multipart, `gpt-transcribe`, `bn`)
- [~] Error states: denied, no device, network, too long
- [~] Mic device selection in Settings

## Phase 4 — Floating assistant + native integration
- [~] `assistant` window (frameless, on top, hidden, draggable, compact/expanded)
- [~] Global shortcuts (register, rebind, conflict errors)
- [~] Previous-app tracking (macOS: app.hide() returns focus; Windows: HWND)
- [~] Insert: clipboard swap + paste + restore; Accessibility check on macOS
- [x] Enter = insert, Esc = close
- [~] Tray / menu bar + launch at login

## Phase 3b — More engines (requested 2026-12-11)
- [x] Claude provider (API key, Messages API 2026-10-21) — unit-tested; not run against the real API (no key)
- [x] "Sign in with Claude subscription": **not built**: Anthropic does not permit it in third-party apps (see API_SETUP.md)
- [x] Ollama: status, install link, pull with progress + cancel, delete, translate
- [x] Local Whisper (whisper.cpp + Metal): download with SHA-256 check, progress, cancel, transcribe — verified with a real model + real audio
- [x] Hardware detection + per-model fit ("Recommended / Runs well / May be slow / Too heavy")
- [x] Engine choice in Settings: writing (OpenAI / Claude / local) and speech (OpenAI / local)
- [~] Verified in the running app end to end

## Phase 5 — History, onboarding, polish
- [x] SQLite history: add, search, date groups, copy, delete, clear, off switch
- [x] Onboarding flow
- [x] Theme: system / light / dark
- [ ] Accessibility pass (focus order, labels, contrast)
- [ ] TESTING.md with manual matrix (apps × OS)

## Phase 6 — Release
- [ ] macOS .app / .dmg build
- [ ] Windows .msi / NSIS config (built in CI or on a Windows machine)
- [ ] Signing + notarization guide, RELEASE.md, API_SETUP.md, user docs

## Verification log (2026-12-11, macOS 14.5 arm64)
- `cargo test`: 6/6 pass (prompt, validation, response parsing, error mapping, history CRUD + search)
- `npm test`: 5/5 pass (accelerators, date groups, settings normalisation); `tsc --noEmit` clean; `vite build` ok
- `tauri dev`: app compiles and launches; main window present (1080×720), no runtime errors in log
- UI flows checked in a browser against a mocked IPC layer (not the real backend): onboarding → dashboard → translate → history → settings (light + dark) → floating assistant
- **Not yet verified with a real API key** (none configured): real translation, transcription, test connection
- **Not yet verified by hand:** global shortcut, Insert into other apps, mic recording in WKWebView, tray, launch at login
- **Windows:** not built or tested (no Windows machine)

### 2026-12-11 — Long recordings
- [x] Root cause: Bangla Whisper Medium drops text past ~30 s in one pass (92 s test: middle lost, "রেন রেন" loop). Fix: audio cut at pauses into ≤28 s pieces (cloud: ≤5 min WAV), text translated in ≤1200-char pieces. Verified: 92 s test, all 20 lines captured.
- [x] Max recording length up to 1 hour (default 1 hour). Ollama num_ctx fixed at 4096.
- [~] A real 1-hour recording in the app has not been run (local: roughly 10–15 min to process on an M2).

### 2026-12-11 — Bangla speech accuracy
- [x] Root cause of broken/short transcripts: the Bangla initial prompt. FLEURS bn (12 clips) WER: Bangla Whisper Medium 25% with prompt → 4% without; Bengali.AI medium 24.5% → 4%; Large v3 Turbo 48–89% (unusable for Bangla). Beam search gave no gain. Prompt removed; model descriptions corrected.
- [x] Recording now captures raw PCM (AudioWorklet) instead of MediaRecorder → no lossy encode/decode; keeps 0.3 s after stop so the last word isn't cut. Verified in Chrome with a known clip (full length, no gaps).
- [~] Not yet verified in the macOS WebView with a real mic.

### 2026-12-11 — English quality (local)
- [x] Compared on an 8 GB M2 (15 FLEURS bn→en pairs + everyday sentences): TranslateGemma 4B chrF 53.9, Gemma 3 4B 57.7 (but drops words, sometimes outputs Arabic script), Qwen3 4B unusable (ignores think:false, ~2 min/sentence). Kept TranslateGemma 4B.
- [x] Prompt now says input may be speech-recognition output with misheard words; "তিনশালা" no longer becomes "three days".
- [ ] Local 4B quality ceiling remains (e.g. "কালকের মিটিং" → "today"). Cloud engine recommended for clean English.

### 2026-12-11 — Speak anywhere, auto-insert
- [x] "Insert automatically" setting (default on): assistant shortcut → speak → shortcut again → English is pasted into the app the user was in. Typed text still waits for Enter. Verified with mocked IPC in Chrome: transcribe → translate → insert_text called once.
- [x] Assistant webview: backgroundThrottling disabled so processing continues if the window hides; window handle memoized (listeners were re-subscribed every render).
- [~] Real paste into WhatsApp / Messenger / Claude / Codex not yet tried by hand. Needs Accessibility; an unsigned rebuild may need it granted again.

### 2026-12-16 — Speech and English rebuilt (local)
- [x] Speech: two Whisper-medium fine-tunes + Gemma 4 E2B settling their differences. 38 code-mixed clips never used for tuning, with room noise and a quiet mic: word errors 21.6% → 16.8%, character errors 6.7% → 4.8% (old app model against the app's real Rust path). 2 of 40 clips left out: their reference text belongs to other audio.
- [x] English: Gemma 4 E2B replaces TranslateGemma 4B, which wrote "several clients", "about an hour" for half an hour and ignored the tone. Tone is a second call; 0 of 126 rewrites lost a name or number.
- [x] Faults fixed: the mic could stay open after the window closed while it was starting; the first words were lost while the mic started; poor resampling; the end of fast speech was dropped at Whisper's token limit; Esc did not stop a running job.
- [x] Recorder run in the Mac's WebKit with a fake and WebKit's mock mic: starts in 1.3 s the first time, then 0.17 s; no audio lost while models load or with every core busy.
- [x] Gemma memory 4.6-8.4 GB → about 1.3 GB (`use_mmap`).
- [x] Fault in the first build of the day: no voice on a real Mac. The new plain recording path was tested with fake mics only; with a 48 kHz mic and 44.1 kHz speakers WebKit read nothing (`AudioUnitRender failed with error -10863`) and sent zeros, so the app said Listening and recorded silence. Now the mic is asked for 48 kHz, with voice processing as the way back after 2 s of zeros or a failed open, and Listening is shown only once there is sound. Same fault and fix reproduced in the Mac's WebKit with a mock mic.
- [x] Real mic in the running app (MacBook Pro mic at 48 kHz, speakers at 44.1 kHz): 13.6 s in the main window and 13.4 s in the assistant, no read errors, English 8 and 10 s after stop. Not yet tried by hand: a long recording, AirPods, the iPhone as a mic.
- [x] Long recordings are worked through while the user still speaks (local speech only). The user's 3 clips, same conditions: English after stop in 17-22 s instead of 28-48 s (31-49 s clips). No audio lost with both speech models and Gemma busy during a 70 s recording in WebKit (mock mic).
- [x] English words inside Bangla speech ("award winning website" came out as "A-bar wing type"): the second speech model writes English one letter at a time, by ear. `spell.rs` now leads it to real words with `words.txt`, and the merge prompt looks for the real word behind a wrong spelling. The same 38 clips, the app's Rust path before and after: word errors 16.9% → 14.3%, character errors 4.5% → 3.6%, English words heard 79% → 89%. Plain Bangla unchanged (15.0%). Costs 0.3-0.5 s per clip. Not better: the English of long news sentences (by reading 40 clips: 7 better, 7 worse, the rest the same). The user's own "award winning" recording could not be replayed, because the app keeps no audio.
- [ ] Known limits: on an 8 GB M2, English comes about 10 s after a 15 s message and about 20 s after one of 30-50 s; complex sentences are sometimes mistranslated (E4B is better, 3-4 times slower).

### 2026-12-17 — Shortcut: click a field, speak, done
- [x] The English stays on the clipboard after the paste (before, the old clipboard came back, so a later ⌘V pasted the wrong text).
- [x] Clicking into a text field while speaking no longer cancels the recording. Checked in Chrome with mocked IPC and a fake mic, also the copy fallback and ⌘H.
- [x] Real shortcut, real focus and real paste on macOS 14.5, with typed Bangla in a copy of the app started from a trusted terminal, into a plain text box: "The meeting is tomorrow at 3 pm." arrived, and a second ⌘V pasted it again.
- [x] The user confirmed speaking and pasting by hand. Windows: not built.
- [x] The assistant is a small bar (stop, voice line, time, type, close) instead of a 480×340 window. Size and place checked on both screens of the real Mac; states checked in Chrome, dark and light.
- [x] Settings → Shortcuts did not take a new key on the Mac: WebKit does not focus a clicked button, so no key reached it and both fields stuck on "Press keys…". Reproduced and fixed in the Mac's WebKit (WKWebView with real mouse and key events); Chrome hides this fault. A key without ⌘, ⌥ or ⌃ now gets a hint.
- [~] Permissions survive a rebuild: `npm run app` signs with a fixed local certificate (`~/.voxly-signing`). Two different builds satisfy the same signing rule. Still to see: a real rebuild after the user has allowed both once.
