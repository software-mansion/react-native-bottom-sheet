#!/bin/sh
# Runs the UIKit host's XCTest suite (see Package.swift) on an iOS simulator:
# the one IOS_TEST_DESTINATION names, or the first available iPhone.
set -eu

destination=${IOS_TEST_DESTINATION:-}
if [ -z "$destination" ]; then
  udid=$(xcrun simctl list devices available | grep 'iPhone' \
    | grep -Eo '[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}' | head -n 1)
  if [ -z "$udid" ]; then
    echo "No available iPhone simulator; set IOS_TEST_DESTINATION." >&2
    exit 1
  fi
  destination="platform=iOS Simulator,id=$udid"
fi

exec xcodebuild test -scheme ReactNativeBottomSheet-Package -destination "$destination"
