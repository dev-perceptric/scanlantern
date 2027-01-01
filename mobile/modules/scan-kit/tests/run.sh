#!/bin/bash
# Tests the page tools on a booted simulator. Needs a Mac: run.sh <simulator id>
set -euo pipefail
cd "$(dirname "$0")"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
swift=(xcrun -sdk iphonesimulator swiftc -target arm64-apple-ios17.0-simulator)
"${swift[@]}" -parse-as-library -emit-library -static -emit-module -module-name ExpoModulesCore ExpoStub.swift -o "$out/libExpoModulesCore.a" -emit-module-path "$out/ExpoModulesCore.swiftmodule"
"${swift[@]}" -I "$out" -L "$out" -lExpoModulesCore ../ios/Records.swift ../ios/Pictures.swift ../ios/Reader.swift ../ios/PdfWriter.swift ../ios/CloudFolder.swift ../ios/PdfReader.swift ../ios/Backup.swift ../ios/Codes.swift ../ios/Reminders.swift main.swift -o "$out/tests"
xcrun simctl spawn "$1" "$out/tests"
