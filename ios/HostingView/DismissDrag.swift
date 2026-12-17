import Foundation

/// The inherited part of a caught spring affects position, never dismissal intent.
struct DismissDrag {
  var invalidated = false
  private let anchor: CGFloat
  private let limit: CGFloat
  private var inherited: CGFloat
  private var residual: CGFloat
  private var distance: CGFloat
  private var peak: CGFloat = 0

  var inputY: CGFloat? { distance > 0 ? anchor + distance : nil }
  var pull: CGFloat { distance - inherited }
  var slope: CGFloat {
    distance > 0 ? rubberBandSlope(drop, limit: limit - residual) : 0
  }
  private var drop: CGFloat { rubberBand(distance - residual, limit: limit - residual) }

  init(anchor: CGFloat, current: CGFloat, openHeight: CGFloat) {
    self.anchor = anchor
    limit = min(overdragLimit, openHeight / 2)
    let offset = max(0, current - anchor)
    // Near the asymptote, keep the opening sheet where it was caught instead of inverting it.
    residual = offset >= 0.9 * limit ? offset : 0
    inherited = residual > 0 ? residual : inverseRubberBand(offset, limit: limit)
    distance = inherited
  }

  mutating func move(to rawY: CGFloat) -> CGFloat {
    distance = max(0, rawY - anchor)
    inherited = min(inherited, distance)
    residual = min(residual, distance)
    peak = pull > 0 ? max(peak, pull) : 0
    return distance > 0 ? anchor + residual + drop : rawY
  }

  func requestsDismiss(velocity: CGFloat) -> Bool {
    velocity > -100 && peak - pull < 12 && (pull >= 80 || (pull >= 32 && velocity >= 600))
  }
}
