# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(Tauri 2 desktop app for macOS and Windows: the UI is a webview, so web rules apply, with native-app expectations for windows, shortcuts and focus.)

## Users

Bangla speakers who need to write in English, at work (clients, teammates, email, Slack) and in personal chat (WhatsApp, Messenger), in equal measure. They open it many times a day, usually mid-task inside another app.

## Product Purpose

Speak or type Bangla and get natural English in a chosen tone (Professional, Casual, Formal, Friendly, Concise), then put it straight into the app you were using. Success: the English is right and lands where you were typing, with as little time in Voxly as possible.

## Positioning

A Bangla-first voice-to-English writing assistant that lives on a global shortcut and pastes into any app. It can run fully on the computer (local Whisper + Ollama) or with a cloud engine the user chooses.

## Operating Context

- Floating assistant: global shortcut (⌥⇧Space) → speak → shortcut again → English is pasted into the previous app automatically.
- Main window: Translate (dashboard), History (local, searchable), Settings (AI engines, local models with hardware-based recommendations and downloads, voice, shortcuts, privacy), first-run Onboarding.
- Tray icon; launch at login.

## Capabilities and Constraints

- Engines: OpenAI or Claude by API key; local Ollama models for writing; local speech models built in. The default local speech engine (Bangla + English) runs two speech models and uses Gemma 4 E2B in Ollama to settle where they differ. No Claude subscription sign-in (Anthropic does not permit it in third-party apps).
- Keys live in the OS credential store, never in the UI bundle. Mic only on explicit action, with a visible recording state; "Listening" is shown only once audio is actually arriving. History is local.
- Local speech accuracy, measured on 38 unseen Bangla + English clips with room noise and a quiet mic: about 17% word errors (5% of characters); clean studio Bangla is far better. Local writing models are weaker than cloud engines, and the UI must not claim otherwise.

## Brand Commitments

- Name: Voxly AI. No logo or icon exists yet (a demo icon is requested).
- The user ruled out: plain or boring, glossy or overly colourful, looking like a copy of other AI apps, heavy or slow-feeling animation.
- Dark is the primary appearance; light remains supported.

## Evidence on Hand

No testimonials, customers, metrics or press. Do not invent any.

## Product Principles

1. Get out of the way: the fastest path from Bangla speech to pasted English wins.
2. Say what happens to the user's voice and text, plainly (local vs cloud).
3. Never fake success: errors and limits are shown honestly.
4. Bangla is the user's language: Bangla text renders well and is first-class in the UI.

## Accessibility & Inclusion

Keyboard operable throughout, visible focus, reduced-motion respected, readable contrast in both appearances.
