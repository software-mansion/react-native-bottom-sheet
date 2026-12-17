package com.swmansion.reactnativebottomsheet.host

import kotlin.math.max
import kotlin.math.min

/** The inherited part of a caught spring affects position, never dismissal intent. */
internal class DismissDrag(
  private val anchor: Float,
  current: Float,
  private val density: Float,
  openHeight: Float,
) {
  var invalidated = false
  private val limit = min(OVERDRAG_LIMIT_DP * density, openHeight / 2f)
  private val offset = max(0f, current - anchor)
  // Near the asymptote, keep the opening sheet where it was caught instead of inverting it.
  private var residual = if (offset >= 0.9f * limit) offset else 0f
  private var inherited = if (residual > 0f) residual else inverseRubberBand(offset, limit)
  private var peak = 0f

  var distanceToAnchor = inherited
    private set

  val inputY: Float? get() = if (distanceToAnchor > 0f) anchor + distanceToAnchor else null
  val pull: Float get() = (distanceToAnchor - inherited) / density
  private val drop: Float get() = rubberBand(distanceToAnchor - residual, limit - residual)
  val slope: Float get() = if (distanceToAnchor > 0f) rubberBandSlope(drop, limit - residual) else 0f

  fun move(rawY: Float): Float {
    distanceToAnchor = max(0f, rawY - anchor)
    inherited = min(inherited, distanceToAnchor)
    residual = min(residual, distanceToAnchor)
    peak = if (pull > 0f) max(peak, pull) else 0f
    return if (distanceToAnchor > 0f) anchor + residual + drop else rawY
  }

  fun requestsDismiss(velocity: Float): Boolean =
    velocity > -100f * density && peak - pull < 12f &&
      (pull >= 80f || (pull >= 32f && velocity >= 600f * density))
}
