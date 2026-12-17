import UIKit

private final class Pan: UIPanGestureRecognizer {
  var phase: UIGestureRecognizer.State = .began
  var dy: CGFloat = 0
  var speed: CGFloat = 0

  override var state: UIGestureRecognizer.State {
    get { phase }
    set { phase = newValue }
  }

  override func translation(in view: UIView?) -> CGPoint { CGPoint(x: 0, y: dy) }
  override func velocity(in view: UIView?) -> CGPoint { CGPoint(x: 0, y: speed) }
}

private final class Listener: NSObject, BottomSheetHostingViewDelegate {
  var attempts = 0
  func bottomSheetHostingViewDidRequestClose(_ view: BottomSheetHostingView) { attempts += 1 }
  func bottomSheetHostingView(_ view: BottomSheetHostingView, didChangeIndex index: Int) {}
  func bottomSheetHostingView(_ view: BottomSheetHostingView, didSettle index: Int) {}
  func bottomSheetHostingView(
    _ view: BottomSheetHostingView, didChangePosition position: CGFloat, index: CGFloat
  ) {}
  func bottomSheetHostingView(_ view: BottomSheetHostingView, didReportError message: String) {}
  func bottomSheetHostingViewDidLayout(_ view: BottomSheetHostingView) {}
  func bottomSheetHostingViewDidUpdateScrim(_ view: BottomSheetHostingView) {}
}

@MainActor
private final class Drag {
  let host = BottomSheetHostingView(frame: CGRect(x: 0, y: 0, width: 400, height: 800))
  let listener = Listener()
  private let pan = Pan()

  init(
    _ heights: [CGFloat], index: Int = 1, list: Bool = false,
    openingAt: CGFloat? = nil, firstProgrammatic: Bool = false
  ) {
    host.sheetContainer.frame = host.bounds
    host.detentSpecs = heights.enumerated().map { i, height in
      DetentSpec(position: height, programmatic: firstProgrammatic && i == 0, insets: .init())
    }
    host.targetIndex = index
    host.hasLaidOut = true
    host.hasCloseRequestHandler = true
    host.eventDelegate = listener
    host.setSheetTranslation(800 - heights[index])
    if list {
      let view = UIScrollView(frame: host.bounds)
      view.contentSize = CGSize(width: 400, height: 1800)
      host.sheetContainer.addSubview(view)
      host.scrollCollapseCoordination = 2
      host.scrollExpandCoordination = 2
      host.initialScrollViewStates = [
        ActiveScrollViewState(scrollView: view, inverted: false, wasAtStartWhenTouched: true)
      ]
    }
    if let openingAt {
      host.activeSpring = CriticalSpring(
        from: 800 - openingAt, target: 800 - heights[index], v0: 0, omega: 1,
        startTime: CACurrentMediaTime() + 10, duration: 8
      )
    }
    if list { pan.speed = openingAt == nil ? -100 : 200 }
    host.handlePan(pan)
  }

  func move(_ delta: CGFloat) {
    pan.phase = .changed
    pan.dy = delta
    pan.speed = delta
    host.handlePan(pan)
  }

  func release(_ velocity: CGFloat = 0, cancelled: Bool = false) {
    pan.phase = cancelled ? .cancelled : .ended
    pan.speed = velocity
    host.handlePan(pan)
  }

  // Detached hosts queue a snap unless they are already animating.
  func startSpring(to index: Int, velocity: CGFloat = 0) {
    let y = host.currentTranslationY
    host.activeSpring = CriticalSpring(
      from: y, target: y, v0: 0, omega: 1, startTime: CACurrentMediaTime() + 10, duration: 8
    )
    host.snapToIndex(index, velocity: velocity, emitIndexChange: false)
  }
}

