package com.swmansion.reactnativebottomsheet.host

import java.lang.ref.WeakReference

/**
 * How a stacked sheet pushes back one sheet beneath it: how far its edge peeks out above the sheet
 * in front, how much narrower it is drawn, across both sides, and the color its card is dimmed
 * with. Lengths in dp from props, in px once [inPixels] converts them.
 */
internal data class StackLevel(val peek: Float, val widthInset: Float, val dimColor: Int) {
  fun inPixels(density: Float) = copy(peek = peek * density, widthInset = widthInset * density)
}

// The level a stacked sheet without levels pushes by: one sheet, as native iOS sheets show, dimmed
// 12% black. JS always passes at least one; this guards a missing prop. Matches `DEFAULT_LEVELS` on
// web.
private val DEFAULT_STACK_LEVELS = listOf(StackLevel(10f, 32f, dimColor = 0x1F000000))

/** The levels a stacked sheet pushes by: the given ones, or the default without any. */
internal fun stackLevelsOrDefault(levels: List<StackLevel>): List<StackLevel> = levels.ifEmpty {
  DEFAULT_STACK_LEVELS
}

// How far a sheet is pushed back for [progress], the covering sheet's linear progress towards its
// tallest detent: the curve measured on native iOS sheets, which push back quickly at first and
// ease into the end: 1.38p - 0.38p², written to land exactly on 0 and 1.
private fun easedStackProgress(progress: Float): Float =
  progress + 0.38f * progress * (1f - progress)

/**
 * The peeks of the first [count] levels together, the last one repeating. A fraction of a level
 * adds that much of its peek.
 */
internal fun peekThrough(levels: List<StackLevel>, count: Float): Float {
  var total = 0f
  var i = 0
  while (i < count) {
    total += levels[minOf(i, levels.size - 1)].peek * minOf(count - i, 1f)
    i++
  }
  return total
}

/**
 * Whether the level [depth] places down sits further back than the one before it, rather than right
 * behind it, so a card slides on its way there. Matches `slidesToLevel` on web.
 */
internal fun slidesToLevel(levels: List<StackLevel>, depth: Int): Boolean {
  val level = levels.getOrNull(depth) ?: return false
  val previous = levels.getOrNull(depth - 1) ?: return false
  return level.peek > 0f || level.widthInset != previous.widthInset
}

/**
 * How much lower a stacked sheet stops so the edges beneath it show: the peeks of the levels the
 * [beneath] open sheets beneath it take, none without any.
 */
internal fun stackDrop(levels: List<StackLevel>, beneath: Float): Float =
  peekThrough(levels, beneath.coerceIn(0f, levels.size.toFloat()))

/**
 * How low a sheet that starts stacking stops until the stack is first applied: as with one sheet
 * beneath, so one that opens over an open sheet doesn't open taller and then settle lower.
 */
internal fun firstStackDrop(levels: List<StackLevel>): Float = peekThrough(levels, 1f)

/** How far a stacked sheet pushes back one beneath it, and with which level. */
internal data class StackPush(
  /** The eased progress towards the full push, in 0-1. */
  val progress: Float,
  /** How far the card's top moves up, or down when negative. */
  val shift: Float,
  /**
   * The shift once the push is full, at the stacked sheet's tallest detent; 0 if it never covers.
   */
  val fullShift: Float,
  val level: StackLevel,
  /**
   * How many open sheets sit between the pushed sheet and the stacked one, a fraction while one of
   * them opens or closes.
   */
  val depth: Float,
  /** How open the stacked sheet is, which fades the dim. */
  val open: Float,
  /** Whether the card slides further back to this push's level. */
  val slides: Boolean,
  /** The place of [level] in the levels, which stays at the last one however deep the card is. */
  val levelIndex: Int = depth.toInt(),
  /** The level after [level], while the card is on its way between the two. */
  val next: NextStackLevel? = null,
) {
  /** How much narrower the card is drawn once the push is full. */
  val widthInset: Float
    get() =
      if (next == null) level.widthInset
      else level.widthInset + (next.level.widthInset - level.widthInset) * next.fraction
}

