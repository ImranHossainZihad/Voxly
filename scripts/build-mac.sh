#!/bin/sh
# Builds Voxly AI.app and signs it with this Mac's own fixed certificate, so macOS keeps the microphone and
# Accessibility permissions after a rebuild. Setup: docs/DEVELOPMENT.md.
set -e
cd "$(dirname "$0")/.."
id="$HOME/.voxly-signing"
app="src-tauri/target/release/bundle/macos/Voxly AI.app"
[ -f "$id/key.pem" ] || { echo "No signing certificate in $id. See docs/DEVELOPMENT.md." >&2; exit 1; }
if pgrep -f "$app/Contents/MacOS/voxly" >/dev/null; then echo "Quit Voxly AI first." >&2; exit 1; fi
npx tauri build --bundles app
"$id/rcodesign" sign --pem-file "$id/key.pem" --pem-file "$id/cert.pem" --binary-identifier ai.voxly.app \
  --code-requirements-path "$id/rule.bin" --timestamp-url none "$app"
codesign --verify --strict "$app"
codesign -d -r- "$app" 2>&1 | grep -q "certificate leaf" || { echo "The app is not signed with the fixed certificate." >&2; exit 1; }
echo "Ready: $app"
