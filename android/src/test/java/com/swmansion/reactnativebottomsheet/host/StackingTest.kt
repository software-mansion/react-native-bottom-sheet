package com.swmansion.reactnativebottomsheet.host

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

private const val PEEK = 10f
private const val WIDTH_INSET = 32f
private const val CARD_WIDTH = 400f

// The default level, as `stackLevelsOrDefault` gives it without levels. Its color is a stand-in,
// as `android.graphics.Color` is a stub on the JVM.
private val DEFAULT = listOf(StackLevel(PEEK, WIDTH_INSET, dimColor = 1))

// Three levels like the "FAN3" worked example: edges 10, 18 and 24 above the sheet in front.
private val FAN3 =
  listOf(
    StackLevel(10f, 32f, dimColor = 1),
    StackLevel(8f, 56f, dimColor = 2),
    StackLevel(6f, 76f, dimColor = 3),
  )

class StackingTest {
  // The covering sheet's detents: closed, medium and large.
  private val detents = listOf(0f, 400f, 800f)

  /** Linear interpolation of a per-detent value at [position], as the sheet state does it. */
  private fun interpolateAt(
    position: Float,
    detents: List<Float> = this.detents,
  ): (List<Float>) -> Float = { values ->
    val upper = detents.indexOfFirst { position <= it }
    when {
      upper < 0 -> values.last()
      upper == 0 -> values.first()
      else -> {
        val t = (position - detents[upper - 1]) / (detents[upper] - detents[upper - 1])
        values[upper - 1] + (values[upper] - values[upper - 1]) * t
      }
    }
  }

  private fun push(
    driverPosition: Float,
    coveredPosition: Float,
    depth: Int = 0,
    beneath: Int = 1,
    levels: List<StackLevel> = DEFAULT,
    detents: List<Float> = this.detents,
    open: Float = 1f,
  ) =
    stackPush(
      detents,
      interpolateAt(driverPosition, detents),
      coveredPosition,
      depth.toFloat(),
      beneath,
      levels,
      open,
    )

  private fun scaleOf(push: StackPush, cardWidth: Float = CARD_WIDTH) =
    stackScale(foldStackPushes(listOf(push))!!.inset, cardWidth)

  // MARK: One level, as before levels

  @Test
  fun `a sheet as tall as the one above is pushed back in full`() {
    val push = push(driverPosition = 800f, coveredPosition = 800f)
    assertEquals(1f - WIDTH_INSET / CARD_WIDTH, scaleOf(push), 1e-4f)
    assertEquals(PEEK, push.shift, 1e-4f)
  }

  @Test
  fun `a detent that leaves the top edge uncovered leaves the sheet in place`() {
    val push = push(driverPosition = 400f, coveredPosition = 800f)
    assertEquals(1f, scaleOf(push), 1e-4f)
    assertEquals(0f, push.shift, 1e-4f)
  }

  @Test
  fun `only the tallest detent pushes, so a medium sheet leaves a medium one alone`() {
    val push = push(driverPosition = 400f, coveredPosition = 400f)
    assertEquals(1f, scaleOf(push), 1e-4f)
    assertEquals(0f, push.shift, 1e-4f)
  }

  @Test
  fun `the push follows the sheet above between its detents, eased like native sheets`() {
    // Halfway from medium to large, 1.38 * 0.5 - 0.38 * 0.25 of the push; the shift stays linear.
    val push = push(driverPosition = 600f, coveredPosition = 800f)
    assertEquals(0.595f, push.progress, 1e-4f)
    assertEquals(1f - 0.595f * WIDTH_INSET / CARD_WIDTH, scaleOf(push), 1e-4f)
    assertEquals(PEEK / 2f, push.shift, 1e-4f)
  }

  @Test
  fun `the eased push starts and ends where the linear one does`() {
    assertEquals(0f, push(driverPosition = 400f, coveredPosition = 800f).progress, 1e-4f)
    assertEquals(1f, push(driverPosition = 800f, coveredPosition = 800f).progress, 1e-4f)
  }

  @Test
  fun `a sheet past its tallest detent pushes no further`() {
    val push = push(driverPosition = 840f, coveredPosition = 800f)
    assertEquals(1f, push.progress, 1e-4f)
    assertEquals(PEEK, push.shift, 1e-4f)
  }

