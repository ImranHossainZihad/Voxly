# Development Guide

## Prerequisites
- Node.js 20+ and npm
- Rust stable ≥ 1.94 (`rustup update`)
- macOS: Xcode Command Line Tools
- Windows: Microsoft C++ Build Tools and WebView2 (preinstalled on Windows 11)

## Run
```bash
npm install
npm run tauri dev        # desktop app with hot reload
npm test                 # frontend unit tests (vitest)
cd src-tauri && cargo test   # Rust unit tests
npm run typecheck        # tsc --noEmit
```

## API key
Open **Settings → AI**, paste the OpenAI key and press **Test connection**. The key goes to the macOS Keychain or Windows Credential Manager under the service `ai.voxly.app`. It is never stored in files or the repo. See `API_SETUP.md`.

## Permissions during development
- **Microphone (macOS):** the first recording triggers the system prompt, using the text in `src-tauri/Info.plist`.
- **Accessibility (macOS):** needed for Insert. Add the dev binary (or your terminal, when run through `tauri dev`) in System Settings → Privacy & Security → Accessibility. Unsigned dev builds can lose this permission after a rebuild; remove the entry and add it again.

## Build the Mac app and keep its permissions
`npm run app` builds `Voxly AI.app` and signs it with a certificate made on this Mac. macOS ties the microphone and Accessibility permissions to that certificate, so they survive a rebuild. `npx tauri build` alone signs ad hoc, and the permissions are lost.

The certificate, its private key and the signing tool are in `~/.voxly-signing`, outside the project. Keep `key.pem` private: an app signed with it counts as Voxly. If the folder is lost, make a new one and allow both permissions once more:
```bash
mkdir -m 700 ~/.voxly-signing && cd ~/.voxly-signing
cargo install apple-codesign --locked --root . && mv bin/rcodesign . 
printf '[req]\ndistinguished_name=d\nx509_extensions=e\nprompt=no\n[d]\nCN=Voxly Local Signing\n[e]\nbasicConstraints=critical,CA:false\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\n' > cert.cnf
/usr/bin/openssl req -x509 -newkey rsa:2048 -nodes -days 7300 -config cert.cnf -keyout key.pem -out cert.pem
hash=$(/usr/bin/openssl x509 -in cert.pem -noout -fingerprint -sha1 | sed 's/.*=//;s/://g')
echo "identifier \"ai.voxly.app\" and certificate leaf = H\"$hash\"" > rule.txt && csreq -r rule.txt -b rule.bin
chmod 600 *.pem
```
This is for your own Mac only.

## Release a DMG for others
Raise `version` in `src-tauri/tauri.conf.json`, commit, then `git tag v0.2.0 && git push origin main v0.2.0` with the same number. GitHub builds the app and publishes it (`.github/workflows/release.yml`). The link always gives the newest version: https://github.com/ImranHossainZihad/Voxly/releases/latest/download/Voxly-AI.dmg

These builds are signed ad hoc: people must press "Open Anyway" once, and give the permissions again after an update. An Apple Developer ID with notarization would end both.

## Conventions
- Business logic lives in Rust (`src-tauri/src`) or in `src/services`/`src/hooks`, never in screens.
- No user text in logs.
- Tokens only (`src/styles/tokens.css`), no raw hex values in components.
- Update `docs/CHECKLIST.md` when a task is done; mark `[~]` if it is not verified on the real OS.
