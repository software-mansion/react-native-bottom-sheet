import UIKit

@main
struct BottomSheetCardKeyframesTests {
  @MainActor static func main() {
    let host = BottomSheetHostingView(frame: CGRect(x: 0, y: 0, width: 400, height: 800))
    host.sheetContainer.frame = host.bounds
    host.detentSpecs = [400, 800].map {
      DetentSpec(position: $0, programmatic: false, insets: DetentInsets())
    }
    host.setSurfaceCornerRadii([24, 16, 0, 0])

    let settle = CAKeyframeAnimation(keyPath: "transform.translation.y")
    settle.values = [400, 200, 0]
    settle.keyTimes = [0, 0.5, 1]
    settle.duration = 1
    settle.beginTime = CACurrentMediaTime()
    host.addCardAnimations(matching: settle)

    let before = boundsAnimation(on: host)
    let oldWidths = widths(of: before)
    precondition(!oldWidths.isEmpty && oldWidths.allSatisfy { $0 == 400 })

    // Resize horizontally while the same settle is still driving the card.
    host.bounds.size.width = 560
    host.sheetContainer.bounds.size.width = host.bounds.width
    host.contentRegionLayoutDidApply()
    let after = boundsAnimation(on: host)
    let newWidths = widths(of: after)
    let actual = Array(Set(newWidths)).sorted()
    print("Card bounds keyframe widths after host resize: \(actual); expected [560.0]")
    precondition(newWidths.count == oldWidths.count && newWidths.allSatisfy { $0 == 560 })
    precondition(after.keyTimes == before.keyTimes)
    precondition(after.beginTime == before.beginTime && after.duration == before.duration)
  }

  @MainActor
  private static func boundsAnimation(on host: BottomSheetHostingView) -> CAKeyframeAnimation {
    guard let animation = host.clipContainer.layer.animation(
      forKey: BottomSheetHostingView.cardBoundsAnimationKey
    ) as? CAKeyframeAnimation else {
      fatalError("Missing card bounds keyframes during settle")
    }
    return animation
  }

  private static func widths(of animation: CAKeyframeAnimation) -> [CGFloat] {
    (animation.values as? [NSValue] ?? []).map { $0.cgRectValue.width }
  }
}