  @Test
  fun `a sheet with one open detent pushes from closed to open`() {
    val push = push(400f, 800f, detents = listOf(0f, 800f))
    assertEquals(1f - 0.595f * WIDTH_INSET / CARD_WIDTH, scaleOf(push), 1e-4f)
    assertEquals(PEEK / 2f, push.shift, 1e-4f)
  }

  @Test
  fun `a closed sheet above pushes nothing`() {
    val push = push(driverPosition = 0f, coveredPosition = 800f)
    assertEquals(0f, push.progress, 1e-4f)
    assertEquals(0f, push.shift, 1e-4f)
  }

  @Test
  fun `a sheet resting just below the edge shifts it only as far as the peek needs`() {
    // The driver's large detent rests 4 below the covered edge, so 6 more show 10.
    val push = push(driverPosition = 800f, coveredPosition = 804f)
    assertEquals(1f - WIDTH_INSET / CARD_WIDTH, scaleOf(push), 1e-4f)
    assertEquals(6f, push.shift, 1e-4f)
  }

  @Test
  fun `a shorter sheet under a taller one never shifts more than the peek`() {
    assertEquals(PEEK, push(driverPosition = 800f, coveredPosition = 400f).shift, 1e-4f)
  }

  @Test
  fun `a card no wider than the inset is not scaled`() {
    val push = push(driverPosition = 800f, coveredPosition = 800f)
    assertEquals(1f, scaleOf(push, cardWidth = WIDTH_INSET), 0f)
    assertEquals(PEEK, push.shift, 1e-4f)
  }

  @Test
  fun `the full shift is the covering detent's, wherever the sheet above is`() {
    assertEquals(PEEK, push(driverPosition = 600f, coveredPosition = 800f).fullShift, 1e-4f)
    assertEquals(6f, push(driverPosition = 400f, coveredPosition = 804f).fullShift, 1e-4f)
    assertEquals(0f, push(driverPosition = 400f, coveredPosition = 900f).fullShift, 1e-4f)
  }

  @Test
  fun `the push carries its level and how open the sheet above is`() {
    val push = push(driverPosition = 800f, coveredPosition = 800f, open = 0.5f)
    assertSame(DEFAULT[0], push.level)
    assertEquals(0.5f, push.open, 0f)
  }

  // MARK: Levels

  @Test
  fun `the default level stands in for none`() {
    assertEquals(1, stackLevelsOrDefault(emptyList()).size)
    assertSame(FAN3, stackLevelsOrDefault(FAN3))
  }

  @Test
  fun `the peeks add up, the last one repeating`() {
    assertEquals(0f, peekThrough(FAN3, 0f), 0f)
    assertEquals(10f, peekThrough(FAN3, 1f), 0f)
    assertEquals(18f, peekThrough(FAN3, 2f), 0f)
    assertEquals(24f, peekThrough(FAN3, 3f), 0f)
    assertEquals(30f, peekThrough(FAN3, 4f), 0f)
  }

  @Test
  fun `a stacked sheet drops by the peeks of the sheets beneath, up to every level`() {
    assertEquals(0f, stackDrop(FAN3, 0f), 0f)
    assertEquals(10f, stackDrop(FAN3, 1f), 0f)
    assertEquals(18f, stackDrop(FAN3, 2f), 0f)
    assertEquals(24f, stackDrop(FAN3, 3f), 0f)
    assertEquals(24f, stackDrop(FAN3, 5f), 0f)
    assertEquals(0f, stackDrop(DEFAULT, 0f), 0f)
    assertEquals(PEEK, stackDrop(DEFAULT, 3f), 0f)
  }

  @Test
  fun `a sheet that starts stacking first guesses one sheet beneath`() {
    assertEquals(10f, firstStackDrop(FAN3), 0f)
    assertEquals(PEEK, firstStackDrop(DEFAULT), 0f)
  }

  // A full-height fan: A, B and C rest at 800, under D stacked on top, which drops by all three
  // peeks to rest at 776.
  private fun fan(depth: Int) =
    push(
      driverPosition = 776f,
      coveredPosition = 800f,
      depth = depth,
      beneath = 3,
      levels = FAN3,
      detents = listOf(0f, 400f, 776f),
    )

