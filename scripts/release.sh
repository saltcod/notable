#!/usr/bin/env bash
# Build a signed, notarized .dmg. With --publish, also create the GitHub release.
# One-time setup: a "Developer ID Application" certificate in the Keychain, and
#   xcrun notarytool store-credentials notable --apple-id <id> --team-id <team>
set -euo pipefail
cd "$(dirname "$0")/.."

export APPLE_SIGNING_IDENTITY="${APPLE_SIGNING_IDENTITY:-Developer ID Application: Terry Sutton (795RLCDL7W)}"
PROFILE="${NOTARY_PROFILE:-notable}"
VERSION=$(node -p 'require("./src-tauri/tauri.conf.json").version')
OUT=src-tauri/target/release/bundle
APP="$OUT/macos/Notable.app"
DMG="$OUT/dmg/Notable_${VERSION}_aarch64.dmg"

if [[ "${1:-}" == "--publish" ]]; then
  [[ -z "$(git status --porcelain)" ]] || { echo "Commit your changes before publishing."; exit 1; }
  git fetch -q origin
  [[ "$(git rev-parse HEAD)" == "$(git rev-parse '@{u}')" ]] || { echo "Push your commits before publishing."; exit 1; }
fi

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

notarize() {
  xcrun notarytool submit "$1" --keychain-profile "$PROFILE" --wait | tee "$WORK/notary.log"
  grep -q "status: Accepted" "$WORK/notary.log" || {
    echo "Notarization failed. See: xcrun notarytool log <id> --keychain-profile $PROFILE"
    exit 1
  }
}

pnpm tauri build --bundles app

# Notarize and staple the app first, so it opens offline once copied out of the dmg.
ditto -c -k --keepParent "$APP" "$WORK/Notable.zip"
notarize "$WORK/Notable.zip"
xcrun stapler staple "$APP"

mkdir -p "$WORK/dmg" "$(dirname "$DMG")"
ditto "$APP" "$WORK/dmg/Notable.app"
ln -s /Applications "$WORK/dmg/Applications"
# Window background and icon layout (a .DS_Store saved from Finder; volume name must stay "Notable").
mkdir "$WORK/dmg/.background"
cp scripts/dmg/background.tiff "$WORK/dmg/.background/"
cp scripts/dmg/DS_Store "$WORK/dmg/.DS_Store"
hdiutil create -fs HFS+ -volname Notable -srcfolder "$WORK/dmg" -ov -format UDZO "$DMG"
codesign --sign "$APPLE_SIGNING_IDENTITY" --timestamp "$DMG"
notarize "$DMG"
xcrun stapler staple "$DMG"

spctl --assess --type execute -v "$APP"
spctl --assess --type open --context context:primary-signature -v "$DMG"
echo "Built $DMG"

if [[ "${1:-}" == "--publish" ]]; then
  cp "$DMG" "$WORK/Notable.dmg" # fixed name, so the README download link keeps working
  gh release create "v$VERSION" "$WORK/Notable.dmg" --target "$(git rev-parse HEAD)" --title "Notable $VERSION" --generate-notes
fi
