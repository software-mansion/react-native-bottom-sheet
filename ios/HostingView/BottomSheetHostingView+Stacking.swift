import UIKit

/// How far a sheet is pushed back for `progress`, the covering sheet's linear
/// progress towards its tallest detent: the curve measured on native iOS
/// sheets, which push back quickly at first and ease into the end.
private func easedStackProgress(_ progress: CGFloat) -> CGFloat {
  // 1.38p - 0.38p², written to land exactly on 0 and 1.
  progress + 0.38 * progress * (1 - progress)
}

/// The peeks of the first `count` levels together, the last one repeating. A
/// fraction of a level adds that much of its peek.
private func peekThrough(_ levels: [StackLevel], _ count: CGFloat) -> CGFloat {
  var total: CGFloat = 0
  var i = 0
  while CGFloat(i) < count {
    total += levels[min(i, levels.count - 1)].peek * min(count - CGFloat(i), 1)
    i += 1
  }
  return total
}

/// How much lower a stacked sheet stops so the edges beneath it show: the
/// peeks of the levels the `beneath` open sheets beneath it take.
private func dropBelow(_ levels: [StackLevel], _ beneath: CGFloat) -> CGFloat {
  peekThrough(levels, min(beneath, CGFloat(levels.count)))
}

/// Whether the level `depth` places down sits further back than the one before
/// it, rather than right behind it, so a card slides on its way there.
private func slidesToLevel(_ levels: [StackLevel], _ depth: Int) -> Bool {
  guard depth > 0, depth < levels.count else { return false }
  return levels[depth].peek > 0 || levels[depth].widthInset != levels[depth - 1].widthInset
}

/// One layer of a card's dim: the level color of a sheet above, `depth`
/// places beneath it, and how strongly it shows.
struct StackDim {
  let depth: Int
  let color: UIColor
  let opacity: CGFloat
}

/// A sheet a stacked one reaches, beneath it, or that reaches it, above it.
struct StackLink: Equatable {
  let sheet: BottomSheetHostingView
  /// The open sheets between the two that don't stack. Such a sheet bounds the stack
  /// while it is open, and lets go of it as far as it is closed.
  let barriers: [BottomSheetHostingView]

  /// Whether it rests open, within the stacked sheet's reach.
  var rests: Bool {
    sheet.restingPosition > 0 && barriers.allSatisfy { $0.restingPosition <= 0 }
  }

  /// The sheets whose positions decide how much it counts.
  var sheets: [BottomSheetHostingView] {
    [sheet] + barriers
  }

  /// How far the stacked sheet reaches the one beneath, from fully (1) to not at all.
  func reach(_ openProgress: (BottomSheetHostingView) -> CGFloat) -> CGFloat {
    1 - (barriers.map(openProgress).max() ?? 0)
  }

  /// How much it counts as a sheet in the stack: as far as it is open.
  func counted(_ openProgress: (BottomSheetHostingView) -> CGFloat) -> CGFloat {
    openProgress(sheet) * reach(openProgress)
  }
}

/// Where a stack places a sheet's top: at `position`, or off it as far as the
/// stack's drop is still easing.
///
/// The drop changes a sheet's tallest detent at once when a sheet beneath it
/// starts closing, while the stack eases it as that sheet closes.
struct StackTop: Equatable {
  let position: CGFloat
  /// The drop the position has, or nil if the drop doesn't move it.
  let drop: CGFloat?
  let levels: [StackLevel]
  /// The sheets beneath it, nearest first.
  let beneath: [StackLink]

  func value(_ openProgress: (BottomSheetHostingView) -> CGFloat) -> CGFloat {
    guard let drop else { return position }
    return position + drop - dropBelow(levels, beneath.reduce(0) { $0 + $1.counted(openProgress) })
  }
}

/// How a stacked sheet, its candidate, pushes back a sheet `place` places
/// beneath it. What that comes to follows from where the candidate and the
/// sheets beneath it are (see `StackPushState`).
struct StackPush: Equatable {
  let candidate: BottomSheetHostingView
  let place: Int
  /// The candidate's detent positions.
  let detents: [CGFloat]
  /// The top of the candidate's tallest detent.
  let top: StackTop
  /// Where the pushed card's top rests.
  let resting: StackTop

  /// The sheets whose positions decide the push.
  var sheets: [BottomSheetHostingView] {
    [candidate] + (top.beneath + resting.beneath).flatMap(\.sheets)
  }
}

