package com.swmansion.reactnativebottomsheet

import android.app.Activity
import android.content.Context
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlagsForTests
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

private const val WIDTH_PX = 1080
private const val HEIGHT_PX = 1920

// With initial coordination at the largest detent, the scroll position as the touch lands picks
// who takes a downward drag. Android's own scroll views stop the sheet from intercepting once
// they scroll, but not every scrollable does, so the sheet must not change the owner itself when
// the content reaches its start mid-drag.
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], shadows = [TestArgumentsShadow::class])
class BottomSheetHostViewScrollOwnershipTest {
  @Before
  fun useLocalReactNativeFeatureFlags() {
    ReactNativeFeatureFlagsForTests.setUp()
  }

  @Test
  fun `a scrollable scrolled at touch-down keeps a downward drag after reaching its start`() {
    withScrollable { sheet, scrollable ->
      scrollable.scrollOffset = 40
      sheet.touchDown()

      assertEquals(listOf(false), sheet.interceptsMoves(60f))
      scrollable.scrollOffset = 0
      assertEquals(listOf(false, false), sheet.interceptsMoves(120f, 180f))
    }
  }

  @Test
  fun `a scrollable at its start at touch-down leaves a downward drag to the sheet`() {
    withScrollable { sheet, _ ->
      sheet.touchDown()

      assertEquals(listOf(true), sheet.interceptsMoves(60f))
    }
  }

  @Test
  fun `a scrollable that moves off its start before the drag begins does not change the owner`() {
    withScrollable { sheet, scrollable ->
      sheet.touchDown()
      scrollable.scrollOffset = 40

      assertEquals(listOf(true), sheet.interceptsMoves(60f))
    }
  }

  @Test
  fun `the next touch reads the scroll position again`() {
    withScrollable { sheet, scrollable ->
      scrollable.scrollOffset = 40
      sheet.touchDown()
      assertEquals(listOf(false), sheet.interceptsMoves(60f))
      sheet.intercepts(MotionEvent.ACTION_UP, dy = 60f)

      scrollable.scrollOffset = 0
      sheet.touchDown()

      assertEquals(listOf(true), sheet.interceptsMoves(60f))
    }
  }

  private fun BottomSheetHostView.touchDown() {
    intercepts(MotionEvent.ACTION_DOWN, dy = 0f)
  }

  /** Whether the sheet intercepts each move; offsets are in px from touch-down. */
  private fun BottomSheetHostView.interceptsMoves(vararg dys: Float) = dys.map {
    intercepts(MotionEvent.ACTION_MOVE, dy = it)
  }

  // The touch lands 100dp above the bottom edge, inside the scrollable.
  private fun BottomSheetHostView.intercepts(action: Int, dy: Float): Boolean {
    val x = WIDTH_PX / 2f
    val y = HEIGHT_PX - 100f * resources.displayMetrics.density + dy
    val event = MotionEvent.obtain(1_000L, 1_000L, action, x, y, 0)
    return try {
      onInterceptTouchEvent(event)
    } finally {
      event.recycle()
    }
  }

  /**
   * A scrollable the sheet only knows through [View.canScrollVertically]. Unlike a ScrollView, it
   * never asks its parents to stop intercepting.
   */
  private class TestScrollable(context: Context) : View(context) {
    val scrollRange = 1000
    var scrollOffset = 0

    override fun canScrollVertically(direction: Int): Boolean =
      if (direction < 0) scrollOffset > 0 else scrollOffset < scrollRange
  }

  private fun withScrollable(block: (BottomSheetHostView, TestScrollable) -> Unit) {
    val controller = Robolectric.buildActivity(Activity::class.java).setup()
    val activity = controller.get()
    val sheet = BottomSheetHostView(activity)
    try {
      sheet.animateIn = false
      sheet.scrollExpandCoordination = 1
      sheet.scrollCollapseCoordination = 1
      sheet.setDetents(listOf(points(0.0), points(300.0), points(600.0)))
      sheet.setIndex(2)
      // Stands in for the Fabric-measured content wrapper; the host places it.
      val content = FrameLayout(activity)
      val scrollable = TestScrollable(activity)
      content.addView(scrollable)
      sheet.addSheetChild(content, 0)
      activity.setContentView(sheet, ViewGroup.LayoutParams(WIDTH_PX, HEIGHT_PX))
      layout(sheet, content)
      block(sheet, scrollable)
    } finally {
      sheet.destroy()
      shadowOf(Looper.getMainLooper()).idle()
      controller.close()
    }
  }

  private fun layout(sheet: BottomSheetHostView, content: View) {
    val density = sheet.resources.displayMetrics.density
    content.measure(
      View.MeasureSpec.makeMeasureSpec(WIDTH_PX, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec((600 * density).toInt(), View.MeasureSpec.EXACTLY),
    )
    sheet.measure(
      View.MeasureSpec.makeMeasureSpec(WIDTH_PX, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(HEIGHT_PX, View.MeasureSpec.EXACTLY),
    )
    sheet.layout(0, 0, WIDTH_PX, HEIGHT_PX)
    shadowOf(Looper.getMainLooper()).idle()
  }

  private fun points(value: Double): Map<String, Any> = mapOf("value" to value, "kind" to "points")
}
