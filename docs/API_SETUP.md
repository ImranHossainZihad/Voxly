# API setup

Voxly uses your own OpenAI API key. Usage is billed to your OpenAI account.

1. Create a key at platform.openai.com → API keys.
2. Open Voxly → **Settings → AI** (or the onboarding "Connect the AI" step), paste the key and press **Save**.
3. Voxly runs **Test connection** (`GET /v1/models`). "Connected" means the key works.

Where the key is stored: macOS Keychain or Windows Credential Manager, service `ai.voxly.app`, account `openai_api_key`. It is never written to a file, shown to the web view or logged. **Remove** deletes it.

| Setting | Default | Used for |
|---|---|---|
| Translation model | `gpt-6-luna` | `POST /v1/responses` (writing the English) |
| Speech model | `gpt-transcribe` | `POST /v1/audio/transcriptions` with `language=bn` |

If a model returns "not available for this key", type another model id your account can use (for example `gpt-6.1-terra`).

Limits enforced by Voxly: text ≤ 5,000 characters, audio ≤ 25 MB (the provider limit), recording ≤ the length set in Settings → Voice (default 60 s).

## Claude (Anthropic)

Settings → AI → Writing engine → **Claude**. Create a key in the Claude Console (platform.claude.com → Settings → API keys), paste it and press **Save**. It is stored in the Keychain / Credential Manager as `anthropic_api_key`. Default model `claude-opus-5-5`; `claude-sonnet-5-5` and `claude-haiku-5-5` are cheaper. Requests use API version `2026-10-21`, effort `low`, and server-side refusal fallbacks where the model supports them.

**No "Sign in with Claude" (Pro/Max subscription).** Anthropic's terms allow subscription OAuth only in Anthropic's own apps: "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials" (code.claude.com/docs/en/legal-and-compliance). API usage is billed separately from a subscription.

## Local models (free, private)

- **Translation:** Ollama (ollama.com/download). Voxly talks to it at `http://127.0.0.1:11434`. Models are downloaded from Settings → AI → Local models (`/api/pull`). Catalog: TranslateGemma 4B/12B/27B, Gemma 4 E2B/E4B/12B.
- **Speech-to-text:** whisper.cpp built into Voxly (Metal GPU on Apple Silicon). Models download from Hugging Face into the app data folder (`models/whisper/`) and are checked against a pinned SHA-256: Whisper Small, Whisper Large v3 Turbo, Bangla Whisper Medium (community fine-tune by SayedShaun), and Bangla + English (two fine-tunes, by OmiKhan and kayees, converted to whisper.cpp format while downloading; the hash is of the converted file).
- Recommendations compare each model's RAM needs with this computer's RAM. Models marked "Too heavy" can't be downloaded from the app.
