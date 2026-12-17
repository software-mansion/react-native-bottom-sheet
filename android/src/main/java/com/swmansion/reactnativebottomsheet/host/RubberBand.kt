package com.swmansion.reactnativebottomsheet.host

import kotlin.math.min

// UIScrollView's rubber band: the share of the drag the sheet follows at first.
private const val RUBBER_BAND_COEFFICIENT = 0.55f

// How far past its largest detent the sheet can lift, as UISheetPresentationController measured
// on iOS 26.5, whatever the room above the detent.
internal const val OVERDRAG_LIMIT_DP = 110f

/**
 * How far a drag [over] the sheet's largest detent moves it: UIScrollView's rubber band, which
 * approaches [limit]. Pass at most the room above the detent, so the sheet never lifts off the
 * bottom edge.
 */
internal fun rubberBand(over: Float, limit: Float): Float =
  if (limit > 0f) (1f - 1f / (over * RUBBER_BAND_COEFFICIENT / limit + 1f)) * limit else 0f

/** The un-banded drag distance that produces [lift] under [rubberBand]. */
internal fun inverseRubberBand(lift: Float, limit: Float): Float {
  if (lift <= 0f || limit <= 0f) return 0f
  val clamped = min(lift, limit * 0.999f)
  return (clamped * limit) / (RUBBER_BAND_COEFFICIENT * (limit - clamped))
}

/**
 * Derivative of [rubberBand] at a given [lift]: scales finger velocity to the sheet's on-screen
 * velocity while overdragged.
 */
internal fun rubberBandSlope(lift: Float, limit: Float): Float {
  if (limit <= 0f) return 0f
  val remaining = (1f - lift / limit).coerceAtLeast(0f)
  return RUBBER_BAND_COEFFICIENT * remaining * remaining
}
