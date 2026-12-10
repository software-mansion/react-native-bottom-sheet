package com.swmansion.reactnativebottomsheet.host

import android.content.Context
import android.os.Build
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import com.facebook.react.uimanager.RootView
import kotlin.math.abs
import kotlin.math.min

/** The touch stream: scrim presses, the sheet's own drags, and the takeover from children. */
internal class Gestures(
  private val state: SheetState,
  private val card: Card,
  private val scrim: Scrim,
  private val snapping: Snapping,
  private val scrollCoordination: ScrollCoordination,
) {
  private var velocityTracker: VelocityTracker? = null
  private val touchSlop = ViewConfiguration.get(state.hostView.context).scaledTouchSlop

  // Touch tracking
  private var lastTouchY = 0f
  private var activePointerId = MotionEvent.INVALID_POINTER_ID
  private var scrimPressed = false
  private var scrimTouchActive = false

  // How far the drag has gone past the largest detent, before tension.
  private var overdrag = 0f

  fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      scrollCoordination.clearNestedScrollState()
    }
    if (event.actionMasked == MotionEvent.ACTION_DOWN && !card.cardContains(event.x, event.y)) {
      if (scrim.isScrimVisible()) {
        state.initialTouchX = event.x
        state.initialTouchY = event.y
        lastTouchY = event.y
        activePointerId = event.getPointerId(0)
        scrimPressed = true
        scrimTouchActive = true
        // Interception alone does not cancel RNGH handlers on views beneath the scrim:
        // their recognizers run at an ancestor, which must also yield the touch stream.
        announceGestureTakeover(event)
        return true
      }
      return false
    }

    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        state.initialTouchX = event.x
        state.initialTouchY = event.y
        lastTouchY = event.y
        activePointerId = event.getPointerId(0)
        scrollCoordination.findScrollableHitAtTouch()?.view?.let(state.scrollIndicators::register)
        scrollCoordination.nestedTouchTarget =
          if (scrollCoordination.hasAnyHandoffCoordination)
            scrollCoordination.prepareNestedScrollableAtTouch()
          else null
        scrollCoordination.nestedTouchInverted =
          scrollCoordination.nestedTouchTarget?.let(scrollCoordination::isViewInverted) == true
        scrollCoordination.nestedScrollInProgress = false
        scrollCoordination.nestedSheetMoved = false
        scrollCoordination.nestedPanSettled = false
      }
      MotionEvent.ACTION_MOVE -> {
        if (activePointerId == MotionEvent.INVALID_POINTER_ID) return false
        val pointerIndex = event.findPointerIndex(activePointerId)
        if (pointerIndex < 0) return false
        val x = event.getX(pointerIndex)
        val y = event.getY(pointerIndex)
        val dx = x - state.initialTouchX
        val dy = y - state.initialTouchY

        val dragRange = snapping.draggableRange(state.targetIndex)
        if (abs(dy) > touchSlop && dragRange.start < dragRange.endInclusive) {
          // A vertical scrollable intercepts any move past the slop whatever
          // its sideways component, so a shallow diagonal left to it would
          // scroll content the sheet owns at this detent. Inside one, the
          // sheet applies the same rule. Elsewhere, and where a horizontal
          // scroller lies on the touched path, a sideways move stays with
          // whatever owns it.
          val touchedHit = scrollCoordination.findScrollableHitAtTouch()
          val claimsSideways = touchedHit != null && !touchedHit.throughHorizontalScroller
          if (!claimsSideways && abs(dy) <= abs(dx)) return false

          // Outside a scrollable, the sheet rubber-bands up past its largest detent.
          val canMoveSheet =
            if (dy < 0) {
              state.sheetContainer.translationY >
                (if (touchedHit == null) 0f else dragRange.start) + 1f
            } else {
              state.sheetContainer.translationY < dragRange.endInclusive - 1f
            }
          if (!canMoveSheet) return false

          if (touchedHit != null) {
            val level = scrollCoordination.coordinationLevel(expanding = dy < 0)
            if (level == ScrollCoordinationLevel.NONE) return false

            // A supported nested-scrolling child keeps the touch stream for a
            // handoff direction. Initial-only—and unsupported handoff—use the
            // original touch-down owner selection below.
            if (
              level == ScrollCoordinationLevel.HANDOFF &&
                scrollCoordination.nestedTouchTarget != null
            ) {
              return false
            }
          }
          if (touchedHit == null || !snapping.isAtMaxDragCandidate(state.targetIndex)) {
            lastTouchY = y
            announceGestureTakeover(event)
            return true
          }
          if (dy > 0 && scrollCoordination.isScrollViewAtTop()) {
            lastTouchY = y
            announceGestureTakeover(event)
            return true
          }
        }
      }
      MotionEvent.ACTION_UP,
      MotionEvent.ACTION_CANCEL -> {
        state.initialTouchX = 0f
        state.initialTouchY = 0f
        activePointerId = MotionEvent.INVALID_POINTER_ID
        scrimPressed = false
        scrimTouchActive = false
        if (!scrollCoordination.nestedScrollInProgress) {
          scrollCoordination.clearNestedScrollState()
        }
      }
    }
    return false
  }

  fun onTouchEvent(event: MotionEvent): Boolean? {
    if (scrimTouchActive) {
      when (event.actionMasked) {
        MotionEvent.ACTION_MOVE -> {
          if (
            card.cardContains(event.x, event.y) || abs(event.y - state.initialTouchY) > touchSlop
          ) {
            scrimPressed = false
          }
          return true
        }
        MotionEvent.ACTION_UP -> {
          val shouldDismiss = scrimPressed
          scrimPressed = false
          scrimTouchActive = false
          activePointerId = MotionEvent.INVALID_POINTER_ID
          if (shouldDismiss) snapping.requestClose()
          return true
        }
        MotionEvent.ACTION_CANCEL -> {
          scrimPressed = false
          scrimTouchActive = false
          activePointerId = MotionEvent.INVALID_POINTER_ID
          return true
        }
        MotionEvent.ACTION_POINTER_UP -> {
          return true
        }
      }
    }

    when (event.actionMasked) {
      MotionEvent.ACTION_MOVE -> {
        if (!state.isPanning) beginPan(event)
        val pointerIndex = event.findPointerIndex(activePointerId)
        if (pointerIndex < 0) return true
        val y = event.getY(pointerIndex)
        velocityTracker?.addMovement(event)
        val dy = y - lastTouchY
        lastTouchY = y

        val dragRange = state.activeDragRange ?: snapping.draggableRange(state.panStartingIndex)
        // Past the largest detent the sheet follows with tension and settles back on release.
        val rawTy =
          (if (overdrag > 0f) dragRange.start - overdrag else state.sheetContainer.translationY) +
            dy
        overdrag = (dragRange.start - rawTy).coerceAtLeast(0f)
        val newTy =
          if (overdrag > 0f) {
            dragRange.start -
              rubberBand(overdrag, min(OVERDRAG_LIMIT_DP * state.density, dragRange.start))
          } else {
            rawTy.coerceAtMost(dragRange.endInclusive)
          }
        state.sheetContainer.translationY = newTy
        snapping.emitPosition()
        return true
      }
      MotionEvent.ACTION_UP,
      MotionEvent.ACTION_CANCEL -> {
        state.isPanning = false
        overdrag = 0f
        activePointerId = MotionEvent.INVALID_POINTER_ID
        val velocity =
          velocityTracker?.let { tracker ->
            tracker.computeCurrentVelocity(1000)
            val v = tracker.yVelocity
            tracker.recycle()
            v
          } ?: 0f
        velocityTracker = null
        snapping.settleActivePan(velocity)
        return true
      }
      MotionEvent.ACTION_POINTER_UP -> {
        val actionIndex = event.actionIndex
        if (event.getPointerId(actionIndex) == activePointerId) {
          val newPointerIndex = if (actionIndex == 0) 1 else 0
          activePointerId = event.getPointerId(newPointerIndex)
          lastTouchY = event.getY(newPointerIndex)
          velocityTracker?.clear()
        }
        return true
      }
    }
    return null
  }

  private fun beginPan(event: MotionEvent) {
    state.isPanning = true
    state.endEditing()
    // The user takes control: drop any index retained from props.
    state.pendingIndex = null
    state.reanchorScrimOpacity = null
    state.panStartingIndex = state.targetIndex
    state.activeAnimation?.let {
      it.cancel()
      state.activeAnimation = null
    }
    val dragDetentSpecs = state.detentSpecs.toList()
    state.activeDragDetentSpecs = dragDetentSpecs
    val dragRange = snapping.snapshotDraggableRange(state.targetIndex, dragDetentSpecs)
    // If the pan caught a settling overdragged sheet, seed `overdrag` from the inverse curve while
    // inside the band so the first move continues smoothly. A sheet caught far above `start` (e.g.
    // returning from a taller programmatic detent) anchors its top where caught instead of
    // inverting near the asymptote.
    val currentTy = state.sheetContainer.translationY
    val initialLift = (dragRange.start - currentTy).coerceAtLeast(0f)
    val limit = min(OVERDRAG_LIMIT_DP * state.density, dragRange.start)
    if (initialLift > 0f && initialLift < 0.9f * limit) {
      overdrag = inverseRubberBand(initialLift, limit)
      state.activeDragRange = dragRange
    } else if (initialLift > 0f) {
      overdrag = 0f
      state.activeDragRange = min(dragRange.start, currentTy)..dragRange.endInclusive
    } else {
      overdrag = 0f
      state.activeDragRange = dragRange
    }
    activePointerId = event.getPointerId(0)
    lastTouchY = event.y
    velocityTracker?.recycle()
    velocityTracker = VelocityTracker.obtain()
    velocityTracker?.addMovement(event)
  }

  // Announce to ancestors that the sheet is taking over the touch stream. The
  // press "decider" for any child lives above us, so both signals travel up:
  //   - onChildStartedNativeGesture cancels React Native's own JS touch
  //     pipeline (JSTouchDispatcher), covering Pressable/Touchable.
  //   - requestDisallowInterceptTouchEvent(true) is the standard Android
  //     handshake honored by ancestor gesture systems such as
  //     react-native-gesture-handler's orchestrator, which would otherwise
  //     still recognize a tap on a native button mid-drag. The flag is cleared
  //     automatically on the next ACTION_DOWN.
  private fun announceGestureTakeover(event: MotionEvent) {
    notifyNativeGestureStarted(event)
    state.hostView.requestDisallowInterceptTouchEvent(true)
  }

  private fun notifyNativeGestureStarted(event: MotionEvent) {
    findReactRootView()?.onChildStartedNativeGesture(state.hostView, event)
  }

  private fun findReactRootView(): RootView? {
    var current: View = state.hostView
    while (true) {
      if (current is RootView) return current
      current = current.parent as? View ?: return null
    }
  }

  fun releaseVelocityTracker() {
    velocityTracker?.recycle()
    velocityTracker = null
  }

  fun clearTouchState() {
    state.initialTouchY = 0f
    state.initialTouchX = 0f
    lastTouchY = 0f
    overdrag = 0f
    activePointerId = MotionEvent.INVALID_POINTER_ID
    scrimPressed = false
    scrimTouchActive = false
  }
}