  @Test
  fun `each sheet's edge peeks out the levels' peeks together above the stacked sheet`() {
    // D's top at 776: C's edge 10 above it at 786, B's 18 at 794, A's 24 at 800.
    assertEquals(-14f, fan(0).shift, 1e-4f)
    assertEquals(-6f, fan(1).shift, 1e-4f)
    assertEquals(0f, fan(2).shift, 1e-4f)
  }

  @Test
  fun `each sheet is narrowed by its own level's inset, not the ones in front`() {
    assertEquals(370f / 402f, scaleOf(fan(0), 402f), 1e-4f)
    assertEquals(346f / 402f, scaleOf(fan(1), 402f), 1e-4f)
    assertEquals(326f / 402f, scaleOf(fan(2), 402f), 1e-4f)
  }

  @Test
  fun `sheets deeper than the last level are pushed back as far as it`() {
    val last = fan(2)
    val deeper = fan(4)
    assertSame(FAN3[2], deeper.level)
    assertEquals(last.shift, deeper.shift, 1e-4f)
    assertEquals(scaleOf(last), scaleOf(deeper), 1e-4f)
  }

  @Test
  fun `a stacked sheet halfway up moves a fan sheet down only halfway`() {
    // Between the medium detent and the large one, as with a single level.
    val push =
      push(588f, 800f, depth = 0, beneath = 3, levels = FAN3, detents = listOf(0f, 400f, 776f))
    assertEquals(0.595f, push.progress, 1e-4f)
    assertEquals(-7f, push.shift, 1e-4f)
  }

  @Test
  fun `a sheet whose edge the whole fan cannot reach is left alone`() {
    // 776 + 24 just reaches 800; one more and it is uncovered.
    val push =
      push(776f, 801f, depth = 0, beneath = 3, levels = FAN3, detents = listOf(0f, 400f, 776f))
    assertEquals(0f, push.progress, 0f)
    assertEquals(0f, push.shift, 0f)
  }

  @Test
  fun `a level without a width inset still moves the edge`() {
    val levels = listOf(StackLevel(10f, 0f, dimColor = 1))
    val push = push(800f, 800f, levels = levels)
    assertEquals(1f, scaleOf(push), 0f)
    assertEquals(10f, push.shift, 1e-4f)
  }

  // MARK: Folding the pushes

  private fun pushWith(
    progress: Float,
    widthInset: Float,
    depth: Int = 0,
    shift: Float = 0f,
    fullShift: Float = 0f,
  ) =
    StackPush(
      progress,
      shift,
      fullShift,
      StackLevel(10f, widthInset, 1),
      depth.toFloat(),
      open = 1f,
      slides = true,
    )

  @Test
  fun `no stacked sheet above pushes nothing`() {
    assertNull(foldStackPushes(emptyList()))
  }

  @Test
  fun `a single push gives its own values`() {
    val fold = foldStackPushes(listOf(pushWith(0.5f, 32f, shift = 4f, fullShift = 10f)))!!
    assertEquals(16f, fold.inset, 1e-4f)
    assertEquals(4f, fold.shift, 1e-4f)
  }

  @Test
  fun `a fully pushing deeper sheet replaces the nearer one, in any order`() {
    val near = pushWith(1f, 32f, depth = 0, shift = 10f, fullShift = 10f)
    val deep = pushWith(1f, 56f, depth = 1, shift = 18f, fullShift = 18f)
    for (pushes in listOf(listOf(near, deep), listOf(deep, near))) {
      val fold = foldStackPushes(pushes)!!
      assertEquals(56f, fold.inset, 1e-4f)
      assertEquals(18f, fold.shift, 1e-4f)
    }
  }

  @Test
  fun `pushes at the same depth fold the same way in any order`() {
    val weak = pushWith(0.25f, 32f, depth = 1, shift = 2f, fullShift = 10f)
    val strong = pushWith(1f, 56f, depth = 1, shift = 18f, fullShift = 18f)
    for (pushes in listOf(listOf(weak, strong), listOf(strong, weak))) {
      val fold = foldStackPushes(pushes)!!
      assertEquals(56f, fold.inset, 1e-4f)
      assertEquals(18f, fold.shift, 1e-4f)
    }
  }

