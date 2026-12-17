package com.swmansion.reactnativebottomsheet

import android.app.Activity
import android.content.Context
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import androidx.core.view.ViewCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlagsForTests
import java.time.Duration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

private const val WIDTH_PX = 1080
private const val HEIGHT_PX = 1920
private const val TOUCH_STEP_MS = 16L

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], shadows = [TestArgumentsShadow::class])
class BottomSheetHostViewReleaseProjectionTest {
  @Before
  fun useLocalReactNativeFeatureFlags() {
    ReactNativeFeatureFlagsForTests.setUp()
  }

  @Test
  fun `a gentle release short of the midpoint reaches the detent it was heading for`() {
    withSheet(listOf(0.0, 300.0, 600.0)) { sheet, listener ->
      sheet.drag(-120f to 240L)

      assertEquals(listOf(2), listener.indexChanges)
    }
  }

  @Test
  fun `a drag that stops before release still resolves on where it stopped`() {
    withSheet(listOf(0.0, 300.0, 600.0)) { sheet, listener ->
      sheet.drag(-120f to 240L, 0f to 300L)

      assertEquals(listOf(1), listener.indexChanges)
    }
  }

  @Test
  fun `a drag up from rest on the largest detent follows with tension and settles back on it`() {
    withSheet(listOf(0.0, 300.0, 600.0), index = 2, contentTakesTouches = true) { sheet, listener ->
      sheet.drag(-400f to 400L, 0f to 300L)

      val highest = listener.positions.max()
      assertTrue("moved past the detent: $highest", highest > 600.0)
      assertTrue("within the overdrag limit: $highest", highest < 600.0 + 110.0)
      assertEquals(listOf(2), listener.indexChanges)
    }
  }

  @Test
  fun `a flick down from past the largest detent moves one detent along`() {
    withSheet(listOf(0.0, 300.0, 600.0), index = 2, contentTakesTouches = true) { sheet, listener ->
      sheet.drag(-400f to 400L, 250f to 112L)

      assertEquals(listOf(1), listener.indexChanges)
    }
  }

  @Test
  fun `catching a settling overdragged sheet continues smoothly without jumping`() {
    withSheet(listOf(0.0, 300.0, 600.0), index = 2, contentTakesTouches = true) { sheet, listener ->
      sheet.drag(-400f to 400L, 0f to 300L)
      val beforeIdle = listener.positions.last()
      // Advance frames until the settle spring has moved partway back toward 600 before catching
      // it.
      advanceFramesUntil { listener.positions.last() <= beforeIdle - 15.0 }
      val caughtAt = listener.positions.last()
      assertTrue(
        "still above the detent when caught (beforeIdle=$beforeIdle, caughtAt=$caughtAt)",
        caughtAt > 610.0 && caughtAt < beforeIdle - 10.0,
      )

      listener.clear()
      sheet.drag(-60f to 160L, 0f to 160L)

      val lowestDuringCatch = listener.positions.min()
      assertTrue(
        "should not teleport downward on catch (caught=$caughtAt, lowest=$lowestDuringCatch)",
        lowestDuringCatch >= caughtAt - 1.0,
      )
      assertTrue(
        "should continue lifting upward (caught=$caughtAt, max=${listener.positions.max()})",
        listener.positions.max() > caughtAt,
      )
    }
  }

