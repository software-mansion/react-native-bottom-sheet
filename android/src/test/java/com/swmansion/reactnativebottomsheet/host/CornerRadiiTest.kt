package com.swmansion.reactnativebottomsheet.host

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test

class CornerRadiiTest {
  private val surface = floatArrayOf(32f, 24f, 16f, 8f)

  @Test
  fun `each corner interpolates across the full interval`() {
    val detents = listOf(400f, 800f).map { DetentSpec(it, false, DetentInsets()) }
    val styles = listOf(null, listOf(32f, 24f, 0f, 0f))
    val result = FloatArray(4)
    resolveCornerRadii(600f, detents, styles, surface, result)
    assertArrayEquals(floatArrayOf(32f, 24f, 8f, 4f), result, 0f)
  }

  @Test
  fun `coincident detents keep the first explicit corner shape on both sides`() {
    val detents = listOf(400f, 800f, 800f).map { DetentSpec(it, false, DetentInsets()) }
    val inherited: List<Float>? = null
    val square = List(4) { 0f }
    for (styles in
      listOf(
        listOf(inherited, square, inherited),
        listOf(inherited, inherited, square),
        listOf(inherited, square, List(4) { 12f }),
      )) {
      val result = FloatArray(4)
      resolveCornerRadii(600f, detents, styles, surface, result)
      assertArrayEquals(floatArrayOf(16f, 12f, 8f, 4f), result, 0f)
      resolveCornerRadii(800f, detents, styles, surface, result)
      assertArrayEquals(FloatArray(4), result, 0f)
      resolveCornerRadii(825f, detents, styles, surface, result)
      assertArrayEquals(FloatArray(4), result, 0f)
    }
  }

  @Test
  fun `outset shadows taper while the corners approach zero`() {
    assertEquals(0f, spreadCornerRadius(0f, 20f, tapered = true), 0f)
    assertEquals(0.039985f, spreadCornerRadius(0.01f, 20f, tapered = true), 0.0001f)
    assertEquals(27.5f, spreadCornerRadius(10f, 20f, tapered = true), 0f)
    assertEquals(30f, spreadCornerRadius(10f, 20f, tapered = false), 0f)
    assertEquals(0f, spreadCornerRadius(10f, -20f, tapered = true), 0f)
  }
}