/** The level a card is [fraction] of the way to, and whether it slides further back to it. */
internal data class NextStackLevel(val level: StackLevel, val fraction: Float, val slides: Boolean)

/**
 * How far a stacked sheet pushes back the sheet [depth] places beneath it, of [beneath] there,
 * whose card rests [coveredPosition] above the host's bottom. Only its tallest detent pushes, as
 * only a native sheet's large detent pushes back the one beneath, once it reaches the strip the
 * fan's edges peek out of; [interpolate] blends a per-detent value at its current position, like a
 * scrim opacity. The sheet's edge goes the peeks of the levels up to its own above the stacked
 * sheet's top, which is [lift] above its tallest detent. A closed sheet pushes nothing, and a
 * closing one fades its push out as it goes. All of it counts only as far as the stacked sheet's
 * [reach] goes, in 0-1, past the sheets in between that don't stack.
 */
internal fun stackPush(
  coveringDetentPositions: List<Float>,
  interpolate: (values: List<Float>) -> Float,
  coveredPosition: Float,
  depth: Float,
  beneath: Int,
  levels: List<StackLevel>,
  open: Float,
  lift: Float = 0f,
  reach: Float = 1f,
): StackPush {
  val last = levels.size - 1
  val placed = minOf(depth, last.toFloat())
  val index = placed.toInt()
  val toNext = placed - index
  val fan = stackDrop(levels, beneath.toFloat())
  val edge = peekThrough(levels, placed + 1f)
  val tallest = coveringDetentPositions.maxOrNull() ?: 0f
  val top = tallest + lift
  val covers = coveringDetentPositions.map {
    it > 0f && it == tallest && top + fan - coveredPosition >= -0.5f
  }
  val fullShift = minOf(top + edge - coveredPosition, edge)
  return StackPush(
    progress = reach * easedStackProgress(interpolate(covers.map { if (it) 1f else 0f })),
    shift = reach * interpolate(covers.map { if (it) fullShift else 0f }),
    fullShift = if (covers.any { it }) fullShift else 0f,
    level = levels[index],
    depth = depth,
    levelIndex = index,
    open = reach * open,
    slides = slidesToLevel(levels, index),
    next =
      if (toNext > 0f) {
        NextStackLevel(levels[index + 1], toNext, slidesToLevel(levels, index + 1))
      } else {
        null
      },
  )
}

/**
 * How far a covered card is pushed back: how much narrower it is drawn, and how far it moves up.
 */
internal data class StackFold(val inset: Float, val shift: Float)

/**
 * How far a covered sheet is pushed back by [pushes], those of the stacked sheets above it. The
 * nearest sheet's push is the base, and each deeper level takes over from it as its sheet's push
 * grows, so every sheet beneath moves at once with the one being dragged rather than waiting for
 * its push to overtake the nearer one. Null without any. Matches `foldStackPushes` on web.
 */
internal fun foldStackPushes(pushes: List<StackPush>): StackFold? {
  // At equal depths the weaker push folds first, so the stronger one wins whichever sheet
  // registered first.
  val sorted = pushes.sortedWith(compareBy({ it.depth }, { it.progress }))
  val first = sorted.firstOrNull() ?: return null
  var inset = first.progress * first.widthInset
  var shift = first.shift
  for (push in sorted.drop(1)) {
    val weight = push.progress.coerceIn(0f, 1f)
    inset = inset * (1f - weight) + push.widthInset * weight
    shift = shift * (1f - weight) + push.fullShift * weight
  }
  return StackFold(inset, shift)
}

/** A covered card's dim: its color, faded by an opacity in 0-1. */
internal data class StackDim(val color: Int, val opacity: Float)

