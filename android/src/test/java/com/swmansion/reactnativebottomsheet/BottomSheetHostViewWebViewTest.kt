package com.swmansion.reactnativebottomsheet

import android.app.Activity
import android.content.Context
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.ScrollView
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

private const val PREVIEW = 1
private const val LARGEST = 2

// A scroll view takes vertical drags away from a WebView inside it, such as an ad banner in a
// list, so the sheet has to coordinate with the scroll view and not with the page.
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], shadows = [TestArgumentsShadow::class])
class BottomSheetHostViewWebViewTest {
  @Before
  fun useLocalReactNativeFeatureFlags() {
    ReactNativeFeatureFlagsForTests.setUp()
  }

  @Test
  fun `a scrolled list keeps a downward drag from a web view in it`() {
    withWebViewInList(LARGEST) { sheet, webView ->
      webView.list.scrollOffset = 40
      sheet.touchDown()

      assertEquals(listOf(false), sheet.interceptsMoves(60f))
    }
  }

  @Test
  fun `a list at its start leaves a downward drag from a web view in it to the sheet`() {
    withWebViewInList(LARGEST) { sheet, _ ->
      sheet.touchDown()

      assertEquals(listOf(true), sheet.interceptsMoves(60f))
    }
  }

  @Test
  fun `the scroll offset of a web view in a list does not matter`() {
    withWebViewInList(LARGEST) { sheet, webView ->
      webView.documentScrollOffset = 40
      sheet.touchDown()

      assertEquals(listOf(true), sheet.interceptsMoves(60f))
    }
  }

  @Test
  fun `a web view in a list leaves a handoff drag to the list`() {
    withWebViewInList(PREVIEW) { sheet, _ ->
      sheet.scrollExpandCoordination = 2
      sheet.touchDown()

      assertEquals(listOf(false), sheet.interceptsMoves(-60f))
    }
  }

  private fun BottomSheetHostView.touchDown() {
    intercepts(MotionEvent.ACTION_DOWN, dx = 0f, dy = 0f)
  }

  /** Whether the sheet intercepts each move; offsets are in px from touch-down. */
  private fun BottomSheetHostView.interceptsMoves(vararg dys: Float) = dys.map {
    intercepts(MotionEvent.ACTION_MOVE, dx = 0f, dy = it)
  }

  // The touch lands 100dp above the bottom edge, inside the page at every open detent.
  private fun BottomSheetHostView.intercepts(action: Int, dx: Float, dy: Float): Boolean {
    val x = WIDTH_PX / 2f + dx
    val y = HEIGHT_PX - 100f * resources.displayMetrics.density + dy
    val event = MotionEvent.obtain(1_000L, 1_000L, action, x, y, 0)
    return try {
      onInterceptTouchEvent(event)
    } finally {
      event.recycle()
    }
  }

  /** Robolectric's WebView has no page, so the document's scrolling is set by hand. */
  private class TestWebView(context: Context) : WebView(context) {
    var documentScrollRange = 0
    var documentScrollOffset = 0

    override fun canScrollVertically(direction: Int): Boolean =
      if (direction < 0) documentScrollOffset > 0 else documentScrollOffset < documentScrollRange
  }

  /** Stands in for the content around the web view; a plain container until it has a range. */
  private class TestList(context: Context) : ScrollView(context) {
    var scrollRange = 0
    var scrollOffset = 0

    override fun canScrollVertically(direction: Int): Boolean =
      if (direction < 0) scrollOffset > 0 else scrollOffset < scrollRange
  }

  private val WebView.list
    get() = parent as TestList

  /** Both can scroll, but Android gives vertical drags to the list, as with an ad banner in it. */
  private fun withWebViewInList(index: Int, block: (BottomSheetHostView, TestWebView) -> Unit) =
    withWebView(index) { sheet, webView ->
      webView.documentScrollRange = 1000
      webView.list.scrollRange = 1000
      block(sheet, webView)
    }

  private fun withWebView(index: Int, block: (BottomSheetHostView, TestWebView) -> Unit) {
    val controller = Robolectric.buildActivity(Activity::class.java).setup()
    val activity = controller.get()
    val sheet = BottomSheetHostView(activity)
    try {
      sheet.animateIn = false
      sheet.setDetents(listOf(points(0.0), points(300.0), points(600.0)))
      sheet.setIndex(index)
      // Stands in for the Fabric-measured content wrapper; the host places it.
      val content = TestList(activity)
      val webView = TestWebView(activity)
      content.addView(webView)
      sheet.addSheetChild(content, 0)
      activity.setContentView(sheet, ViewGroup.LayoutParams(WIDTH_PX, HEIGHT_PX))
      layout(sheet, content)
      // Robolectric's WebView ignores the frame its parent's layout assigns.
      webView.right = content.width
      webView.bottom = content.height
      block(sheet, webView)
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