/// A push with its sheets at some positions.
private struct StackPushState {
  /// How many open sheets are in between, a fraction while one of them opens
  /// or closes.
  let depth: CGFloat
  /// The eased progress towards the full push.
  let progress: CGFloat
  /// How much narrower the card is drawn once the push is full.
  let widthInset: CGFloat
  /// How far the card's top moves up, or down when negative.
  let shift: CGFloat
  /// The shift once the push is full, at the candidate's tallest detent.
  let fullShift: CGFloat
  /// What the candidate dims the card with: its level at the card's depth, and
  /// the next one as far as the card is on its way there.
  let dims: [StackDim]

  init(_ push: StackPush, at position: (BottomSheetHostingView) -> CGFloat) {
    func openProgress(_ sheet: BottomSheetHostingView) -> CGFloat {
      sheet.openProgress(atPosition: position(sheet))
    }
    let candidate = push.candidate
    let levels = push.top.levels
    let last = levels.count - 1
    // A sheet that opens or closes counts only as far as it is open, so the
    // sheets around it ease to their new levels.
    depth = push.top.beneath.prefix(push.place).reduce(0) { $0 + $1.counted(openProgress) }
    let placed = min(depth, CGFloat(last))
    let index = Int(placed)
    let toNext = placed - CGFloat(index)
    let level = levels[index]
    let next = levels[min(index + 1, last)]
    widthInset = level.widthInset + (next.widthInset - level.widthInset) * toNext

    let fan = dropBelow(levels, CGFloat(push.top.beneath.count))
    let edge = peekThrough(levels, placed + 1)
    let top = push.top.value(openProgress)
    let resting = push.resting.value(openProgress)
    let covers = push.detents.map {
      $0 > 0 && $0 == push.top.position && top + fan - resting >= -0.5
    }
    let fullShift = min(top + edge - resting, edge)
    let candidatePosition = position(candidate)
    let reach = push.top.beneath[push.place].reach(openProgress)
    let progress = reach * easedStackProgress(
      candidate.interpolate(forPosition: candidatePosition, values: covers.map { $0 ? 1 : 0 })
    )
    self.progress = progress
    shift = reach * candidate.interpolate(
      forPosition: candidatePosition, values: covers.map { $0 ? fullShift : 0 }
    )
    self.fullShift = covers.contains(true) ? fullShift : 0

    // The nearest sheet above dims by how open it is, as native sheets do;
    // each deeper level darkens the card as far as its sheet pushes it back,
    // so a card darkens while it slides further back. One that stays right
    // behind the card in front, as with the default levels, darkens as the
    // sheet opens.
    let open = reach * openProgress(candidate)
    let dim = { (index: Int) in slidesToLevel(levels, index) ? min(max(progress, 0), 1) : open }
    var dims = [StackDim(depth: index, color: level.dimColor, opacity: dim(index))]
    if toNext > 0 {
      dims.append(
        StackDim(depth: index + 1, color: next.dimColor, opacity: toNext * dim(index + 1))
      )
    }
    self.dims = dims
  }
}

// MARK: - Stacking

/// A `stacked` modal sheet pushes back the open modal sheets beneath it, as
/// native iOS sheets do: each is scaled down about its top edge and moved so
/// its edge peeks out above the sheet in front of it. The provider's levels say
/// how: the nearest sheet beneath takes the first level, the next one the
/// second, and sheets deeper than the last level are pushed back as far as it,
/// so they hide behind it. A sheet folds the pushes of the `stacked` sheets
/// above it by depth: the nearest one's push is the base, and each deeper
/// level takes over as its sheet's push grows.
///
/// The sheet beneath never moves on its own clock. Its transform is a function
/// of the positions of the sheets above, its candidates: set directly as they
/// are dragged, and animated along their springs as they settle, so the sheets
/// stay together frame for frame on the render server.
///
/// Dimming follows native sheets too: a covered card is dimmed on its own, and
/// a stacked sheet leaves the background to the scrim of the sheet beneath it,
/// so the background is dimmed once however many sheets are open.
extension BottomSheetHostingView {
  /// Every hosting view in a window. Few enough that each update walks them all.
  private static let stackSheets = NSHashTable<BottomSheetHostingView>.weakObjects()
  /// Those of them that are `stacked`. While there is none, a moving sheet has
  /// nothing to update.
  private static let stackedSheets = NSHashTable<BottomSheetHostingView>.weakObjects()

