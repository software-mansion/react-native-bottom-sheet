package com.swmansion.reactnativebottomsheet

import android.app.Activity
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.facebook.react.R
import com.facebook.react.bridge.JavaOnlyMap
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlagsForTests
import com.facebook.react.uimanager.PointerEvents
import com.facebook.react.uimanager.ReactStylesDiffMap
import com.facebook.react.uimanager.TouchTargetHelper
import com.facebook.react.views.view.ReactViewGroup
import java.time.Duration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], shadows = [TestArgumentsShadow::class])
class BottomSheetHostViewAnchorTest {
  @Before
  fun useLocalReactNativeFeatureFlags() {
    ReactNativeFeatureFlagsForTests.setUp()
  }

  @Test
  fun `both React wrappers apply and reset pointerEvents`() {
    withSheet { sheet ->
      val contentManager = BottomSheetContentWrapperViewManager()
      val anchorManager = BottomSheetBottomAnchoredContentViewManager()
      for ((manager, view) in listOf(contentManager to sheet.wrapper, anchorManager to sheet.slot)) {
        manager.updateProperties(view, pointerEvents("box-none"))
        assertEquals(PointerEvents.BOX_NONE, view.pointerEvents)
        manager.updateProperties(view, pointerEvents(null))
        assertEquals(PointerEvents.AUTO, view.pointerEvents)
      }
    }
  }

  @Test
  fun `the anchored slot keeps its height and clips touches below the header`() {
    withSheet { sheet ->
      sheet.assertSlotPosition(top = 40, bottom = 200)
      assertEquals(sheet.anchorChild.id, sheet.touchTargetAt(300f))
      assertEquals(sheet.header.id, sheet.touchTargetAt(220f))
    }
  }

  @Test
  fun `duplicate detents use the last clip inset and an inset update moves the clip`() {
    withSheet { sheet ->
      sheet.host.setIndex(2)
      shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2))
      sheet.assertSlotPosition(top = 80, bottom = 400)

