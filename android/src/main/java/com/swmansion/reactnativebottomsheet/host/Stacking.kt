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

/** The peeks of the first [count] levels together, the last one repeating. */
internal fun peekThrough(levels: List<StackLevel>, count: Int): Float {
  var total = 0f
  for (i in 0 until count) total += levels[minOf(i, levels.size - 1)].peek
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
internal fun stackDrop(levels: List<StackLevel>, beneath: Int): Float =
  peekThrough(levels, beneath.coerceIn(0, levels.size))

/**
 * How low a sheet that starts stacking stops until the stack is first applied: as with one sheet
 * beneath, so one that opens over an open sheet doesn't open taller and then settle lower.
 */
internal fun firstStackDrop(levels: List<StackLevel>): Float = peekThrough(levels, 1)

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
  /** How many open sheets sit between the pushed sheet and the stacked one. */
  val depth: Int,
  /** How open the stacked sheet is, which fades the dim. */
  val open: Float,
  /** Whether the card slides further back to this push's level. */
  val slides: Boolean,
)

/**
 * How far a stacked sheet pushes back the sheet [depth] places beneath it, of [beneath] open ones,
 * whose card rests [coveredPosition] above the host's bottom. Only its tallest detent pushes, as
 * only a native sheet's large detent pushes back the one beneath, once it reaches the strip the
 * fan's edges peek out of; [interpolate] blends a per-detent value at its current position, like a
 * scrim opacity. The sheet's edge goes the peeks of the levels up to its own above the stacked
 * sheet's top. A closed sheet pushes nothing, and a closing one fades its push out as it goes.
 */