@main
struct BottomSheetHostDismissTests {
  @MainActor static func main() {
    func check(
      _ positions: [CGFloat], firstProgrammatic: Bool = false, initialHeight: CGFloat? = nil,
      pull: CGFloat, speed: CGFloat = 0, cancelled: Bool = false, attempts: Int
    ) {
      let start = positions.count - 1
      let drag = Drag(
        positions, index: start, openingAt: initialHeight, firstProgrammatic: firstProgrammatic
      )
      let height = initialHeight ?? positions[start]
      drag.move(pull)
      let visible = drag.host.currentSheetHeight
      precondition(visible > 0 && visible <= height && visible >= height - pull)
      drag.release(speed, cancelled: cancelled)
      precondition(drag.host.pendingSnapRequest?.index == start)
      precondition(drag.host.pendingSnapRequest?.emitIndexChange == false)
      precondition(drag.listener.attempts == attempts)
    }

    let symmetric = Drag([0, 400])
    symmetric.move(-160)
    let lift = symmetric.host.currentSheetHeight - 400
    symmetric.move(320)
    let drop = 400 - symmetric.host.currentSheetHeight
    precondition(lift > 0 && abs(lift - drop) < 0.01, "Asymmetric resistance: \(lift), \(drop)")
    symmetric.move(-160)
    precondition(abs(symmetric.host.currentSheetHeight - 400) < 0.01)

    symmetric.move(80)
    let offset = 400 - symmetric.host.currentSheetHeight
    symmetric.release(700)
    guard let request = symmetric.host.pendingSnapRequest else { fatalError("Missing return spring") }
    precondition(abs(request.velocity - 700 * rubberBandSlope(offset, limit: overdragLimit)) < 0.01)

    check([0, 0, 400], firstProgrammatic: true, pull: 260, attempts: 1)
    check([0, 0, 400, 800], pull: 400, speed: 900, attempts: 0)
    check([0, 400], initialHeight: 150, pull: 1, attempts: 0)
    check([0, 400], initialHeight: 380, pull: 60, attempts: 0)
    check([0, 20], pull: 90, attempts: 1)
    check([0, 400], pull: 120, cancelled: true, attempts: 0)

    let handoff = Drag([0, 400, 800], list: true)
    handoff.move(-400)
    precondition(handoff.host.panCoordinationMode == .scrollView)
    handoff.startSpring(to: 0)
    handoff.move(20)
    handoff.move(20)
    handoff.release()
    precondition(handoff.host.activeSpring != nil && handoff.host.activeSpringTargetIndex == 0)
    precondition(handoff.host.activeSpringEmitsSettle && handoff.listener.attempts == 0)

    let superseded = Drag([0, 400, 800])
    superseded.move(100)
    superseded.startSpring(to: 2)
    superseded.host.snapToIndex(1, velocity: 0, emitIndexChange: false)
    superseded.move(10)
    superseded.release()
    precondition(superseded.listener.attempts == 0)

    let resized = Drag([0, 240])
    resized.move(40)
    resized.host.bounds.size.height = 500
    resized.move(60)
    resized.release()
    precondition(resized.host.currentSheetHeight == 240 && resized.host.sheetContainer.alpha > 0)
    precondition(resized.listener.attempts == 0)

    for cancelled in [false, true] {
      let caught = Drag([0, 400], list: true, openingAt: 150)
      caught.move(100)
      caught.release(cancelled: cancelled)
      precondition(caught.listener.attempts == (cancelled ? 0 : 1))
    }

    let reversed = Drag([0, 400], list: true, openingAt: 150)
    reversed.move(120)
    reversed.move(-20)
    reversed.release()
    precondition(reversed.listener.attempts == 0)

    let upper = Drag([0, 400])
    upper.move(-160)
    upper.move(20)
    upper.release(900)
    let lower = Drag([0, 400])
    lower.move(160)
    lower.move(-20)
    lower.release(-900)
    guard let up = upper.host.pendingSnapRequest, let down = lower.host.pendingSnapRequest else {
      fatalError("Missing mirrored snaps")
    }
    precondition(up.velocity > 0 && abs(up.velocity + down.velocity) < 0.01)
    precondition(upper.listener.attempts == 0 && lower.listener.attempts == 0)

    for (height, duration, speed) in [(20.0, 1.0, 4000.0), (12.0, 0.45, 6200.0)] {
      let fast = Drag([0, height, 800], index: 2)
      fast.host.settleDuration = duration
      fast.move(800 - height + 1)
      fast.release(speed)
      guard let request = fast.host.pendingSnapRequest else { fatalError("Missing return") }
      fast.startSpring(to: request.index, velocity: request.velocity)
      guard let spring = fast.host.activeSpring else { fatalError("Missing spring") }
      let frames = spring.keyframeValues(count: 240)
      precondition(frames.allSatisfy { 800 - $0 > 0.5 })
      precondition(abs(frames.last!) < 0.01 && fast.listener.attempts == 0)
    }
  }
}