  @Test
  fun `catching a sheet lifted past the overdrag limit tracks smoothly without freezing`() {
    withDetentSpecs(
      listOf(
        mapOf("value" to 0.0, "kind" to "points"),
        mapOf("value" to 300.0, "kind" to "points"),
        mapOf("value" to 700.0, "kind" to "points", "programmatic" to true),
      ),
      index = 2,
      contentTakesTouches = true,
    ) { sheet, _, listener ->
      sheet.setIndex(1)
      advanceFramesUntil { listener.positions.lastOrNull()?.let { it < 650.0 } == true }
      val caughtAt = listener.positions.last()
      assertTrue("caught well above 300 + 110 limit: $caughtAt", caughtAt > 500.0)

      listener.clear()
      // Drag downward by 120px from the caught position: must follow smoothly without jumping to
      // 300 + 110 or freezing.
      sheet.drag(120f to 240L, 0f to 240L)

      val highest = listener.positions.max()
      val lowest = listener.positions.min()
      assertTrue(
        "should not jump down to overdrag limit (caught=$caughtAt, highest=$highest)",
        highest >= caughtAt - 20.0,
      )
      assertTrue(
        "should move smoothly downward (caught=$caughtAt, lowest=$lowest)",
        caughtAt - lowest > 80.0 && caughtAt - lowest < 130.0,
      )
    }
  }

