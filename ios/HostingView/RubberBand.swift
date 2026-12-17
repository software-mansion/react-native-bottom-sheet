import Foundation

/// UIScrollView's rubber band: the share of the drag the sheet follows at first.
private let rubberBandCoefficient: CGFloat = 0.55

/// How far past its largest detent the sheet can lift, as
/// UISheetPresentationController measured on iOS 26.5, whatever the room above
/// the detent.
let overdragLimit: CGFloat = 110

/// How far a drag `over` the sheet's largest detent moves it: UIScrollView's
/// rubber band, which approaches `limit`. Pass at most the room above the
/// detent, so the sheet never lifts off the bottom edge.
func rubberBand(_ over: CGFloat, limit: CGFloat) -> CGFloat {
  limit > 0 ? (1 - 1 / (over * rubberBandCoefficient / limit + 1)) * limit : 0
}

/// The un-banded drag distance that produces `lift` under `rubberBand`.
func inverseRubberBand(_ lift: CGFloat, limit: CGFloat) -> CGFloat {
  guard lift > 0, limit > 0 else { return 0 }
  let clamped = min(lift, limit * 0.999)
  return (clamped * limit) / (rubberBandCoefficient * (limit - clamped))
}

/// Derivative of `rubberBand` at a given `lift`: scales finger velocity to the
/// sheet's on-screen velocity while overdragged.
func rubberBandSlope(_ lift: CGFloat, limit: CGFloat) -> CGFloat {
  guard limit > 0 else { return 0 }
  let remaining = max(0, 1 - lift / limit)
  return rubberBandCoefficient * remaining * remaining
}
