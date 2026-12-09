package com.swmansion.reactnativebottomsheet

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.views.view.ReactViewManager

// ReactViewManager applies pointerEvents, which the generated delegate would drop.
@ReactModule(name = BottomSheetBottomAnchoredContentViewManager.NAME)
class BottomSheetBottomAnchoredContentViewManager : ReactViewManager() {

  companion object {
    const val NAME = "BottomSheetBottomAnchoredContentView"
  }

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): BottomSheetBottomAnchoredContentView =
    BottomSheetBottomAnchoredContentView(context)
}
