#!/bin/sh
# Margin: builds Margin.app for this Mac, installs it in /Applications (replacing the copy there) and opens it, as its
# own app. Run from apps/desktop/app.
# An app started from a terminal or from Claude gets that app's permissions (its mic prompt names the terminal, and
# Calls can't be checked); opened like this, Margin asks for and holds its own.
# Ad-hoc signed without the hardened runtime: fine on this Mac, not for anyone else (releases are signed and notarized).
# macOS ties permissions to the signature, so after a rebuild it may ask again. Set MARGIN_SIGN_ID to a signing
# identity (e.g. MARGIN_SIGN_ID="Developer ID Application: …" or its hash) to keep them across rebuilds.
set -e
pkill -f "Margin.app/Contents/MacOS/Margin" 2>/dev/null || true
npx electron-vite build
# with a real identity the hardened runtime stays on, as in a release; ad-hoc can't use it (library validation)
if [ -n "$MARGIN_SIGN_ID" ]; then RUNTIME=true; else RUNTIME=false; fi
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac dir --arm64 -c.mac.identity="${MARGIN_SIGN_ID:--}" -c.mac.hardenedRuntime=$RUNTIME
# the installed copy: the Dock, Spotlight and "open at login" all find it, and with the same signature macOS keeps its
# permissions (microphone, Accessibility) across updates
sleep 1
rm -rf /Applications/Margin.app
ditto dist/mac-arm64/Margin.app /Applications/Margin.app
open /Applications/Margin.app