  @Test
  fun `a partial deeper push blends towards its full values`() {
    val near = pushWith(1f, 32f, depth = 0, shift = 10f, fullShift = 10f)
    val deep = pushWith(0.25f, 56f, depth = 1, shift = 9f, fullShift = 18f)
    val fold = foldStackPushes(listOf(near, deep))!!
    assertEquals(32f * 0.75f + 56f * 0.25f, fold.inset, 1e-4f)
    assertEquals(10f * 0.75f + 18f * 0.25f, fold.shift, 1e-4f)
  }

  @Test
  fun `a closing sheet fades its push out while another holds the sheet back`() {
    // A under B (large) under C, both stacked: A is B's depth 0 and C's depth 1.
    val byB = push(800f, 800f, depth = 0, beneath = 1)
    val closedC = push(0f, 800f, depth = 1, beneath = 2, open = 0f)
    val fold = foldStackPushes(listOf(byB, closedC))!!
    assertEquals(WIDTH_INSET, fold.inset, 1e-4f)
    assertEquals(PEEK, fold.shift, 1e-4f)
  }

  @Test
  fun `the sheet beneath and the one below it move in step with the sheet dragged`() {
    // A under B under C, all at their tallest; C is dragged from medium to large. B takes C's
    // depth-0 push, A takes B's depth-0 push and C's depth-1 push.
    for (position in listOf(400f, 500f, 600f, 700f, 800f)) {
      val onB = push(position, 800f, depth = 0, beneath = 2, levels = FAN3)
      val onA =
        foldStackPushes(
          listOf(
            push(800f, 800f, depth = 0, beneath = 1, levels = FAN3),
            push(position, 800f, depth = 1, beneath = 2, levels = FAN3),
          ),
        )!!
      // B's inset is its push's progress of its level's; A covers the same share of its way.
      val bShare = onB.progress
      val aShare = (onA.inset - FAN3[0].widthInset) / (FAN3[1].widthInset - FAN3[0].widthInset)
      assertEquals(bShare, aShare, 1e-4f)
      val aShiftShare = (onA.shift - FAN3[0].peek) / FAN3[1].peek
      assertEquals(bShare, aShiftShare, 1e-4f)
    }
  }

  @Test
  fun `a sheet two below a fan takes the deeper level of the sheet above`() {
    // A under B under C, B and C stacked, C at its tallest: B pushes A at level 0, C at level 1.
    val byB = push(800f, 800f, depth = 0, beneath = 1, levels = FAN3)
    val byC = push(782f, 800f, depth = 1, beneath = 2, levels = FAN3, detents = listOf(0f, 782f))
    val fold = foldStackPushes(listOf(byB, byC))!!
    assertEquals(FAN3[1].widthInset, fold.inset, 1e-4f)
    assertEquals(byC.shift, fold.shift, 1e-4f)
  }

  @Test
  fun `a sheet eases to its new level as one above it closes`() {
    // A under B under C. B is closing, so it counts for half, and A is halfway between its levels.
    val push =
      stackPush(
        listOf(0f, 400f, 790f),
        interpolateAt(790f, listOf(0f, 400f, 790f)),
        coveredPosition = 800f,
        depth = 0.5f,
        beneath = 2,
        levels = FAN3,
        open = 1f,
        // C's detents already rest higher, by the 4 of B's peek that is left to go.
        lift = -4f,
      )
    assertEquals(44f, push.widthInset, 1e-4f)
    assertEquals(0f, push.shift, 1e-4f)
    assertEquals(
      StackDims(StackDim(1, 0.5f), StackDim(2, 0.5f)),
      foldStackDims(stackDimLayers(listOf(push))),
    )
  }

  // MARK: Dims

  @Test
  fun `no sheet above dims nothing`() {
    assertNull(foldStackDims(emptyList()))
  }

  @Test
  fun `one sheet above dims with its color as open as it is`() {
    assertEquals(
      StackDims(StackDim(7, 0.4f), null),
      foldStackDims(listOf(StackDimLayer(0, 7, 0.4f))),
    )
  }