// UIScrollView's rubber band: the share of the drag the sheet follows at first.
private const val RUBBER_BAND_COEFFICIENT = 0.55f

/**
 * Hides the keyboard and clears focus when a field inside the sheet has it, as UIKit's
 * `endEditing(true)` on the sheet container does when a drag begins. A field outside the sheet
 * keeps its keyboard. Clearing focus as well lets a React Native `TextInput` report `onBlur`.
 */
internal fun SheetState.endEditing() {
  val focused = sheetContainer.findFocus() ?: return
  val inputMethodManager =
    hostView.context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
  inputMethodManager.hideSoftInputFromWindow(focused.windowToken, 0)
  // Through API 28, clearing focus in touch mode can refocus the window's first focusable view,
  // which can be another field. Block descendants for the call, as React Native's `TextInput` does.
  val root = focused.rootView as? ViewGroup
  if (Build.VERSION.SDK_INT > Build.VERSION_CODES.P || !focused.isInTouchMode || root == null) {
    focused.clearFocus()
    return
  }
  val descendantFocusability = root.descendantFocusability
  root.descendantFocusability = ViewGroup.FOCUS_BLOCK_DESCENDANTS
  try {
    focused.clearFocus()
  } finally {
    root.descendantFocusability = descendantFocusability
  }
}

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