  private static let stackAnimationKey = "bottomSheetStack"
  /// Samples per second of the stack animation, as the settle animation has.
  private static let stackSampleRate: CFTimeInterval = 120

  /// Sets the levels from dictionaries of `peek`, `widthInset` and a `dimColor`
  /// UIColor (possibly dynamic).
  public func setStackLevels(_ values: [NSDictionary]) {
    stackLevels = values.map { value in
      let number = { (key: String) in CGFloat(truncating: value[key] as? NSNumber ?? 0) }
      return StackLevel(
        peek: number("peek"),
        widthInset: number("widthInset"),
        dimColor: value["dimColor"] as? UIColor ?? StackLevel.fallback.dimColor
      )
    }
  }

  /// The levels this sheet pushes by, never empty.
  var resolvedStackLevels: [StackLevel] {
    stackLevels.isEmpty ? [.fallback] : stackLevels
  }

  func updateStackRegistration() {
    if window != nil {
      Self.stackSheets.add(self)
    } else {
      Self.stackSheets.remove(self)
    }
    if window != nil, stacked {
      Self.stackedSheets.add(self)
    } else {
      Self.stackedSheets.remove(self)
    }
    if window == nil {
      stackAbove = []
      stackPushes = []
      // The pushes hold on to their sheets, this one included.
      stackAnimationSprings = []
      stackAnimationPushes = []
      lastOpenIndex = nil
    }
    Self.applyStacks()
  }

  /// Brings the stack up to date after a sheet moved. Free while no sheet is
  /// stacked.
  static func updateStacks() {
    guard stackedSheets.anyObject != nil else { return }
    applyStacks()
  }

  /// Finds how far every sheet is pushed back and dimmed again, and how low
  /// each stacked sheet stops, and brings them up to date. Also run when the
  /// last stacked sheet goes, to put the others back, or the levels change.
  static func applyStacks() {
    let sheets = stackSheets.allObjects
    let participants = sheets.filter(\.isStackParticipant)
    var beneathOf: [ObjectIdentifier: [StackLink]] = [:]
    for sheet in participants where sheet.restingPosition > 0 {
      sheet.lastOpenIndex = sheet.targetIndex
    }
    for sheet in participants where sheet.stacked {
      beneathOf[ObjectIdentifier(sheet)] = sheet.sheetsBeneath(among: participants)
    }
    for sheet in sheets {
      if !sheet.stacked {
        sheet.setStackDrop(0)
      } else if let beneath = beneathOf[ObjectIdentifier(sheet)] {
        let resting = beneath.filter(\.rests)
        sheet.setStackDrop(dropBelow(sheet.resolvedStackLevels, CGFloat(resting.count)))
      }
      // A stacked sheet not laid out yet keeps its first guess, so one that
      // opens over open sheets doesn't open taller and then settle lower.
    }
    let beneath = { (sheet: BottomSheetHostingView) in beneathOf[ObjectIdentifier(sheet)] ?? [] }
    for sheet in sheets {
      // A sheet whose provider doesn't stack is left alone.
      sheet.stackAbove =
        sheet.isStackParticipant && sheet.stacked ? sheet.stackedSheets(among: participants) : []
      let resting = sheet.stackResting(over: beneath(sheet))
      sheet.followStack(sheet.stackAbove.compactMap { above in
        let place = beneath(above.sheet).firstIndex { $0.sheet === sheet }
        return place.map {
          above.sheet.stackPush(at: $0, over: beneath(above.sheet), resting: resting)
        }
      })
    }
    applyStackDimming(to: sheets)
  }

  /// Brings the dimming up to date on a frame a sheet moved in, as a scrim
  /// follows its sheet. Free while no sheet is stacked.
  static func updateStackDimming() {
    guard stackedSheets.anyObject != nil else { return }
    applyStackDimming(to: stackSheets.allObjects)
  }

