#!/bin/sh
# Margin: a signed and notarized Margin-mac-arm64.dmg, built on this Mac, the same as the release workflow
# (.github/workflows/margin-release.yml) builds it on GitHub. Run from apps/desktop/app.
#
# Needs, once:
#   - the "Developer ID Application" certificate (team LP69KBCK5T) in the login keychain
#   - a notarytool profile in the keychain, from an App Store Connect API key (or an Apple ID and app-specific password):
#       xcrun notarytool store-credentials margin-notary --key AuthKey_XXXX.p8 --key-id XXXX --issuer <issuer id>
#
# Releases live in the Margin repo itself (RELEASES_REPO, brandonzalcman/margin unless set). Normally the release
# workflow makes them when a version tag is pushed; this script is for building on this Mac.
# MARGIN_UPDATES=on builds the update feed in (installed copies update from RELEASES_REPO's releases).
# MARGIN_PUBLISH=1 also uploads the files as RELEASES_REPO's release v<version> with gh (the tag must already be
# pushed). Without it nothing leaves this Mac except the notarization upload to Apple.
set -e
cd "$(dirname "$0")/.."
TEAM=LP69KBCK5T
PROFILE="${MARGIN_NOTARY_PROFILE:-margin-notary}"
RELEASES_REPO="${RELEASES_REPO:-brandonzalcman/margin}"
APP=dist/mac-arm64/Margin.app
DMG=dist/Margin-mac-arm64.dmg
VERSION=$(node -p "require('./package.json').version")

CERT=$(security find-identity -v -p codesigning | awk -v t="($TEAM)" '/Developer ID Application/ && index($0, t) { print $2; exit }')
[ "${#CERT}" = 40 ] || { echo "No Developer ID Application certificate for team $TEAM in the keychain" >&2; exit 1; }

set --
if [ "$MARGIN_UPDATES" = on ]; then
  set -- -c.publish.provider=github "-c.publish.owner=${RELEASES_REPO%%/*}" "-c.publish.repo=${RELEASES_REPO##*/}" -c.publish.releaseType=release
fi

rm -rf dist
node scripts/native.mjs
npx electron-vite build
# signs with that certificate; notarizing the app happens below, with the keychain profile
CSC_NAME="$CERT" CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac --arm64 --publish never "$@"

node scripts/asar-check.mjs "$APP/Contents/Resources/app.asar"
npx electron scripts/engine-smoke.cjs "$APP/Contents/Resources/app.asar"
codesign --verify --deep --strict "$APP"
for f in "$APP" "$APP"/Contents/Resources/bin/*; do
  codesign -dv "$f" 2>&1 | grep -q "TeamIdentifier=$TEAM" || { echo "$f isn't signed by team $TEAM" >&2; exit 1; }
  codesign -dv "$f" 2>&1 | grep -q runtime || { echo "$f has no hardened runtime" >&2; exit 1; }
done

# the disk image carries the app; notarizing the disk image covers both, and the ticket is stapled to each
xcrun notarytool submit "$DMG" --keychain-profile "$PROFILE" --wait
xcrun stapler staple "$DMG"
xcrun stapler staple "$APP"
[ -f dist/latest-mac.yml ] && node scripts/refresh-latest.mjs dist/latest-mac.yml
spctl -a -t open --context context:primary-signature -vv "$DMG"
echo "Signed and notarized: $(pwd)/$DMG"

if [ "$MARGIN_PUBLISH" = 1 ]; then
  FILES="$DMG dist/Margin-mac-arm64.zip"
  [ -f dist/latest-mac.yml ] && FILES="$FILES dist/latest-mac.yml $(ls dist/*.blockmap)"
  # shellcheck disable=SC2086
  gh release create "v$VERSION" $FILES --repo "$RELEASES_REPO" --verify-tag --title "Margin $VERSION" \
    --notes "Margin $VERSION for Mac (Apple silicon, macOS 14.4 or later). Signed and notarized by Apple." --latest
  echo "Published: https://github.com/$RELEASES_REPO/releases/tag/v$VERSION"
fi
