// swift-tools-version: 6.0
import PackageDescription

// Builds the UIKit host on its own so its XCTest suite in `tests/ios` can run.
// The app consumes the library through `ReactNativeBottomSheet.podspec`.
let package = Package(
  name: "ReactNativeBottomSheet",
  platforms: [.iOS("15.1")],
  targets: [
    .target(name: "ReactNativeBottomSheet", path: "ios/HostingView"),
    .testTarget(
      name: "ReactNativeBottomSheetTests",
      dependencies: ["ReactNativeBottomSheet"],
      path: "tests/ios"
    ),
  ],
  swiftLanguageModes: [.v5]
)