  /// Dims each card by its depth under the topmost open sheet, crossfading as
  /// the nearest sheet above opens and deeper ones push it back, and fades out a stacked sheet's scrim as far as the sheets beneath
  /// it are open, as they already dim the background. Both follow how open the
  /// sheets are, so they fade in and out with them.
  /// Folds the dims of the sheets above a card, one per sheet with its depth
  /// beneath it and how much it counts (the nearest by how open it is, deeper
  /// ones by how far they push it back), into a base dim and one fading in over it.
  /// The deeper level takes over once its sheet is fully open; of two sheets
  /// moving at once, the one further along does. Nil without any.
  private static func foldStackDims(_ dims: [StackDim]) -> (base: StackDim, over: StackDim?)? {
    let sorted = dims.sorted {
      $0.depth != $1.depth ? $0.depth < $1.depth : $0.opacity < $1.opacity
    }
    guard let first = sorted.first else { return nil }
    var base = first
    var over: StackDim?
    for dim in sorted.dropFirst() where dim.opacity > 0 {
      if let current = over, current.opacity >= 0.5 {
        base = StackDim(depth: current.depth, color: current.color, opacity: 1)
      }
      if dim.opacity >= 1 {
        base = StackDim(depth: dim.depth, color: dim.color, opacity: 1)
        over = nil
      } else {
        over = dim
      }
    }
    base = StackDim(depth: base.depth, color: base.color, opacity: base.opacity * (1 - (over?.opacity ?? 0)))
    return (base, over)
  }

  private static func applyStackDimming(to sheets: [BottomSheetHostingView]) {
    var openBeneath: [ObjectIdentifier: CGFloat] = [:]
    for sheet in sheets {
      let open = sheet.openProgress
      for above in sheet.stackAbove {
        let id = ObjectIdentifier(above.sheet)
        let dimmed = open * above.reach(\.openProgress)
        openBeneath[id] = max(openBeneath[id] ?? 0, dimmed)
      }
      let dims = sheet.stackPushes.flatMap { push in
        StackPushState(push) { $0.currentSheetHeight }.dims
      }
      let dim = foldStackDims(dims)
      sheet.setStackDim(dim?.base.color, opacity: dim?.base.opacity ?? 0, over: dim?.over)
    }
    for sheet in sheets {
      sheet.scrimPaintView.alpha = 1 - (openBeneath[ObjectIdentifier(sheet)] ?? 0)
    }
  }

  private var isStackParticipant: Bool {
    modal && window != nil && hasLaidOut && !detentSpecs.isEmpty
  }

  /// Where the sheet sits in its window: overlays above portal sheets, then by
  /// when each last opened.
  private var stackRank: (Int, Int) {
    (windowOverlay ? 1 : 0, openOrder)
  }

  /// Where the card's top rests once the sheet settles. The push reads this
  /// rather than the moving position, so two sheets never chase each other.
  fileprivate var restingPosition: CGFloat {
    detent(at: targetIndex).position
  }

  /// Where the card's top rests while the sheet is open, or last rested if it
  /// is closing.
  private var openRestingPosition: CGFloat {
    if restingPosition > 0 {
      return restingPosition
    }
    if let lastOpenIndex, detentSpecs.indices.contains(lastOpenIndex) {
      return detentSpecs[lastOpenIndex].position
    }
    return detentSpecs.last?.position ?? 0
  }

  private var tallestPosition: CGFloat {
    detentSpecs.map(\.position).max() ?? 0
  }

  /// How open the sheet is, from closed (0) to any open detent (1), and in
  /// between as it moves: how far it dims what it covers.
  fileprivate var openProgress: CGFloat {
    openProgress(atPosition: currentSheetHeight)
  }

  fileprivate func openProgress(atPosition position: CGFloat) -> CGFloat {
    interpolate(forPosition: position, values: detentSpecs.map { $0.position > 0 ? 1 : 0 })
  }

  /// Where the sheet's model puts its card's top: the settle target while a
  /// spring runs.
  private var modelPosition: CGFloat {
    sheetContainerHeight - sheetContainer.transform.ty
  }

  /// Whether a view the sheet is in, such as an inactive tab's screen, is
  /// hidden.
  private var isHostHidden: Bool {
    sequence(first: self as UIView, next: \.superview).contains(where: \.isHidden)
  }

  /// Whether `other` is above this sheet in the same window and shows or hides
  /// with it, and their columns (see `cardMaxWidth`) share any width.
  private func isCovered(by other: BottomSheetHostingView) -> Bool {
    guard other !== self, other.window === window, other.stackRank > stackRank,
          other.isHostHidden == isHostHidden
    else { return false }
    let column = columnInWindow
    let otherColumn = other.columnInWindow
    return min(column.maxX, otherColumn.maxX) - max(column.minX, otherColumn.minX) > 0.5
  }

  /// The sides of the sheet's column in its window.
  private var columnInWindow: (minX: CGFloat, maxX: CGFloat) {
    let column = placeCard(insets: DetentInsets(), hostWidth: bounds.width)
    let minX = convert(bounds, to: nil).minX + column.minX
    return (minX, minX + column.width)
  }

