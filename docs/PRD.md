# Voxly AI — Product Requirements (condensed)

Source: the master PRD supplied by the product owner on 2026-12-10. This file is the working summary; where it is silent, the master PRD wins.

**Tagline:** Speak your language. Write anywhere.

**Goal:** Press a shortcut in any app → speak or type Bangla → get natural English in a chosen tone → insert it back into that app (or copy it).

## Users
Bangla speakers who write professionally in English: office workers, designers, developers, freelancers, students, remote workers. Later: other languages.

## Platforms
MVP: macOS and Windows 10/11 (Tauri 2). Later: Android IME and iOS keyboard extension using a shared AI backend. Mobile is not built in the MVP.

## MVP features
1. **Voice → English**: global shortcut, floating assistant, explicit start/stop recording, visible recording indicator, max length, errors and retry. Bangla and mixed Bangla-English.
2. **Text → English**: input, paste, translate (⌘/Ctrl+Enter), editable output, copy, regenerate, clear, loading and error states.
3. **Writing styles**: Professional, Casual, Formal, Friendly, Concise. Default chosen in Settings. Never invent information.
4. **Insert into the previous app**: restore focus, paste, restore the clipboard, graceful permission failures, always a Copy fallback. No bypassing secure fields.
5. **Global shortcuts**: configurable. Open assistant, open translator; Enter = insert, Esc = cancel in the assistant.
6. **Floating assistant**: on top, draggable, compact/expanded, voice + text, Copy/Insert/Edit/Regenerate/Close, light/dark.
7. **History**: original, translation, input type, tone, timestamp; search, date groups, copy, delete one, clear all, can be turned off. Local only.

## Screens
Onboarding (value, 3 steps, mic permission, accessibility explanation, shortcut, API key, Get Started) · Dashboard · Floating Assistant · History · Settings (General, Language, Voice, Shortcuts, AI, Privacy).

## Translation rules (system prompt)
Professional multilingual assistant. Convert the input into natural, grammatically correct English. Keep meaning, intent and context. No word-for-word output when it reads unnaturally. Follow the tone. Add nothing. Understand mixed Bangla-English. Return only the final text.

## Privacy
Mic only on explicit action, with a visible indicator. Tell the user that audio and text go to the AI provider. No raw audio kept. History local by default and deletable. Keys in the OS credential store. No user content in logs.

## Performance
Fast start, near-zero idle CPU, no background recording, resources released after recording, progress feedback during network calls.

## Out of scope for the MVP
Mobile keyboards, voice-to-voice, real-time translation, email/meeting assistants, cloud sync, subscriptions, analytics, teams.

## Definition of done
See the master PRD §16. Mirrored as checkboxes in `CHECKLIST.md`.
