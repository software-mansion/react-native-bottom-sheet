package com.swmansion.reactnativebottomsheet.host

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DismissDragTest {
  @Test
  fun `distance and velocity use finger travel in dp at any density`() {
    for (density in listOf(1f, 2f, 3f, 3.5f)) {
      val anchor = 400f * density
      val drag = DismissDrag(anchor, anchor, density, openHeight = 400f * density)
      val short = drag.move(anchor + 31f * density) - anchor
      assertTrue(short > 0 && short < 31f * density)
      assertFalse(drag.requestsDismiss(1000f * density))
      drag.move(anchor + 32f * density)
      assertFalse(drag.requestsDismiss(599f * density))
      assertTrue(drag.requestsDismiss(600f * density))
      val drop = (drag.move(anchor + 80f * density) - anchor) / density
      assertEquals(rubberBand(80f, OVERDRAG_LIMIT_DP), drop, 0.001f)
      assertEquals(rubberBandSlope(drop, OVERDRAG_LIMIT_DP), drag.slope, 0.001f)
      assertTrue(drag.requestsDismiss(0f))
      val far = (drag.move(anchor + 580f * density) - anchor) / density
      assertTrue(far > drop && far < OVERDRAG_LIMIT_DP)
      assertFalse(drag.requestsDismiss(-100f * density))
      drag.move(anchor + 568f * density)
      assertFalse(drag.requestsDismiss(0f))
    }
  }

  @Test
  fun `taking over an opening spring keeps its position and starts a fresh pull`() {
    val drag = DismissDrag(anchor = 400f, current = 650f, density = 1f, openHeight = 400f)
    assertTrue(drag.move(651f) in 650f..651f)
    assertFalse(drag.requestsDismiss(0f))
    assertEquals(640f, drag.move(640f), 0f)
  }

  @Test
  fun `small detents stay visible even when the pull qualifies for dismissal`() {
    val drag = DismissDrag(anchor = 780f, current = 780f, density = 1f, openHeight = 20f)
    assertTrue(drag.move(870f) in 780f..790f)
    assertTrue(drag.requestsDismiss(0f))
  }

  @Test
  fun `catching the spring accounts for nested scroll without inheriting dismissal distance`() {
    val drag = DismissDrag(anchor = 400f, current = 420f, density = 1f, openHeight = 400f)
    val caught = requireNotNull(drag.inputY)
    assertEquals(420f, drag.move(caught), 0.001f)
    val reversed = drag.move(caught - 5f)
    assertTrue(reversed > 415f && reversed < 420f)
    drag.move(caught + 65f)
    assertEquals(caught + 65f, requireNotNull(drag.inputY), 0.001f)
    assertFalse(drag.requestsDismiss(0f))
    assertEquals(385f, drag.move(385f), 0f)
    assertEquals(null, drag.inputY)
    assertFalse(drag.requestsDismiss(1000f))
  }
}