/** What one stacked sheet above dims a covered card with: [depth] in its beneath list. */
internal data class StackDimLayer(val depth: Int, val color: Int, val open: Float)

/**
 * The dim layers for [pushes]: the nearest sheet above dims by how open it is, as native sheets do;
 * each deeper level darkens the card as far as its sheet pushes it back, so a card darkens while it
 * slides further back. One that stays right behind the card in front, as with the default levels,
 * darkens as the sheet opens. A card on its way to the next level takes that one's dim as far as it
 * is there. Matches the layers `stackPush` gives on web.
 */
internal fun stackDimLayers(pushes: List<StackPush>): List<StackDimLayer> = pushes.flatMap { push ->
  fun weight(slides: Boolean) = if (slides) push.progress.coerceIn(0f, 1f) else push.open
  listOfNotNull(
    StackDimLayer(push.levelIndex, push.level.dimColor, weight(push.slides)),
    push.next?.let {
      StackDimLayer(push.levelIndex + 1, it.level.dimColor, it.fraction * weight(it.slides))
    },
  )
}

/** A covered card's dims: [base], and [over] drawn on top of it while a deeper one fades in. */
internal data class StackDims(val base: StackDim, val over: StackDim?)

/**
 * How a covered card is dimmed by the stacked sheets above it, as on native iOS: by its depth under
 * the topmost open one, crossfading as the nearest sheet above opens and deeper ones push it back.
 * The nearest sheet's dim is the base; each deeper one that is opening fades in over it, and
 * replaces it once fully open. With two moving at once, the one further along takes over. Null
 * without any. Matches `foldStackDims` on web.
 */
internal fun foldStackDims(layers: List<StackDimLayer>): StackDims? {
  val sorted = layers.sortedWith(compareBy({ it.depth }, { it.open }))
  val first = sorted.firstOrNull() ?: return null
  var base = StackDim(first.color, first.open)
  var over: StackDim? = null
  for (layer in sorted.drop(1)) {
    if (layer.open <= 0f) continue
    // Two sheets moving at once: the one further along takes over.
    val previous = over
    if (previous != null && previous.opacity >= 0.5f) base = previous.copy(opacity = 1f)
    if (layer.open >= 1f) {
      base = StackDim(layer.color, 1f)
      over = null
    } else {
      over = StackDim(layer.color, layer.open)
    }
  }
  return StackDims(base.copy(opacity = base.opacity * (1f - (over?.opacity ?: 0f))), over)
}

/** The scale a card [cardWidth] wide is drawn at, [inset] narrower across both sides. */
internal fun stackScale(inset: Float, cardWidth: Float): Float =
  if (cardWidth > inset) 1f - inset / cardWidth else 1f

/**
 * A sheet's part in the stack. A `stacked` modal sheet pushes back the open modal sheets beneath
 * it, as native iOS sheets do: each is scaled down about its top edge and moved so its edge peeks
 * out above the sheet in front of it. The provider's levels say how: the nearest sheet beneath
 * takes the first level, the next one the second, and sheets deeper than the last level are pushed
 * back as far as it, so they hide behind it.
 *
 * The sheet beneath never moves on its own clock: its transform is a function of the positions of
 * the sheets above, applied in the frame they move in. RenderNode properties only, so following
 * never lays out anything.
 *
 * Dimming follows native sheets too: a covered card is dimmed on its own, and a stacked sheet
 * leaves the background to the scrim of the sheet beneath it, so the background is dimmed once
 * however many sheets are open.
 */
