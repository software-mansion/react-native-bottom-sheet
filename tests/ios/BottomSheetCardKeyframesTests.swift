@testable import ReactNativeBottomSheet
import XCTest

/// The card's settle keyframes are built for one host width, placement and
/// maximum width. These change the geometry through the host's real layout and
/// detents updates while a settle is running.
@MainActor
final class BottomSheetCardKeyframesTests: XCTestCase {
  private var window: UIWindow?

  override func tearDown() {
    window?.subviews.forEach { $0.removeFromSuperview() }
    window = nil
    super.tearDown()
  }

  func testHostResizeRebuildsTheKeyframesOnTheSameClock() {
    let host = makeSettlingHost(size: CGSize(width: 400, height: 800), cornerRadii: [24, 24, 0, 0])
    let before = cardAnimation(Self.boundsKey, on: host)
    XCTAssertEqual(Set(widths(of: before)), [400])

    host.frame.size.width = 560
    host.layoutIfNeeded()

    let after = cardAnimation(Self.boundsKey, on: host)
    XCTAssertEqual(Set(widths(of: after)), [560])
    XCTAssertEqual(after.values?.count, before.values?.count)
    XCTAssertEqual(after.keyTimes, before.keyTimes)
    XCTAssertEqual(after.beginTime, before.beginTime)
    XCTAssertEqual(after.duration, before.duration)
  }

  func testRotationRebuildsTheKeyframesForTheRestartedSettle() {
    let host = makeSettlingHost(size: CGSize(width: 400, height: 800), cornerRadii: [24, 24, 0, 0])

    // A new height re-anchors the settle, which restarts before the layout
    // gives the sheet its new width.
    host.frame.size = CGSize(width: 800, height: 400)
    host.layoutIfNeeded()

    let bounds = cardAnimation(Self.boundsKey, on: host)
    XCTAssertEqual(Set(widths(of: bounds)), [800])
    assertFollowsSettle(bounds, on: host)
  }

  func testPlacementBiasAndMaxWidthMoveThePositionKeyframes() {
    let host = makeSettlingHost(
      size: CGSize(width: 560, height: 800),
      maxWidth: 300,
      placementBias: 0
    )
    XCTAssertEqual(Set(originXs(of: cardAnimation(Self.positionKey, on: host))), [0])

    host.setDetents(detents(maxWidth: 300, placementBias: 1))
    let rightAligned = cardAnimation(Self.positionKey, on: host)
    XCTAssertEqual(Set(originXs(of: rightAligned)), [260])
    assertFollowsSettle(rightAligned, on: host)

    host.setDetents(detents(maxWidth: 200, placementBias: 1))
    XCTAssertEqual(Set(originXs(of: cardAnimation(Self.positionKey, on: host))), [360])
    XCTAssertEqual(Set(widths(of: cardAnimation(Self.boundsKey, on: host))), [200])
  }

  func testShapedCardThatBecomesPlainDropsItsKeyframes() {
    let host = makeSettlingHost(size: CGSize(width: 400, height: 800), maxWidth: 300)
    XCTAssertEqual(Set(widths(of: cardAnimation(Self.boundsKey, on: host))), [300])

    host.setDetents(detents())

    XCTAssertNil(host.clipContainer.layer.animation(forKey: Self.boundsKey))
    XCTAssertNil(host.clipContainer.layer.animation(forKey: Self.positionKey))
  }

  func testPlainCardThatBecomesShapedGetsKeyframes() {
    let host = makeSettlingHost(size: CGSize(width: 400, height: 800))
    XCTAssertNil(host.clipContainer.layer.animation(forKey: Self.boundsKey))

    host.setDetents(detents(maxWidth: 300))

    let bounds = cardAnimation(Self.boundsKey, on: host)
    XCTAssertEqual(Set(widths(of: bounds)), [300])
    assertFollowsSettle(bounds, on: host)
  }

  func testUnchangedGeometryKeepsTheRunningKeyframes() {
    let host = makeSettlingHost(
      size: CGSize(width: 400, height: 800),
      cornerRadii: [24, 24, 0, 0],
      maxWidth: 300
    )
    let before = cardAnimation(Self.boundsKey, on: host)

    host.setNeedsLayout()
    host.layoutIfNeeded()
    host.setDetents(detents(maxWidth: 300))

    XCTAssertTrue(cardAnimation(Self.boundsKey, on: host) === before)
  }

  // MARK: - Helpers

  private static let boundsKey = BottomSheetHostingView.cardBoundsAnimationKey
  private static let positionKey = BottomSheetHostingView.cardPositionAnimationKey

  /// A laid-out host settling from its first detent to its second.
  private func makeSettlingHost(
    size: CGSize,
    cornerRadii: [NSNumber] = [],
    maxWidth: CGFloat = 0,
    placementBias: CGFloat = 0.5
  ) -> BottomSheetHostingView {
    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 1000, height: 1000))
    self.window = window
    let host = BottomSheetHostingView(frame: CGRect(origin: .zero, size: size))
    host.animateIn = false
    host.setSurfaceCornerRadii(cornerRadii)
    host.setDetents(detents(maxWidth: maxWidth, placementBias: placementBias))
    window.addSubview(host)
    host.layoutIfNeeded()
    host.setDetentIndex(1)
    XCTAssertNotNil(settle(on: host), "The host should be settling to its second detent")
    return host
  }

  private func detents(maxWidth: CGFloat = 0, placementBias: CGFloat = 0.5) -> [NSDictionary] {
    [200, 350].map {
      ["value": $0, "maxWidth": maxWidth, "placementBias": placementBias] as NSDictionary
    }
  }

  private func settle(on host: BottomSheetHostingView) -> CAKeyframeAnimation? {
    host.sheetContainer.layer.animation(forKey: BottomSheetHostingView.springAnimationKey)
      as? CAKeyframeAnimation
  }

  private func cardAnimation(_ key: String, on host: BottomSheetHostingView) -> CAKeyframeAnimation {
    guard let animation = host.clipContainer.layer.animation(forKey: key) as? CAKeyframeAnimation
    else {
      XCTFail("Missing the card's \(key) keyframes during the settle")
      return CAKeyframeAnimation()
    }
    return animation
  }

  private func assertFollowsSettle(
    _ animation: CAKeyframeAnimation,
    on host: BottomSheetHostingView,
    file: StaticString = #filePath,
    line: UInt = #line
  ) {
    guard let running = settle(on: host) else {
      return XCTFail("The host should still be settling", file: file, line: line)
    }
    XCTAssertEqual(animation.values?.count, running.values?.count, file: file, line: line)
    XCTAssertEqual(animation.keyTimes, running.keyTimes, file: file, line: line)
    XCTAssertEqual(animation.beginTime, running.beginTime, file: file, line: line)
    XCTAssertEqual(animation.duration, running.duration, file: file, line: line)
  }

  private func widths(of animation: CAKeyframeAnimation) -> [CGFloat] {
    (animation.values as? [NSValue] ?? []).map(\.cgRectValue.width)
  }

  private func originXs(of animation: CAKeyframeAnimation) -> [CGFloat] {
    (animation.values as? [NSValue] ?? []).map(\.cgPointValue.x)
  }
}