  /// Whether `other` is above this sheet in the same window and fills the same
  /// area, but for sheets side by side. Only such sheets stack; positions
  /// compare directly.
  private func isBelow(_ other: BottomSheetHostingView) -> Bool {
    guard isCovered(by: other) else { return false }
    let frame = convert(bounds, to: nil)
    let otherFrame = other.convert(other.bounds, to: nil)
    return abs(otherFrame.minX - frame.minX) < 0.5 && abs(otherFrame.maxX - frame.maxX) < 0.5
      && abs(otherFrame.minY - frame.minY) < 0.5 && abs(otherFrame.maxY - frame.maxY) < 0.5
  }

  /// The sheets that may push this one back and dim it: every `stacked` one
  /// above it. Also those whose scrims leave the background to this one.
  /// Each comes with the barriers between the two.
  private func stackedSheets(among sheets: [BottomSheetHostingView]) -> [StackLink] {
    sheets
      .filter { $0.stacked && isBelow($0) }
      .compactMap { above in
        barriers(beneath: above, among: sheets).map { StackLink(sheet: above, barriers: $0) }
      }
  }

  /// The sheets between this one and the stacked `above` that don't stack and
  /// are open at all. Nil once one of them is fully open, which bounds the stack.
  private func barriers(
    beneath above: BottomSheetHostingView, among sheets: [BottomSheetHostingView]
  ) -> [BottomSheetHostingView]? {
    let barriers = sheets.filter {
      !$0.stacked && isCovered(by: $0) && above.stackRank > $0.stackRank
        && ($0.restingPosition > 0 || $0.openProgress > 0)
    }
    return barriers.contains { $0.restingPosition > 0 && $0.openProgress >= 1 } ? nil : barriers
  }

  /// The sheets this stacked sheet pushes back, nearest first: the stacked
  /// ones beneath it that rest open, or that are still closing.
  private func sheetsBeneath(among sheets: [BottomSheetHostingView]) -> [StackLink] {
    sheets
      .filter { $0.stacked && $0.isBelow(self) && ($0.restingPosition > 0 || $0.openProgress > 0) }
      .sorted { $0.stackRank > $1.stackRank }
      .compactMap { sheet in
        sheet.barriers(beneath: self, among: sheets).map { StackLink(sheet: sheet, barriers: $0) }
      }
  }

  private func setStackDrop(_ drop: CGFloat) {
    guard drop != stackDrop else { return }
    stackDrop = drop
    // The tallest the card may get depends on it. The layout pass resolves
    // the detents again and moves the sheet to them, as on a resize.
    setNeedsLayout()
  }

  /// Sets the model transform for where the candidates rest, and animates it
  /// along their springs on the render server while any of them settles.
  private func followStack(_ pushes: [StackPush]) {
    stackPushes = pushes
    let transform = stackTransform(pushes) { $0.modelPosition }
    if stackView.transform != transform {
      stackView.transform = transform
    }

    // A new settle starts its own spring; the curves of those still running
    // are analytic, so rebuilding mid-flight picks them up seamlessly. So do
    // new pushes, as when the levels change.
    let moving = Set(pushes.flatMap(\.sheets)).filter { $0.activeSpring != nil }
    let springs = moving.compactMap(\.activeSpring)
    let starts = springs.map(\.startTime).sorted()
    guard starts != stackAnimationSprings || pushes != stackAnimationPushes else { return }
    stackAnimationSprings = starts
    stackAnimationPushes = pushes
    stackView.layer.removeAnimation(forKey: Self.stackAnimationKey)
    guard let end = springs.map({ $0.startTime + $0.duration }).max() else { return }
    let now = CACurrentMediaTime()
    let duration = end - now
    guard duration > 0 else { return }
    let sampleCount = max(Int((duration * Self.stackSampleRate).rounded()), 1)
    let values = (0 ... sampleCount).map { i in
      let time = now + duration * CFTimeInterval(i) / CFTimeInterval(sampleCount)
      let transform = stackTransform(pushes) { sheet in
        sheet.activeSpring.map { sheet.sheetContainerHeight - $0.value(at: time) }
          ?? sheet.modelPosition
      }
      return NSValue(caTransform3D: CATransform3DMakeAffineTransform(transform))
    }
    let animation = CAKeyframeAnimation(keyPath: "transform")
    animation.values = values
    animation.keyTimes = (0 ... sampleCount).map {
      NSNumber(value: Double($0) / Double(sampleCount))
    }
    animation.duration = duration
    animation.calculationMode = .linear
    animation.beginTime = stackView.layer.convertTime(now, from: nil)
    animation.isRemovedOnCompletion = false
    animation.fillMode = .forwards
    stackView.layer.add(animation, forKey: Self.stackAnimationKey)
  }