      sheet.host.setDetents(
        sheet.detents.dropLast(1) +
          (sheet.detents.last() + ("contentClipTopInset" to 64.0 / sheet.density))
      )
      sheet.assertSlotPosition(top = 64, bottom = 400)
    }
  }

  @Test
  fun `remounting the same slot creates a new positioned viewport`() {
    withSheet { sheet ->
      val oldViewport = sheet.viewport
      sheet.host.removeSheetChildAt(0)
      sheet.assertSlotDetached(oldViewport)
      assertEquals(1, sheet.host.sheetChildCount)
      assertSame(sheet.wrapper, sheet.host.getSheetChildAt(0))

      sheet.host.addSheetChild(sheet.slot, 0)
      shadowOf(Looper.getMainLooper()).idle()
      assertNotSame(oldViewport, sheet.viewport)
      assertEquals(2, sheet.host.sheetChildCount)
      assertSame(sheet.slot, sheet.host.getSheetChildAt(0))
      sheet.assertSlotPosition(top = 40, bottom = 200)
      assertEquals(sheet.anchorChild.id, sheet.touchTargetAt(300f))
      assertEquals(sheet.header.id, sheet.touchTargetAt(220f))
    }
  }

  @Test
  fun `removeView accepts the slot and detaches its viewport`() {
    withSheet { sheet ->
      val viewport = sheet.viewport
      sheet.host.removeView(sheet.slot)
      sheet.assertSlotDetached(viewport)
      assertEquals(1, sheet.host.sheetChildCount)
      assertSame(sheet.wrapper, sheet.host.getSheetChildAt(0))
      assertEquals(sheet.header.id, sheet.touchTargetAt(220f))
      assertNotEquals(sheet.anchorChild.id, sheet.touchTargetAt(300f))
    }
  }

  @Test
  fun `moving the slot across the regular wrapper preserves indices and content measurement`() {
    withSheet(useContentDetent = true) { sheet ->
      assertSame(sheet.slot, sheet.host.getSheetChildAt(0))
      assertSame(sheet.wrapper, sheet.host.getSheetChildAt(1))
      sheet.assertSlotPosition(top = 40, bottom = 200)

      sheet.host.removeViewAt(0)
      sheet.host.addSheetChild(sheet.slot, 1)
      shadowOf(Looper.getMainLooper()).idle()
      assertEquals(2, sheet.host.sheetChildCount)
      assertSame(sheet.wrapper, sheet.host.getSheetChildAt(0))
      assertSame(sheet.slot, sheet.host.getSheetChildAt(1))

      sheet.marker.layout(0, 250, 1, 250)
      shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2))
      sheet.assertSlotPosition(top = 40, bottom = 250)
      assertEquals(sheet.anchorChild.id, sheet.touchTargetAt(300f))
    }
  }

  @Test
  fun `destroy detaches the viewport and clears the slot transform`() {
    withSheet { sheet ->
      val viewport = sheet.viewport
      sheet.assertSlotPosition(top = 40, bottom = 200)
      sheet.host.destroy()
      sheet.assertSlotDetached(viewport)
      assertEquals(0, sheet.host.sheetChildCount)
      assertNull(sheet.host.getSheetChildAt(0))
      assertNull(sheet.wrapper.parent)
    }
  }

  private fun withSheet(useContentDetent: Boolean = false, block: (Sheet) -> Unit) {
    Robolectric.buildActivity(Activity::class.java).setup().use { controller ->
      val sheet = Sheet(controller.get(), useContentDetent)
      try {
        block(sheet)
      } finally {
        sheet.host.destroy()
      }
    }
  }

  private class Sheet(activity: Activity, useContentDetent: Boolean) {
    val host = BottomSheetHostView(activity)
    val root = FrameLayout(activity).apply { id = 101 }
    val density = activity.resources.displayMetrics.density
    val detents =
      listOf(
        mapOf("value" to 0.0),
        mapOf(
          "value" to if (useContentDetent) 0.0 else 200.0 / density,
          "kind" to if (useContentDetent) "content" else "points",
          "contentClipTopInset" to 40.0 / density,
        ),
        mapOf("value" to 400.0 / density, "contentClipTopInset" to 12.0 / density),
        mapOf("value" to 400.0 / density, "contentClipTopInset" to 80.0 / density),
      )
    val wrapper = ReactViewGroup(activity)
    val slot = BottomSheetBottomAnchoredContentView(activity)
    val anchorChild = View(activity).apply { id = 100 }
    val header = View(activity).apply { id = 102 }
    val marker =
      View(activity).apply {
        setTag(R.id.view_tag_native_id, BottomSheetHostView.CONTENT_HEIGHT_MARKER_NATIVE_ID)
      }
    val viewport: BottomSheetAnchorClipLayout
      get() = slot.parent as BottomSheetAnchorClipLayout

    init {
      root.addView(host)
      activity.setContentView(root, ViewGroup.LayoutParams(320, 400))
      host.animateIn = false
      host.setDetents(detents)
      BottomSheetContentWrapperViewManager().updateProperties(wrapper, pointerEvents("box-none"))
      BottomSheetBottomAnchoredContentViewManager().updateProperties(slot, pointerEvents("box-none"))
      slot.addView(anchorChild)
      wrapper.addView(header)
      wrapper.addView(marker)
      host.addSheetChild(slot, 0)
      host.addSheetChild(wrapper, 1)
      host.setIndex(1)

      wrapper.measure(exactly(320), exactly(400))
      slot.measure(exactly(320), exactly(400))
      anchorChild.layout(0, 0, 320, 400)
      header.measure(exactly(320), exactly(40))
      header.layout(0, 0, 320, 40)
      marker.layout(0, 200, 1, 200)
      root.measure(exactly(320), exactly(400))
      root.layout(0, 0, 320, 400)
      host.measure(exactly(320), exactly(400))
      host.layout(0, 0, 320, 400)
    }

    fun assertSlotPosition(top: Int, bottom: Int) {
      assertEquals(top, viewport.top)
      assertEquals(bottom, viewport.bottom)
      assertEquals(400, slot.height)
      assertEquals(bottom.toFloat(), viewport.top + slot.y + slot.height, 0.01f)
    }

    fun assertSlotDetached(oldViewport: BottomSheetAnchorClipLayout) {
      assertNull(oldViewport.parent)
      assertEquals(0, oldViewport.childCount)
      assertNull(slot.parent)
      assertEquals(0f, slot.translationY, 0.01f)
    }

    fun touchTargetAt(y: Float): Int = TouchTargetHelper.findTargetTagForTouch(100f, y, root)
  }

  private companion object {
    fun exactly(size: Int): Int = View.MeasureSpec.makeMeasureSpec(size, View.MeasureSpec.EXACTLY)

    fun pointerEvents(value: String?): ReactStylesDiffMap =
      ReactStylesDiffMap(JavaOnlyMap().apply { putString("pointerEvents", value) })
  }
}
