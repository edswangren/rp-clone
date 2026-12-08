#!/bin/sh
# Build the iOS shell (ios/) around the web app and install it on a connected iPhone.
# Usage: tools/ios-install.sh [device-udid]   (default: the first connected physical iPhone)
#        tools/ios-install.sh --simulator <udid>  (build for a simulator and install there)
# On first launch the app imports data/raw/app-import.json (bundled as seed.json; never committed).
# Reinstalling keeps the data already on the phone (the seed is only used when there is none).
set -eu
cd "$(dirname "$0")/.."
web=ios/Lift/Web
node tools/build-site.js "$web" >/dev/null
rm -f "$web/sw.js" "$web/manifest.webmanifest"
[ -f data/raw/app-import.json ] || node tools/make-backup.js
cp data/raw/app-import.json "$web/seed.json"

if [ "${1:-}" = "--simulator" ]; then
  sim="$2"
  xcodebuild -quiet -project ios/Lift.xcodeproj -scheme Lift -configuration Debug -sdk iphonesimulator \
    -destination "id=$sim" -derivedDataPath build/ios build
  xcrun simctl install "$sim" build/ios/Build/Products/Debug-iphonesimulator/Lift.app
  xcrun simctl launch "$sim" io.github.edswangren.lift
  exit 0
fi

device="${1:-$(xcrun devicectl list devices 2>/dev/null | awk '/available \(paired\)/ && /physical/ { for (i = 1; i <= NF; i++) if ($i ~ /^[0-9A-F]{8}-[0-9A-F]{16}$/) { print $i; exit } }')}"
[ -n "$device" ] || { echo "no connected iPhone found" >&2; exit 1; }
xcodebuild -quiet -project ios/Lift.xcodeproj -scheme Lift -configuration Release \
  -destination "id=$device" -derivedDataPath build/ios -allowProvisioningUpdates build
xcrun devicectl device install app --device "$device" build/ios/Build/Products/Release-iphoneos/Lift.app
xcrun devicectl device process launch --device "$device" io.github.edswangren.lift