  /// Where this card's top rests, with those sheets beneath it.
  private func stackResting(over beneath: [StackLink]) -> StackTop {
    let position = openRestingPosition
    return StackTop(
      position: position,
      drop: position == tallestPosition ? tallestDrop : nil,
      levels: resolvedStackLevels,
      beneath: beneath
    )
  }

  /// How this sheet pushes back the one at a place among those `beneath` it,
  /// whose top rests at `resting`.
  private func stackPush(
    at place: Int, over beneath: [StackLink], resting: StackTop
  ) -> StackPush {
    StackPush(
      candidate: self,
      place: place,
      detents: detentSpecs.map(\.position),
      top: StackTop(
        position: tallestPosition,
        drop: tallestDrop,
        levels: resolvedStackLevels,
        beneath: beneath
      ),
      resting: resting
    )
  }

  /// The pushes with their sheets at some positions, folded by depth: the
  /// nearest one's push is the base, and each deeper level takes over from it
  /// as its sheet's push grows, so every sheet beneath moves at once with the
  /// one being dragged. How much narrower the card is drawn and how far it
  /// moves up; nil without any push.
  private func foldStackPushes(
    _ pushes: [StackPush], at position: (BottomSheetHostingView) -> CGFloat
  ) -> (inset: CGFloat, shift: CGFloat)? {
    // At equal depths the weaker push folds first, so the stronger one wins
    // whichever sheet registered first.
    let sorted = pushes.map { StackPushState($0, at: position) }.sorted {
      $0.depth != $1.depth ? $0.depth < $1.depth : $0.progress < $1.progress
    }
    guard let first = sorted.first else { return nil }
    var inset = first.progress * first.widthInset
    var shift = first.shift
    for push in sorted.dropFirst() {
      let weight = min(max(push.progress, 0), 1)
      inset = inset * (1 - weight) + push.widthInset * weight
      shift = shift * (1 - weight) + push.fullShift * weight
    }
    return (inset, shift)
  }

  /// This sheet's transform with the sheets of its pushes at some positions.
  private func stackTransform(
    _ pushes: [StackPush], at position: (BottomSheetHostingView) -> CGFloat
  ) -> CGAffineTransform {
    guard let (inset, shift) = foldStackPushes(pushes, at: position) else { return .identity }
    let resting = openRestingPosition
    let card = cardRect(forPosition: resting)
    let scale = card.width > inset ? 1 - inset / card.width : 1
    guard scale < 1 || shift != 0 else { return .identity }

    let pivot = CGPoint(x: card.midX, y: bounds.height - resting)
    // Scales about the top center of the card, where it rests, then moves it.
    return CGAffineTransform(
      a: scale, b: 0, c: 0, d: scale,
      tx: (1 - scale) * (pivot.x - bounds.midX),
      ty: (1 - scale) * (pivot.y - bounds.midY) - shift
    )
  }

  /// Dims the card with `color`, resolved for this sheet's appearance, faded
  /// by `opacity`, and with `over` drawn over it. Nil takes the dim away.
  private func setStackDim(_ color: UIColor?, opacity: CGFloat, over: StackDim? = nil) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    setDim(stackDimLayer, color, opacity: opacity)
    setDim(stackOverDimLayer, over?.color, opacity: over?.opacity ?? 0)
    CATransaction.commit()
  }

  private func setDim(_ layer: CALayer, _ color: UIColor?, opacity: CGFloat) {
    let opacity = Float(color == nil ? 0 : opacity)
    let resolved = color?.resolvedColor(with: traitCollection).cgColor
    if let resolved, layer.backgroundColor != resolved {
      layer.backgroundColor = resolved
    }
    if layer.opacity != opacity {
      layer.opacity = opacity
    }
  }

  func resetStack() {
    stackAbove = []
    stackPushes = []
    lastOpenIndex = nil
    stackAnimationSprings = []
    stackAnimationPushes = []
    stackView.layer.removeAnimation(forKey: Self.stackAnimationKey)
    stackView.transform = .identity
    setStackDim(nil, opacity: 0)
    scrimPaintView.alpha = 1
  }
}