  @Test
  fun `a nested scroll upward on a settling lifted sheet does not jump or consume negatively`() {
    withDetentSpecs(
      listOf(
        mapOf("value" to 0.0, "kind" to "points"),
        mapOf("value" to 300.0, "kind" to "points"),
        mapOf("value" to 600.0, "kind" to "points"),
        mapOf("value" to 670.0, "kind" to "points", "programmatic" to true),
      ),
      index = 3,
      contentTakesTouches = true,
    ) { sheet, content, listener ->
      val scrollView = tallScrollView(sheet.context)
      content.addView(scrollView)
      layout(sheet, content)

      sheet.setIndex(2)
      advanceFramesUntil { listener.positions.lastOrNull()?.let { it < 660.0 } == true }
      val caughtAt = listener.positions.last()
      assertTrue("still lifted when scroll begins: $caughtAt", caughtAt > 610.0)

      val x = WIDTH_PX / 2f
      val y = HEIGHT_PX - 100f * sheet.resources.displayMetrics.density
      val down = MotionEvent.obtain(2_000L, 2_000L, MotionEvent.ACTION_DOWN, x, y, 0)
      try {
        sheet.onInterceptTouchEvent(down)
      } finally {
        down.recycle()
      }
      assertTrue(
        sheet.onStartNestedScroll(
          scrollView,
          scrollView,
          ViewCompat.SCROLL_AXIS_VERTICAL,
          ViewCompat.TYPE_TOUCH,
        ),
      )
      sheet.onNestedScrollAccepted(
        scrollView,
        scrollView,
        ViewCompat.SCROLL_AXIS_VERTICAL,
        ViewCompat.TYPE_TOUCH,
      )
      val consumed = IntArray(2)
      sheet.onNestedPreScroll(scrollView, 0, 10, consumed, ViewCompat.TYPE_TOUCH)
      assertEquals(0, consumed[1])
      assertTrue("did not jump down to 600", listener.positions.last() > 610.0)

      sheet.onStopNestedScroll(scrollView, ViewCompat.TYPE_TOUCH)
      shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2))
      assertEquals(600.0, listener.positions.last(), 0.5)
    }
  }

  @Test
  fun `an upward drag on a scrollable at the largest detent is not intercepted`() {
    withDetentSpecs(
      listOf(
        mapOf("value" to 0.0, "kind" to "points"),
        mapOf("value" to 300.0, "kind" to "points"),
        mapOf("value" to 600.0, "kind" to "points"),
      ),
      index = 2,
      contentTakesTouches = true,
    ) { sheet, content, listener ->
      content.addView(tallScrollView(sheet.context))
      layout(sheet, content)

      sheet.drag(-300f to 300L)

      assertTrue("sheet did not move above 600", listener.positions.all { it <= 600.0 })
      assertEquals(emptyList<Int>(), listener.indexChanges)
    }
  }

  @Test
  fun `a full-height top detent does not move on an upward drag`() {
    withSheet(listOf(0.0, HEIGHT_PX.toDouble()), index = 1, contentTakesTouches = true) {
      sheet,
      listener ->
      sheet.drag(-300f to 300L)

      assertTrue("no movement past full height", listener.positions.isEmpty())
      assertEquals(emptyList<Int>(), listener.indexChanges)
    }
  }

  @Test
  fun `a slow downward release while still overdragged stays on the largest detent`() {
    withSheet(listOf(0.0, 560.0, 600.0), index = 2, contentTakesTouches = true) { sheet, listener ->
      // Drag well past 600, then move slowly down (below flick threshold) while still above 600.
      sheet.drag(-400f to 400L, 60f to 240L)

      assertTrue("still overdragged at release", listener.positions.last() > 620.0)
      assertEquals(listOf(2), listener.indexChanges)
    }
  }

  @Test
  fun `an upward flick past the largest detent does not launch upward on release`() {
    withSheet(listOf(0.0, 300.0, 600.0), index = 2, contentTakesTouches = true) { sheet, listener ->
      sheet.drag(-400f to 160L)
      val atRelease = listener.positions.last()

      listener.clear()
      shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2))

      val peakAfterRelease = listener.positions.max()
      assertTrue(
        "release overshoot should be minimal (release=$atRelease, peak=$peakAfterRelease)",
        peakAfterRelease - atRelease < 2.0,
      )
    }
  }

  @Test
  fun `a draggable zero after a programmatic zero still needs confirmation`() {
    withSheet(listOf(0.0, 0.0, 400.0), index = 2, firstProgrammatic = true) { sheet, listener ->
      sheet.hasCloseRequestHandler = true
      sheet.drag(260f * sheet.resources.displayMetrics.density to 320L)
      assertEquals(emptyList<Int>(), listener.indexChanges)
      assertEquals(1, listener.requests)
    }
  }

  @Test
  fun `reversing a nested pull unwinds resistance even when expansion belongs to the child`() {
    for (expand in listOf(0, 1)) {
      withSheet(listOf(0.0, 300.0, 600.0)) { sheet, listener ->
        sheet.nestedPull(expand, reverse = 60, velocity = 0f)
        assertEquals(0, listener.requests)
        assertEquals(emptyList<Int>(), listener.indexChanges)
      }
    }
  }

  @Test
  fun `a fling back into the list cancels the attempt before nested stop`() {
    withSheet(listOf(0.0, 300.0, 600.0)) { sheet, listener ->
      sheet.nestedPull(expand = 1, reverse = 0, velocity = 800f)
      assertEquals(0, listener.requests)
      assertEquals(emptyList<Int>(), listener.indexChanges)
    }
  }

  @Test
  fun `nested stop and pre-fling report a deliberate pull only once`() {
    for (velocity in listOf(0f, -800f)) {
      withSheet(listOf(0.0, 300.0, 600.0)) { sheet, listener ->
        sheet.nestedPull(expand = 1, reverse = 0, velocity = velocity)
        assertEquals(1, listener.requests)
        assertEquals(emptyList<Int>(), listener.indexChanges)
      }
    }
  }

  private fun BottomSheetHostView.nestedPull(expand: Int, reverse: Int, velocity: Float) {
    scrollCollapseCoordination = 2
    scrollExpandCoordination = expand
    hasCloseRequestHandler = true
    val child = requireNotNull(getSheetChildAt(0))
    val type = ViewCompat.TYPE_TOUCH
    val density = resources.displayMetrics.density
    val x = WIDTH_PX / 2f
    val y = HEIGHT_PX - 100f * density
    child.isClickable = true
    dispatch(1000L, 1000L, MotionEvent.ACTION_DOWN, x, y)
    onNestedScrollAccepted(child, child, ViewCompat.SCROLL_AXIS_VERTICAL, type)
    onNestedPreScroll(child, 0, (-100 * density).toInt(), IntArray(2), type)
    if (reverse > 0) {
      val consumed = IntArray(2)
      val dy = (reverse * density).toInt()
      onNestedPreScroll(child, 0, dy, consumed, type)
      assertEquals(dy, consumed[1])
    }
    if (velocity != 0f) {
      val intercepted = onNestedPreFling(child, 0f, velocity * density)
      if (velocity > 0) assertFalse(intercepted)
    }
    dispatch(1000L, 1300L, MotionEvent.ACTION_UP, x, y)
    onStopNestedScroll(child, type)
  }

  @Test
  fun `a guarded sheet rubber-bands equally in both directions in one drag`() {
    withSheet(listOf(0.0, 400.0), index = 1) { sheet, listener ->
      sheet.hasCloseRequestHandler = true
      val distance = 160f * sheet.resources.displayMetrics.density
      // The first move establishes the pan origin. Measure equal travel from that point.
      sheet.drag(0f to TOUCH_STEP_MS, -distance to 320L, 2 * distance to 640L, 0f to 300L)
      val lift = listener.positions.max() - 400.0
      val drop = 400.0 - listener.positions.min()
      assertTrue(lift > 0)
      assertEquals(lift, drop, 0.1)
      assertEquals(1, listener.requests)
      assertEquals(emptyList<Int>(), listener.indexChanges)
    }
  }

  @Test
  fun `only a fresh flick qualifies a short pull for dismissal`() {
    fun check(hold: Long, extra: Float, expected: Int) {
      withSheet(listOf(0.0, 400.0), index = 1, contentTakesTouches = true) { sheet, listener ->
        sheet.hasCloseRequestHandler = true
        sheet.pull(5, hold, extra)
        assertEquals("hold=$hold extra=$extra", expected, listener.requests)
        assertTrue(listener.indexChanges.all { it == 1 })
      }
    }

    check(16L, 0f, 1)
    check(800L, 0f, 0)
    check(16L, -20f, 0)
    check(16L, -35f, 0)
    check(800L, -35f, 0)
  }

  @Test
  fun `resize discards the old pull and keeps the sheet visible`() {
    withSheet(listOf(0.0, 240.0, 600.0), contentTakesTouches = true) { sheet, listener ->
      sheet.hasCloseRequestHandler = true
      sheet.pull(8) { sheet.layout(0, 0, WIDTH_PX, HEIGHT_PX - 400) }
      assertTrue(listener.positions.min() > 0.5)
      assertEquals(240.0, listener.positions.last(), 0.01)
      assertEquals(0, listener.requests)
    }
  }

  @Test
  fun `returning to the original index does not reactivate an old drag`() {
    withSheet(listOf(0.0, 240.0, 600.0), contentTakesTouches = true) { sheet, listener ->
      sheet.hasCloseRequestHandler = true
      sheet.pull(8) {
        sheet.setIndex(2)
        sheet.setIndex(1)
      }
      assertEquals(0, listener.requests)
      shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1))
      assertEquals(240.0, listener.positions.last(), 0.01)
      sheet.pull(8)
      assertEquals(1, listener.requests)
    }
  }

  private fun BottomSheetHostView.pull(
    steps: Int,
    hold: Long = TOUCH_STEP_MS,
    extra: Float = 0f,
    beforeRelease: (() -> Unit)? = null,
  ) {
    // Robolectric's pooled VelocityTracker retains coordinates from earlier synthetic gestures.
    val downTime = 10_000L
    val density = resources.displayMetrics.density
    fun touch(time: Long, action: Int, dy: Float) {
      dispatch(downTime, time, action, 450f, HEIGHT_PX - (200f - dy) * density)
    }
    touch(downTime, MotionEvent.ACTION_DOWN, 0f)
    for (i in 1..steps) touch(downTime + i * TOUCH_STEP_MS, MotionEvent.ACTION_MOVE, 16f * i)
    var time = downTime + steps * TOUCH_STEP_MS
    var y = 16f * steps
    if (beforeRelease != null) {
      beforeRelease()
      time += TOUCH_STEP_MS
      y += 12f
      touch(time, MotionEvent.ACTION_MOVE, y)
    }
    touch(time + hold, MotionEvent.ACTION_UP, y + extra)
  }

  @Test
  fun `a fast release below a short detent stays visible throughout the spring`() {
    for (duration in listOf(0.45f, 1f)) {
      withSheet(listOf(0.0, 20.0, 800.0), index = 2, contentTakesTouches = true) { sheet, listener ->
        sheet.hasCloseRequestHandler = true
        sheet.scrollCollapseCoordination = 2
        sheet.settleDuration = duration
        val child = requireNotNull(sheet.getSheetChildAt(0))
        val density = sheet.resources.displayMetrics.density
        val type = ViewCompat.TYPE_TOUCH
        sheet.dispatch(1000L, 1000L, MotionEvent.ACTION_DOWN, 500f, HEIGHT_PX - 795f * density)
        sheet.onNestedScrollAccepted(child, child, ViewCompat.SCROLL_AXIS_VERTICAL, type)
        sheet.onNestedPreScroll(child, 0, (-781f * density).toInt(), IntArray(2), type)
        assertTrue(sheet.onNestedPreFling(child, 0f, -7500f * density))
        sheet.dispatch(1000L, 1200L, MotionEvent.ACTION_UP, 500f, HEIGHT_PX - 14f * density)
        sheet.onStopNestedScroll(child, type)
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2))
        assertTrue(listener.positions.min() > 0.5)
        assertEquals(800.0, listener.positions.last(), 0.01)
        assertEquals(0, listener.requests)
      }
    }
  }

  @Test
  fun `a pull handed off by a real scroll view prompts once unless reversed`() {
    for (reverse in listOf(false, true)) {
      val detents = listOf(0.0, 400.0).map { mapOf("kind" to "points", "value" to it) }
      withDetentSpecs(detents, index = 1, contentTakesTouches = true) { sheet, content, listener ->
        sheet.hasCloseRequestHandler = true
        sheet.scrollCollapseCoordination = 2
        sheet.scrollExpandCoordination = 2
        val list = tallScrollView(sheet.context)
        list.getChildAt(0).isClickable = true
        content.addView(list)
        layout(sheet, content)
        content.layout(0, 0, WIDTH_PX, HEIGHT_PX)
        list.layout(0, 0, WIDTH_PX, HEIGHT_PX)
        sheet.layout(0, 0, WIDTH_PX, HEIGHT_PX)
        val density = sheet.resources.displayMetrics.density
        fun touch(step: Int, action: Int, dy: Float) {
          val y = HEIGHT_PX - (250f - dy) * density
          sheet.dispatch(1000L, 1000L + step * TOUCH_STEP_MS, action, 150f, y)
        }
        touch(0, MotionEvent.ACTION_DOWN, 0f)
        assertTrue(list.hasNestedScrollingParent())
        for (i in 1..10) touch(i, MotionEvent.ACTION_MOVE, 16f * i)
        if (reverse) touch(11, MotionEvent.ACTION_MOVE, 110f)
        touch(12, MotionEvent.ACTION_UP, if (reverse) 110f else 160f)
        assertTrue(listener.positions.min() < 400.0)
        assertEquals(if (reverse) 0 else 1, listener.requests)
        assertTrue(listener.indexChanges.isEmpty())
      }
    }
  }

  // Presses 100dp above the bottom edge, then moves through (distance px, duration ms) segments
  // and lifts where the last one ends.
  private fun BottomSheetHostView.drag(vararg segments: Pair<Float, Long>) {
    val x = WIDTH_PX / 2f
    var y = HEIGHT_PX - 100f * resources.displayMetrics.density
    val downTime = 1_000L
    var time = downTime
    dispatch(downTime, time, MotionEvent.ACTION_DOWN, x, y)
    for ((distance, duration) in segments) {
      val steps = (duration / TOUCH_STEP_MS).toInt()
      repeat(steps) {
        y += distance / steps
        time += TOUCH_STEP_MS
        dispatch(downTime, time, MotionEvent.ACTION_MOVE, x, y)
      }
    }
    dispatch(downTime, time + TOUCH_STEP_MS, MotionEvent.ACTION_UP, x, y)
  }

  private fun BottomSheetHostView.dispatch(
    downTime: Long,
    time: Long,
    action: Int,
    x: Float,
    y: Float,
  ) {
    val event = MotionEvent.obtain(downTime, time, action, x, y, 0)
    try {
      dispatchTouchEvent(event)
    } finally {
      event.recycle()
    }
  }

  private fun withSheet(
    detents: List<Double>,
    index: Int = if (detents.size > 2) 1 else 0,
    firstProgrammatic: Boolean = false,
    // Like React Native content, take the touch down, so a drag reaches the sheet only through
    // onInterceptTouchEvent.
    contentTakesTouches: Boolean = false,
    block: (BottomSheetHostView, RecordingListener) -> Unit,
  ) {
    withDetentSpecs(
      detents.mapIndexed { i, value ->
        mapOf("value" to value, "kind" to "points", "programmatic" to (firstProgrammatic && i == 0))
      },
      index = index,
      contentTakesTouches = contentTakesTouches,
    ) { sheet, _, listener ->
      block(sheet, listener)
    }
  }

  private fun withDetentSpecs(
    detents: List<Map<String, Any>>,
    index: Int,
    contentTakesTouches: Boolean = false,
    block: (BottomSheetHostView, FrameLayout, RecordingListener) -> Unit,
  ) {
    val controller = Robolectric.buildActivity(Activity::class.java).setup()
    val activity = controller.get()
    val sheet = BottomSheetHostView(activity)
    val listener = RecordingListener()
    try {
      sheet.animateIn = false
      sheet.setDetents(detents)
      sheet.setIndex(index)
      val content = FrameLayout(activity).apply { isClickable = contentTakesTouches }
      sheet.addSheetChild(content, 0)
      activity.setContentView(sheet, ViewGroup.LayoutParams(WIDTH_PX, HEIGHT_PX))
      layout(sheet, content)
      sheet.listener = listener
      listener.clear()
      block(sheet, content, listener)
    } finally {
      sheet.destroy()
      // Drain the cancelled spring's frame before Robolectric resets the looper, or a later test's
      // spring can wait forever for the discarded callback.
      shadowOf(Looper.getMainLooper()).idle()
      controller.close()
    }
  }

  private fun advanceFramesUntil(maxTasks: Int = 30, predicate: () -> Boolean) {
    val looper = shadowOf(Looper.getMainLooper())
    repeat(maxTasks) {
      if (predicate()) return
      looper.runOneTask()
    }
  }

  private fun tallScrollView(context: Context): ScrollView =
    ScrollView(context).apply {
      layoutParams =
        ViewGroup.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT,
        )
      addView(
        LinearLayout(context).apply {
          orientation = LinearLayout.VERTICAL
          addView(View(context), ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 5000))
        },
        ViewGroup.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.WRAP_CONTENT,
        ),
      )
    }

  private fun layout(sheet: BottomSheetHostView, content: FrameLayout) {
    content.measure(
      View.MeasureSpec.makeMeasureSpec(WIDTH_PX, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(HEIGHT_PX, View.MeasureSpec.EXACTLY),
    )
    sheet.measure(
      View.MeasureSpec.makeMeasureSpec(WIDTH_PX, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(HEIGHT_PX, View.MeasureSpec.EXACTLY),
    )
    sheet.layout(0, 0, WIDTH_PX, HEIGHT_PX)
    shadowOf(Looper.getMainLooper()).idle()
  }
}

private class RecordingListener : BottomSheetViewListener {
  val indexChanges = mutableListOf<Int>()
  var requests = 0
  val positions = mutableListOf<Double>()

  fun clear() {
    indexChanges.clear()
    positions.clear()
    requests = 0
  }

  override fun onIndexChange(index: Int) {
    indexChanges.add(index)
  }

  override fun onSettle(index: Int) = Unit

  override fun onPositionChange(position: Double, index: Double) {
    positions.add(position)
  }

  override fun onCloseRequest() {
    requests++
  }
}