internal class Stacking(
  private val state: SheetState,
  private val card: Card,
  private val scrim: Scrim,
  /** Re-resolves the detents once the drop changes how tall the card may get. */
  private val onDropChange: () -> Unit,
) {
  var stacked: Boolean
    get() = state.stacked
    set(value) {
      if (state.stacked == value) return
      state.stacked = value
      state.stackDrop = if (value) firstStackDrop(pixelLevels) else 0f
      applyAll()
    }

  /** The levels this sheet pushes the sheets beneath it by, in dp, as the props give them. */
  var levels: List<StackLevel> = emptyList()
    set(value) {
      if (field == value) return
      field = value
      if (!stacked) return
      if (!isParticipant) setDrop(firstStackDrop(pixelLevels))
      applyAll()
    }

  var openOrder = 0
    set(value) {
      if (field == value) return
      field = value
      applyAll()
    }

  var windowOverlay = false
    set(value) {
      if (field == value) return
      field = value
      applyAll()
    }

  // The detent the sheet last rested open at. One that closes beneath the sheets above is still
  // placed as if it rested there, so it doesn't jump.
  private var lastOpenIndex: Int? = null

  private val reference = WeakReference(this)
  private val location = IntArray(2)

  private val isRegistered: Boolean
    get() = sheets.any { it.get() === this }

  private val pixelLevels: List<StackLevel>
    get() = stackLevelsOrDefault(levels).map { it.inPixels(state.density) }

  fun attach() {
    if (!isRegistered) sheets.add(reference)
    applyAll()
  }

  fun detach() {
    sheets.remove(reference)
    reset()
    applyAll()
  }

  fun reset() {
    resetPush()
    card.setStackDim(null, 0f, null, 0f)
    scrim.paintOpacity = 1f
  }

  private fun resetPush() {
    val container = state.sheetContainer
    container.scaleX = 1f
    container.scaleY = 1f
    card.setStackShift(0f)
  }

  private fun setDrop(drop: Float) {
    if (state.stackDrop == drop) return
    state.stackDrop = drop
    // The tallest a stacked card gets depends on it.
    onDropChange()
  }

  private val isParticipant: Boolean
    get() =
      state.modal &&
        state.hostView.isAttachedToWindow &&
        state.hostView.isShown &&
        state.hasLaidOut &&
        state.detentSpecs.isNotEmpty()

  // Where the sheet sits on screen: overlays above portal sheets, then by when each last opened.
  private val rank: Long
    get() = (if (windowOverlay) 1L shl 32 else 0L) + openOrder

  // Where the card's top rests once the sheet settles. The push reads this rather than the moving
  // position, so two sheets never chase each other.
  private val restingPosition: Float
    get() = state.detentSpecs.getOrNull(state.targetIndex)?.position ?: 0f

  // Where the card's top rests while the sheet is open, or last rested if it is closing.
  private val openRestingPosition: Float
    get() {
      val resting = restingPosition
      if (resting > 0f) return resting
      val detents = state.detentSpecs
      return (detents.getOrNull(lastOpenIndex ?: -1) ?: detents.lastOrNull())?.position ?: 0f
    }

  /**
   * How far the tallest detent is off from where the stack places its top, with [beneath] open
   * sheets beneath. The drop changes at once when one of them starts closing, while the stack eases
   * it as that sheet closes.
   */
  private fun tallestLift(beneath: Float): Float =
    state.tallestDrop?.let { it - stackDrop(pixelLevels, beneath) } ?: 0f

  // How open the sheet is, from closed (0) to any open detent (1), and in between as it moves: how
  // far it dims what it covers.
  private val openProgress: Float
    get() =
      state.interpolateAtPosition(
        state.currentSheetHeight(),
        state.detentSpecs.map { if (it.position > 0f) 1f else 0f },
      )

  // Whether the columns of two sheets share any width of the screen.
  private fun overlapsColumnOf(other: Stacking): Boolean {
    val (left, right) = columnSides()
    val (otherLeft, otherRight) = other.columnSides()
    return minOf(right, otherRight) - maxOf(left, otherLeft) > 0.5f
  }

  // The sides of the sheet's column (see `maxWidth`) on screen.
  private fun columnSides(): Pair<Float, Float> {
    state.hostView.getLocationOnScreen(location)
    val column = state.placeCard(DetentInsets(), state.width.toFloat())
    val left = location[0] + column.left
    return left to left + column.width
  }

  // Only sheets whose hosts fill the same area stack, so their positions compare directly, and only
  // where one can cover the other: not side by side.
  private fun sharesAreaWith(other: Stacking): Boolean {
    state.hostView.getLocationOnScreen(location)
    other.state.hostView.getLocationOnScreen(other.location)
    return location[0] == other.location[0] &&
      location[1] == other.location[1] &&
      state.width == other.state.width &&
      state.height == other.state.height &&
      overlapsColumnOf(other)
  }

  /**
   * How far this stacked sheet reaches [beneath] past the sheets between them that don't stack.
   * Such a sheet bounds the stack while it is open, and lets go of it as far as it is closed. Null
   * once one of them is fully open.
   */
  private fun reachPast(participants: List<Stacking>, beneath: Stacking): Reach? {
    var reach = Reach(1f, rests = true)
    for (other in participants) {
      val isBetween = !other.stacked && other.rank < rank && other.rank > beneath.rank
      if (!isBetween || !other.overlapsColumnOf(beneath)) continue
      val open = other.openProgress
      val restsOpen = other.restingPosition > 0f
      if (restsOpen && open >= 1f) return null
      reach = Reach(minOf(reach.amount, 1f - open), reach.rests && !restsOpen)
    }
    return reach
  }

  /**
   * The sheets this stacked sheet pushes back, nearest first: the stacked ones beneath it that rest
   * open, or that are still closing. A sheet whose provider doesn't stack is left alone.
   */
  private fun sheetsBeneath(participants: List<Stacking>): List<Beneath> =
    participants
      .filter {
        it !== this &&
          it.stacked &&
          it.rank < rank &&
          sharesAreaWith(it) &&
          (it.restingPosition > 0f || it.openProgress > 0f)
      }
      .sortedByDescending { it.rank }
      .mapNotNull { sheet ->
        reachPast(participants, sheet)?.let {
          Beneath(sheet, it.amount, it.rests && sheet.restingPosition > 0f)
        }
      }

  /** How far this stacked sheet pushes back the one at [place] of those [beneath] it. */
  private fun pushOn(place: Int, beneath: List<Beneath>, coveredPosition: Float): StackPush =
    stackPush(
      coveringDetentPositions = state.detentSpecs.map { it.position },
      interpolate = { state.interpolateAtPosition(state.currentSheetHeight(), it) },
      coveredPosition = coveredPosition,
      depth = countOpen(beneath.subList(0, place)),
      beneath = beneath.size,
      levels = pixelLevels,
      open = openProgress,
      lift = tallestLift(countOpen(beneath)),
      reach = beneath[place].reach,
    )

  /**
   * Pushes the sheet back as the stacked sheets above it do together (see [foldStackPushes]), and
   * dims it by its depth under the topmost open one, crossfading as each opens (see
   * [foldStackDims]). Returns the stacked sheets above it, with how far each reaches it.
   */
  private fun follow(
    participants: List<Stacking>,
    beneathOf: Map<Stacking, List<Beneath>>,
  ): List<Pair<Stacking, Float>> {
    val above =
      if (isParticipant && stacked) {
        participants
          .filter { it !== this && it.stacked && it.rank > rank && sharesAreaWith(it) }
          .mapNotNull { other ->
            other.reachPast(participants, this)?.let { other to it.amount }
          }
      } else {
        emptyList()
      }
    // The push reads where the sheet rests, and a closing one where it did.
    val resting = openRestingPosition
    val isTallest = resting == (state.detentSpecs.maxOfOrNull { it.position } ?: 0f)
    val lift = if (isTallest) tallestLift(countOpen(beneathOf[this].orEmpty())) else 0f
    val pushes = above.mapNotNull { (other) ->
      val beneath = beneathOf[other].orEmpty()
      val place = beneath.indexOfFirst { it.sheet === this }
      if (place < 0) null else other.pushOn(place, beneath, resting + lift)
    }
    val push = foldStackPushes(pushes)
    if (push == null) {
      card.setStackDim(null, 0f, null, 0f)
      resetPush()
      return above
    }
    // The nearest sheet's dim follows how open it is; deeper ones follow their push (see
    // [stackDimLayers]).
    val dims = foldStackDims(stackDimLayers(pushes))!!
    val over = dims.over
    card.setStackDim(dims.base.color, dims.base.opacity, over?.color, over?.opacity ?: 0f)

    val (left, right) = card.cardSidesAt(resting)
    val scale = stackScale(push.inset, right - left)
    val container = state.sheetContainer
    // The container scales about its top, which is the card's. Its translation stays the sheet's
    // position, so the card moves up inside it, where the scale shortens the move.
    container.pivotX = (left + right) / 2f
    container.pivotY = 0f
    container.scaleX = scale
    container.scaleY = scale
    card.setStackShift(push.shift / scale)
    return above
  }

  /**
   * How far a stacked sheet reaches past those that don't stack, from fully (1) to not at all (0).
   * [rests] is whether none of them rests open.
   */
  private data class Reach(val amount: Float, val rests: Boolean)

  /**
   * A sheet beneath a stacked one, which reaches it by [reach] (see [reachPast]). [rests] is
   * whether it rests open within that reach.
   */
  private class Beneath(val sheet: Stacking, val reach: Float, val rests: Boolean)

  companion object {
    // Every attached sheet. Few enough that each update walks them all.
    private val sheets = mutableListOf<WeakReference<Stacking>>()

    /**
     * How many sheets these count as in a stack. One that opens or closes counts only as far as it
     * is open, so the sheets around it ease to their new levels.
     */
    private fun countOpen(stack: List<Beneath>): Float =
      stack.fold(0f) { total, it -> total + it.sheet.openProgress * it.reach }

    /** Brings the stack up to date after a sheet moved. Free while no sheet is stacked. */
    fun updateAll() {
      if (sheets.none { it.get()?.stacked == true }) return
      applyAll()
    }

    /**
     * Finds how far every sheet is pushed back and dimmed again, and how low each stacked sheet
     * stops, and brings them up to date. Also run when a sheet's props change, which is when the
     * last stacked sheet can go, to put the others back, or the levels change.
     */
    private fun applyAll() {
      sheets.removeAll { it.get() == null }
      val all = sheets.mapNotNull { it.get() }
      val participants = all.filter { it.isParticipant }
      val beneathOf = HashMap<Stacking, List<Beneath>>()
      for (sheet in participants) {
        if (sheet.restingPosition > 0f) sheet.lastOpenIndex = sheet.state.targetIndex
        if (sheet.stacked) beneathOf[sheet] = sheet.sheetsBeneath(participants)
      }
      for (sheet in all) {
        val beneath = beneathOf[sheet]
        // A stacked sheet not laid out yet keeps its first guess.
        when {
          !sheet.stacked -> sheet.setDrop(0f)
          beneath != null -> {
            val resting = beneath.count { it.rests }
            sheet.setDrop(stackDrop(sheet.pixelLevels, resting.toFloat()))
          }
        }
      }
      // How open the sheets beneath each stacked sheet are, which dim the background already.
      val openBeneath = HashMap<Stacking, Float>()
      for (sheet in all) {
        val open = sheet.openProgress
        for ((above, reach) in sheet.follow(participants, beneathOf)) {
          openBeneath[above] = maxOf(openBeneath[above] ?: 0f, open * reach)
        }
      }
      for (sheet in all) sheet.scrim.paintOpacity = 1f - (openBeneath[sheet] ?: 0f)
    }
  }
}
