package com.swmansion.reactnativebottomsheet

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.views.view.ReactViewManager

/**
 * The in-flow wrapper around the sheet's content: a plain view natively. Its own component type
 * only so its shadow node can report the card's scale (see `BottomSheetCardContent` in
 * `ShadowNodes.h`).
 *
 * It extends `ReactViewManager` rather than using the generated delegate so it applies every
 * `View` prop. The generated delegate falls back to `BaseViewManagerDelegate`, which drops
 * `pointerEvents`: only `ReactViewManager` declares it.
 */
@ReactModule(name = BottomSheetContentWrapperViewManager.NAME)
class BottomSheetContentWrapperViewManager : ReactViewManager() {

  companion object {
    const val NAME = "BottomSheetContentWrapperView"
  }

  override fun getName(): String = NAME
}