  @Test
  fun `a fully open deeper dim replaces the base`() {
    assertEquals(
      StackDims(StackDim(8, 1f), null),
      foldStackDims(listOf(StackDimLayer(1, 8, 1f), StackDimLayer(0, 7, 1f))),
    )
  }

  @Test
  fun `a half open deeper dim fades in over the base`() {
    assertEquals(
      StackDims(StackDim(7, 0.5f), StackDim(8, 0.5f)),
      foldStackDims(listOf(StackDimLayer(0, 7, 1f), StackDimLayer(1, 8, 0.5f))),
    )
  }

  @Test
  fun `a closed deeper sheet leaves the base alone`() {
    assertEquals(
      StackDims(StackDim(7, 1f), null),
      foldStackDims(listOf(StackDimLayer(0, 7, 1f), StackDimLayer(1, 8, 0f))),
    )
  }

  @Test
  fun `a deeper sheet darkens as far as the top sheet pushes it back`() {
    // A under B under C, all open, C fully open but at its shorter detent: C no longer pushes, so
    // A is dimmed only as the first level beneath B.
    val byB = push(800f, 800f, depth = 0, beneath = 1, levels = FAN3)
    val atMedium = push(400f, 800f, depth = 1, beneath = 2, levels = FAN3)
    assertEquals(
      StackDims(StackDim(FAN3[0].dimColor, 1f), null),
      foldStackDims(stackDimLayers(listOf(byB, atMedium))),
    )

    // Partway back up, A darkens in step with how far it is pushed back.
    val partway = push(600f, 800f, depth = 1, beneath = 2, levels = FAN3)
    val dims = foldStackDims(stackDimLayers(listOf(byB, partway)))!!
    val over = dims.over!!
    assertEquals(FAN3[0].dimColor, dims.base.color)
    assertEquals(FAN3[1].dimColor, over.color)
    assertTrue(over.opacity > 0f && over.opacity < 1f)
    assertEquals(partway.progress, over.opacity, 1e-4f)
    assertEquals(1f - over.opacity, dims.base.opacity, 1e-4f)
  }

  @Test
  fun `a deeper sheet right behind the one in front darkens as the top sheet opens`() {
    // The default levels: the second adds no peek and no inset, so only its color differs.
    val levels = listOf(StackLevel(10f, 32f, dimColor = 1), StackLevel(0f, 32f, dimColor = 2))
    val byB = push(800f, 800f, depth = 0, beneath = 1, levels = levels)
    val atMedium = push(400f, 800f, depth = 1, beneath = 2, levels = levels)
    assertEquals(
      StackDims(StackDim(2, 1f), null),
      foldStackDims(stackDimLayers(listOf(byB, atMedium))),
    )
  }

  @Test
  fun `the nearest sheet above dims by how open it is, not by its push`() {
    val opening = push(400f, 800f, depth = 0, beneath = 1, levels = FAN3, open = 0.3f)
    assertEquals(
      listOf(StackDimLayer(0, FAN3[0].dimColor, 0.3f)),
      stackDimLayers(listOf(opening)),
    )
  }

  @Test
  fun `a sheet deeper than the last level dims at that level's place`() {
    // A fourth sheet over three, with two levels: the deepest is past the last one already, so it
    // doesn't crossfade the color over itself.
    val levels = FAN3.take(2)
    val full = push(800f, 800f, depth = 1, beneath = 2, levels = levels)
    val opening = push(600f, 800f, depth = 2, beneath = 3, levels = levels)
    assertEquals(listOf(1, 1), stackDimLayers(listOf(full, opening)).map { it.depth })
    assertEquals(
      StackDims(StackDim(FAN3[1].dimColor, 1f), null),
      foldStackDims(stackDimLayers(listOf(opening, full))),
    )
  }

  @Test
  fun `a sheet in between that doesn't stack holds the push back`() {
    val push =
      stackPush(detents, interpolateAt(800f), 800f, 0f, 1, DEFAULT, open = 1f, reach = 0.5f)
    assertEquals(0.5f, push.progress, 1e-4f)
    assertEquals(PEEK / 2f, push.shift, 1e-4f)
    assertEquals(0.5f, push.open, 1e-4f)
  }
}
