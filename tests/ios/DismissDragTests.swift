import Foundation

@main
struct DismissDragTests {
  static func main() {
    for anchor: CGFloat in [0, 400] {
      var drag = DismissDrag(anchor: anchor, current: anchor, openHeight: 400)
      let short = drag.move(to: anchor + 31) - anchor
      precondition(short > 0 && short < 31)
      precondition(!drag.requestsDismiss(velocity: 1000))
      _ = drag.move(to: anchor + 32)
      precondition(!drag.requestsDismiss(velocity: 599))
      precondition(drag.requestsDismiss(velocity: 600))
      let drop = drag.move(to: anchor + 80) - anchor
      precondition(drag.requestsDismiss(velocity: 0))
      precondition(abs(drop - rubberBand(80, limit: overdragLimit)) < 0.001)
      precondition(abs(drag.slope - rubberBandSlope(drop, limit: overdragLimit)) < 0.001)
      let far = drag.move(to: anchor + 580) - anchor
      precondition(far > drop && far < overdragLimit)
      precondition(!drag.requestsDismiss(velocity: -100))
      _ = drag.move(to: anchor + 568)
      precondition(!drag.requestsDismiss(velocity: 0))
    }

    var drag = DismissDrag(anchor: 400, current: 420, openHeight: 400)
    let caught = drag.inputY!
    precondition(abs(drag.move(to: caught) - 420) < 0.001)
    let reversed = drag.move(to: caught - 5)
    precondition(reversed > 415 && reversed < 420)
    _ = drag.move(to: caught + 65)
    precondition(!drag.requestsDismiss(velocity: 0))
    precondition(drag.move(to: 385) == 385)
    precondition(drag.inputY == nil)
    precondition(!drag.requestsDismiss(velocity: 1000))
  }
}
