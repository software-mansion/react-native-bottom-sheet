package com.swmansion.reactnativebottomsheet

import android.app.Activity
import android.content.Context
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import androidx.core.view.ViewCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlagsForTests
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

private const val WIDTH_PX = 1080
private const val HEIGHT_PX = 1920
private const val DOWN_TIME = 1_000L

// Like UIKit's `endEditing(true)` on the sheet container when the sheet's pan
// begins, a drag the sheet takes hides the keyboard and clears focus from a
// field inside it. Before API 28, clearing focus in touch mode refocuses the
// window's first focusable view, here the field behind the sheet; API 28 does
// so only for apps that target an earlier API. These run on both sides of that
// change.
@RunWith(AndroidJUnit4::class)
@Config(sdk = [27, 35], shadows = [TestArgumentsShadow::class])
class BottomSheetHostViewEndEditingTest {
  @Before
  fun useLocalReactNativeFeatureFlags() {
    ReactNativeFeatureFlagsForTests.setUp()
  }

  @Test
  fun `a drag on the sheet clears focus from a field inside it`() {
    for (dy in listOf(-60f, 60f)) {
      withSheet { sheet, content, _ ->
        val field = EditText(sheet.context)
        content.addView(
          LinearLayout(sheet.context).apply {
            orientation = LinearLayout.VERTICAL
            addView(
              EditText(context),
              ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 100),
            )
            addView(field, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 100))
          },
        )
        layout(sheet, content)
        sheet.focusWithKeyboard(field)

        sheet.drag(dy)

        assertNull("dy=$dy", sheet.rootView.findFocus())
        assertFalse("dy=$dy", sheet.isKeyboardShown)
      }
    }
  }

  @Test
  fun `a drag on the sheet keeps focus in a field outside it`() {
    withSheet { sheet, content, outside ->
      content.addView(View(sheet.context))
      layout(sheet, content)
      sheet.focusWithKeyboard(outside)

      sheet.drag(60f)

      assertTrue(outside.hasFocus())
      assertTrue(sheet.isKeyboardShown)
    }
  }

  @Test
  fun `a scroll the sheet takes over clears focus, one the scrollable keeps does not`() {
    withSheet { sheet, content, _ ->
      sheet.scrollExpandCoordination = 2
      sheet.scrollCollapseCoordination = 2
      val field = EditText(sheet.context)
      val list = tallScrollView(sheet.context, field)
      content.addView(list)
      layout(sheet, content)
      sheet.focusWithKeyboard(field)

      sheet.press()
      val axes = ViewCompat.SCROLL_AXIS_VERTICAL
      val type = ViewCompat.TYPE_TOUCH
      assertTrue(sheet.onStartNestedScroll(content, list, axes, type))
      sheet.onNestedScrollAccepted(content, list, axes, type)
      // A collapsing pre-scroll while the list is not at its start stays with
      // the list: the sheet does not move.
      list.scrollTo(0, 200)
      val consumed = IntArray(2)
      sheet.onNestedPreScroll(list, 0, -10, consumed, type)
      assertEquals(0, consumed[1])
      assertTrue(field.hasFocus())
      assertTrue(sheet.isKeyboardShown)

      // Once the list is back at its start, the sheet takes the drag over.
      list.scrollTo(0, 0)
      sheet.onNestedPreScroll(list, 0, -10, consumed, type)
      assertEquals(-10, consumed[1])
      assertNull(sheet.rootView.findFocus())
      assertFalse(sheet.isKeyboardShown)
      sheet.onStopNestedScroll(list, type)
    }
  }

  // Focuses [field] in touch mode, as a tap does, and shows the keyboard.
  private fun BottomSheetHostView.focusWithKeyboard(field: View) {
    assertTrue(field.isInTouchMode)
    assertTrue(field.requestFocus())
    inputMethodManager.showSoftInput(field, 0)
    assertTrue(isKeyboardShown)
  }

  private val BottomSheetHostView.inputMethodManager: InputMethodManager
    get() = context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager

  private val BottomSheetHostView.isKeyboardShown: Boolean
    get() = shadowOf(inputMethodManager).isSoftInputVisible

  // Presses on the sheet 100dp above the bottom edge.
  private fun BottomSheetHostView.press() {
    val down = MotionEvent.obtain(DOWN_TIME, DOWN_TIME, MotionEvent.ACTION_DOWN, touchX, touchY, 0)
    try {
      onInterceptTouchEvent(down)
    } finally {
      down.recycle()
    }
  }

  // Presses on the sheet, then moves the touch vertically by [dy] px, as the
  // host's touch stream delivers it once it intercepts the move.
  private fun BottomSheetHostView.drag(dy: Float) {
    press()
    val move =
      MotionEvent.obtain(
        DOWN_TIME,
        DOWN_TIME + 50L,
        MotionEvent.ACTION_MOVE,
        touchX,
        touchY + dy,
        0,
      )
    try {
      assertTrue("dy=$dy", onInterceptTouchEvent(move))
      onTouchEvent(move)
    } finally {
      move.recycle()
    }
  }

  private val touchX = WIDTH_PX / 2f
  private val BottomSheetHostView.touchY: Float
    get() = HEIGHT_PX - 100f * resources.displayMetrics.density

  private fun tallScrollView(context: Context, field: View) =
    ScrollView(context).apply {
      addView(
        LinearLayout(context).apply {
          orientation = LinearLayout.VERTICAL
          addView(field, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 100))
          addView(View(context), ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 5000))
        },
        ViewGroup.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.WRAP_CONTENT,
        ),
      )
    }

  private fun withSheet(block: (BottomSheetHostView, FrameLayout, EditText) -> Unit) {
    // A tap puts the window in touch mode, where a cleared field is not refocused from API 29.
    InstrumentationRegistry.getInstrumentation().setInTouchMode(true)
    val controller = Robolectric.buildActivity(Activity::class.java).setup()
    val activity = controller.get()
    val sheet = BottomSheetHostView(activity)
    try {
      sheet.animateIn = false
      sheet.setDetents(listOf(points(0.0), points(300.0), points(600.0)))
      sheet.setIndex(1)
      // Stands in for the Fabric-measured content wrapper; the host places it.
      val content = FrameLayout(activity)
      sheet.addSheetChild(content, 0)
      // A field behind the sheet, outside its container.
      val outside = EditText(activity)
      activity.setContentView(
        FrameLayout(activity).apply {
          addView(outside, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 100))
          addView(sheet, ViewGroup.LayoutParams(WIDTH_PX, HEIGHT_PX))
        },
        ViewGroup.LayoutParams(WIDTH_PX, HEIGHT_PX),
      )
      layout(sheet, content)
      block(sheet, content, outside)
    } finally {
      sheet.destroy()
      // Drain the settling spring's frame before Robolectric resets the looper.
      shadowOf(Looper.getMainLooper()).idle()
      controller.close()
      InstrumentationRegistry.getInstrumentation().setInTouchMode(false)
    }
  }

  private fun layout(sheet: BottomSheetHostView, content: FrameLayout) {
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
