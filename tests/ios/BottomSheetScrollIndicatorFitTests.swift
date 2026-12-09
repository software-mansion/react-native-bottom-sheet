import UIKit

@main
struct BottomSheetScrollIndicatorFitTests {
  @MainActor static func main() {
    fitsNonInvertedList()
    fitsInvertedList()
    restoresCallerInsetsOnRelease()
    respectsCallerChangesWhileFitted()
    movesAdjustmentWhenListFlips()
    print("Passed 5 scroll indicator fit checks for sheets without an anchored slot")
  }

  @MainActor private static func fitsNonInvertedList() {
    let (host, list) = makeSheet()
    fit(list, in: host, inverted: false)
    assertInsets(list, top: 7, bottom: 413)
    host.refitScrollIndicators(atTranslation: 100)
    assertInsets(list, top: 7, bottom: 113)
  }

  @MainActor private static func fitsInvertedList() {
    let (host, list) = makeSheet()
    list.transform = CGAffineTransform(scaleX: 1, y: -1)
    fit(list, in: host, inverted: true)
    assertInsets(list, top: 407, bottom: 13)
    host.refitScrollIndicators(atTranslation: 100)
    assertInsets(list, top: 107, bottom: 13)
  }

  @MainActor private static func restoresCallerInsetsOnRelease() {
    for inverted in [false, true] {
      let (host, list) = makeSheet()
      if inverted {
        list.transform = CGAffineTransform(scaleX: 1, y: -1)
      }
      fit(list, in: host, inverted: inverted)
      host.releaseScrollIndicatorFits()
      assertInsets(list, top: 7, bottom: 13)
    }
  }

  @MainActor private static func respectsCallerChangesWhileFitted() {
    let (host, list) = makeSheet()
    fit(list, in: host, inverted: false)
    list.verticalScrollIndicatorInsets = UIEdgeInsets(top: 19, left: 0, bottom: 23, right: 0)
    host.refitScrollIndicators(atTranslation: 100)
    assertInsets(list, top: 19, bottom: 123)
    host.releaseScrollIndicatorFits()
    assertInsets(list, top: 19, bottom: 23)

    fit(list, in: host, inverted: false)
    list.verticalScrollIndicatorInsets.bottom = 31
    host.releaseScrollIndicatorFits()
    assertInsets(list, top: 19, bottom: 31)
  }

  @MainActor private static func movesAdjustmentWhenListFlips() {
    let (host, list) = makeSheet()
    fit(list, in: host, inverted: false)
    list.transform = CGAffineTransform(scaleX: 1, y: -1)
    host.refitScrollIndicators(atTranslation: 100)
    assertInsets(list, top: 107, bottom: 13)
    list.transform = .identity
    host.refitScrollIndicators(atTranslation: 200)
    assertInsets(list, top: 7, bottom: 213)
    host.releaseScrollIndicatorFits()
    assertInsets(list, top: 7, bottom: 13)
  }

  @MainActor private static func makeSheet() -> (BottomSheetHostingView, UIScrollView) {
    let host = BottomSheetHostingView(frame: CGRect(x: 0, y: 0, width: 400, height: 800))
    host.sheetContainer.frame = host.bounds
    host.detentSpecs = [400, 800].map {
      DetentSpec(position: $0, programmatic: false, insets: DetentInsets())
    }
    let wrapper = UIView(frame: host.bounds)
    let list = UIScrollView(frame: wrapper.bounds)
    list.automaticallyAdjustsScrollIndicatorInsets = false
    list.verticalScrollIndicatorInsets = UIEdgeInsets(top: 7, left: 0, bottom: 13, right: 0)
    wrapper.addSubview(list)
    host.mountChildComponentView(wrapper, atIndex: 0)
    host.setSheetTranslation(400)
    return (host, list)
  }

  @MainActor private static func fit(
    _ list: UIScrollView, in host: BottomSheetHostingView, inverted: Bool
  ) {
    host.fitScrollIndicators(of: [
      ActiveScrollViewState(scrollView: list, inverted: inverted, wasAtStartWhenTouched: true)
    ])
  }

  @MainActor private static func assertInsets(
    _ list: UIScrollView, top: CGFloat, bottom: CGFloat, line: UInt = #line
  ) {
    let insets = list.verticalScrollIndicatorInsets
    precondition(
      insets.top == top && insets.bottom == bottom,
      "Expected indicator insets (\(top), \(bottom)), got (\(insets.top), \(insets.bottom))",
      line: line
    )
  }
}
