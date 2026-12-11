package com.swmansion.reactnativebottomsheet.host

/**
 * Blends the corners without allocating or re-laying out content during a gesture. Each corner is
 * grown by `spread` at the detents and interpolated between them, so a shadow's corners change
 * continuously too.
 */
internal fun resolveCornerRadii(
  position: Float,
  detents: List<DetentSpec>,
  cornerStyles: List<List<Float>?>,
  surface: FloatArray,
  result: FloatArray,
  spread: Float = 0f,
) {
  if (detents.isEmpty()) {
    for (i in result.indices) result[i] = spreadCornerRadius(surface[i], spread)
    return
  }
  val upper = detents.indexOfFirst { position < it.position }
  val lower = if (upper < 0) detents.lastIndex else (upper - 1).coerceAtLeast(0)
  val from = cornerStyleAt(lower, detents, cornerStyles)
  val to = cornerStyleAt(upper, detents, cornerStyles)
  val progress =
    if (upper > lower) {
      val span = detents[upper].position - detents[lower].position
      (position - detents[lower].position) / span
    } else {
      0f
    }
  for (i in result.indices) {
    val start = spreadCornerRadius(from?.get(i) ?: surface[i], spread)
    val end = spreadCornerRadius(to?.get(i) ?: surface[i], spread)
    result[i] = start + (end - start) * progress
  }
}

private fun cornerStyleAt(
  index: Int,
  detents: List<DetentSpec>,
  styles: List<List<Float>?>,
): List<Float>? {
  val position = detents.getOrNull(index)?.position ?: return null
  var first = index
  while (first > 0 && detents[first - 1].position == position) first--
  var member = first
  while (member < detents.size && detents[member].position == position) {
    val style = styles.getOrNull(member)
    if (style != null) return style
    member++
  }
  return null
}

/** Grows a rounded corner by a `boxShadow` spread; sharp corners stay sharp. */
internal fun spreadCornerRadius(radius: Float, spread: Float): Float =
  if (radius > 0f) (radius + spread).coerceAtLeast(0f) else 0f
