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
    // Like React Native content, take the touch down, so a drag reaches the sheet only through
    // onInterceptTouchEvent.
    contentTakesTouches: Boolean = false,
    block: (BottomSheetHostView, RecordingListener) -> Unit,
  ) {
    withDetentSpecs(
      detents.map { mapOf("value" to it, "kind" to "points") },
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
  val positions = mutableListOf<Double>()

  fun clear() {
    indexChanges.clear()
    positions.clear()
  }

  override fun onIndexChange(index: Int) {
    indexChanges.add(index)
  }

  override fun onSettle(index: Int) = Unit

  override fun onPositionChange(position: Double, index: Double) {
    positions.add(position)
  }

  override fun onCloseRequest() = Unit
}