internal fun stackPush(
  coveringDetentPositions: List<Float>,
  interpolate: (values: List<Float>) -> Float,
  coveredPosition: Float,
  depth: Int,
  beneath: Int,
  levels: List<StackLevel>,
  open: Float,
): StackPush {
  val index = minOf(depth, levels.size - 1)
  val fan = peekThrough(levels, minOf(beneath, levels.size))
  val edge = peekThrough(levels, index + 1)
  val tallest = coveringDetentPositions.maxOrNull() ?: 0f
  val covers = coveringDetentPositions.map {
    it > 0f && it == tallest && it + fan - coveredPosition >= 0f
  }
  return StackPush(
    progress = easedStackProgress(interpolate(covers.map { if (it) 1f else 0f })),
    shift =
      interpolate(
        coveringDetentPositions.mapIndexed { i, position ->
          if (covers[i]) minOf(position + edge - coveredPosition, edge) else 0f
        },
      ),
    fullShift = if (covers.any { it }) minOf(tallest + edge - coveredPosition, edge) else 0f,
    level = levels[index],
    depth = depth,
    open = open,
    slides = slidesToLevel(levels, depth),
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
  var inset = first.progress * first.level.widthInset
  var shift = first.shift
  for (push in sorted.drop(1)) {
    val weight = push.progress.coerceIn(0f, 1f)
    inset = inset * (1f - weight) + push.level.widthInset * weight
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
 * darkens as the sheet opens. Matches the layers `follow` passes to `foldStackDims` on web.
 */
internal fun stackDimLayers(pushes: List<StackPush>): List<StackDimLayer> {
  val nearest = pushes.minOfOrNull { it.depth } ?: return emptyList()
  return pushes.map {
    val weight = if (it.depth == nearest || !it.slides) it.open else it.progress.coerceIn(0f, 1f)
    StackDimLayer(it.depth, it.level.dimColor, weight)
  }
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
  val sorted = layers.sortedBy { it.depth }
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

/**
 * The dim of a sheet no stacked sheet pushes: none, unless it is closing ([coveredPosition] rests
 * closed) beneath stacked sheets that are [aboveOpenProgresses] open. It then keeps [lastColor],
 * the color it was last dimmed with, fading with the most open of them, rather than losing its dim
 * at once.
 */
internal fun closingStackDim(
  lastColor: Int?,
  coveredPosition: Float,
  aboveOpenProgresses: List<Float>,
): StackDim? =
  if (coveredPosition <= 0f && lastColor != null && aboveOpenProgresses.isNotEmpty()) {
    StackDim(lastColor, aboveOpenProgresses.max())
  } else {
    null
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

  // The color the card was last dimmed with, kept while it closes beneath the sheets above: it then
  // takes no push, but its dim still fades with them rather than going at once.
  private var lastDimColor: Int? = null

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
        state.hasLaidOut &&
        state.detentSpecs.isNotEmpty()

  // Where the sheet sits on screen: overlays above portal sheets, then by when each last opened.
  private val rank: Long
    get() = (if (windowOverlay) 1L shl 32 else 0L) + openOrder

  // Where the card's top rests once the sheet settles. The push reads this rather than the moving
  // position, so two sheets never chase each other.
  private val restingPosition: Float
    get() = state.detentSpecs.getOrNull(state.targetIndex)?.position ?: 0f

  // How open the sheet is, from closed (0) to any open detent (1), and in between as it moves: how
  // far it dims what it covers.
  private val openProgress: Float
    get() =
      state.interpolateAtPosition(
        state.currentSheetHeight(),
        state.detentSpecs.map { if (it.position > 0f) 1f else 0f },
      )

  // Only sheets that fill the same area stack; their positions then compare directly.
  private fun fillsSameAreaAs(other: Stacking): Boolean {
    state.hostView.getLocationOnScreen(location)
    other.state.hostView.getLocationOnScreen(other.location)
    return location[0] == other.location[0] &&
      location[1] == other.location[1] &&
      state.width == other.state.width &&
      state.height == other.state.height
  }

  /**
   * The open sheets this stacked sheet pushes back, nearest first: the stacked ones beneath it. A
   * sheet whose provider doesn't stack is left alone.
   */
  private fun sheetsBeneath(participants: List<Stacking>): List<Stacking> =
    participants
      .filter {
        it !== this &&
          it.stacked &&
          it.rank < rank &&
          fillsSameAreaAs(it) &&
          it.restingPosition > 0f
      }
      .sortedByDescending { it.rank }

  /** How far this stacked sheet pushes back the sheet [depth] places beneath it. */
  private fun pushOn(depth: Int, beneath: Int, coveredPosition: Float): StackPush =
    stackPush(
      coveringDetentPositions = state.detentSpecs.map { it.position },
      interpolate = { state.interpolateAtPosition(state.currentSheetHeight(), it) },
      coveredPosition = coveredPosition,
      depth = depth,
      beneath = beneath,
      levels = pixelLevels,
      open = openProgress,
    )

  /**
   * Pushes the sheet back as the stacked sheets above it do together (see [foldStackPushes]), and
   * dims it by its depth under the topmost open one, crossfading as each opens (see
   * [foldStackDims]). Returns the stacked sheets above it.
   */
  private fun follow(
    participants: List<Stacking>,
    beneathOf: Map<Stacking, List<Stacking>>,
  ): List<Stacking> {
    val above =
      if (isParticipant && stacked) {
        participants.filter { it !== this && it.stacked && it.rank > rank && fillsSameAreaAs(it) }
      } else {
        emptyList()
      }
    // A sheet that is closing is not pushed: the push reads where it rests.
    val resting = restingPosition
    val pushes = above.mapNotNull { other ->
      val beneath = beneathOf[other] ?: return@mapNotNull null
      val depth = beneath.indexOf(this)
      if (depth == -1) null else other.pushOn(depth, beneath.size, resting)
    }
    val push = foldStackPushes(pushes)
    if (push == null) {
      val dim = closingStackDim(lastDimColor, resting, above.map { it.openProgress })
      if (dim == null) lastDimColor = null
      card.setStackDim(dim?.color, dim?.opacity ?: 0f, null, 0f)
      resetPush()
      return above
    }
    // The nearest sheet's dim follows how open it is; deeper ones follow their push (see
    // [stackDimLayers]).
    val dims = foldStackDims(stackDimLayers(pushes))!!
    val over = dims.over
    lastDimColor = if (over != null && over.opacity >= 0.5f) over.color else dims.base.color
    card.setStackDim(dims.base.color, dims.base.opacity, over?.color, over?.opacity ?: 0f)

    val (left, right) = card.cardSidesAt(resting)
    val scale = stackScale(push.inset, right - left)
    val container = state.sheetContainer
    if (scale >= 1f) {
      // Nothing to scale about, so the card moves on its own.
      if (container.scaleX != 1f) {
        container.scaleX = 1f
        container.scaleY = 1f
      }
      card.setStackShift(push.shift)
      return above
    }
    // The container's top is the card's. Scaling about a point above it also moves the top up (or
    // below it, down), by the pivot's distance times how much the scale takes off, so one transform
    // carries both and the translation stays the sheet's position alone.
    card.setStackShift(0f)
    container.pivotX = (left + right) / 2f
    container.pivotY = -push.shift / (1f - scale)
    container.scaleX = scale
    container.scaleY = scale
    return above
  }

  companion object {
    // Every attached sheet. Few enough that each update walks them all.
    private val sheets = mutableListOf<WeakReference<Stacking>>()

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
      val beneathOf = HashMap<Stacking, List<Stacking>>()
      for (sheet in participants) {
        if (sheet.stacked) beneathOf[sheet] = sheet.sheetsBeneath(participants)
      }
      for (sheet in all) {
        val beneath = beneathOf[sheet]
        // A stacked sheet not laid out yet keeps its first guess.
        when {
          !sheet.stacked -> sheet.setDrop(0f)
          beneath != null -> sheet.setDrop(stackDrop(sheet.pixelLevels, beneath.size))
        }
      }
      // How open the sheets beneath each stacked sheet are, which dim the background already.
      val openBeneath = HashMap<Stacking, Float>()
      for (sheet in all) {
        val open = sheet.openProgress
        for (above in sheet.follow(participants, beneathOf)) {
          openBeneath[above] = maxOf(openBeneath[above] ?: 0f, open)
        }
      }
      for (sheet in all) sheet.scrim.paintOpacity = 1f - (openBeneath[sheet] ?: 0f)
    }
  }
}
