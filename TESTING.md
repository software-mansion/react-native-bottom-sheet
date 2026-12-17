# Testing

## Android JVM tests

Install JDK 21 and make it available to Gradle. Robolectric needs Java 21 to run
tests that target Android API 36.

Prepare the native example project and run all Android JVM tests with:

```sh
bun run test:android
```

This runs `test:android:prepare` followed by the Gradle unit-test task. Tests
belong in `android/src/test`. Pure Kotlin behavior can use JUnit directly; tests
that need Android framework behavior should use the AndroidX test runner and
Robolectric.

Every Robolectric test class must declare an explicit `@Config(sdk = [...])`.
This keeps its intended Android coverage visible and prevents it from
accidentally inheriting the module's target SDK.

## Android instrumentation tests

Prepare the native project, verify that the instrumentation APK compiles, and
then run it on a connected emulator or device:

```sh
bun run test:android:prepare
bun run test:android:instrumented:assemble
bun run test:android:instrumented
```

Instrumentation tests belong in `android/src/androidTest`. Prefer JVM or
Robolectric coverage when Android framework behavior can be reproduced there.

## Inline dismissal resistance

Run the Swift gesture tests and UIKit host tests on an Apple silicon Mac
with Xcode installed.

```sh
test_dir=$(mktemp -d)
swiftc ios/HostingView/RubberBand.swift ios/HostingView/DismissDrag.swift \
  tests/ios/DismissDragTests.swift -o "$test_dir/dismiss-drag"
"$test_dir/dismiss-drag"

sdk=$(xcrun --sdk macosx --show-sdk-path)
swiftc -sdk "$sdk" -target arm64-apple-ios16.0-macabi \
  -F "$sdk/System/iOSSupport/System/Library/Frameworks" \
  -I "$sdk/System/iOSSupport/usr/include" \
  ios/HostingView/*.swift tests/ios/BottomSheetHostDismissTests.swift -o "$test_dir/host-dismiss"
"$test_dir/host-dismiss"
```

The Android JVM suite covers resistance in `DismissDragTest` and host behavior
in `BottomSheetHostViewReleaseProjectionTest`.

For a manual check, use an inline sheet with detents `[0, '50%']`, index 1 and
an `onDismissAttempt` handler. Drag the handle up and down by equal distances.
With room on both sides, the sheet should stretch equally in both directions.
Pull down briefly, then pull past 80 points or dp. Only the second release
should notify the handler, and the sheet should stay open until the caller
closes it. Repeat from the top of a scroll view with collapse handoff enabled.
Catch the returning sheet and release with a short pull. The earlier gesture
should not count toward another dismissal attempt.
