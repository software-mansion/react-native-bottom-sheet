import UIKit

/// How far a sheet is pushed back for `progress`, the covering sheet's linear
/// progress towards its tallest detent: the curve measured on native iOS
/// sheets, which push back quickly at first and ease into the end.
private func easedStackProgress(_ progress: CGFloat) -> CGFloat {
  // 1.38p - 0.38p², written to land exactly on 0 and 1.
  progress + 0.38 * progress * (1 - progress)
}

/// The peeks of the first `count` levels together, the last one repeating.
private func peekThrough(_ levels: [StackLevel], _ count: Int) -> CGFloat {
  (0 ..< max(count, 0)).reduce(0) { $0 + levels[min($1, levels.count - 1)].peek }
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

/// How a stacked sheet, its candidate, pushes back a sheet `depth` places
/// beneath it at each of its detents, to be interpolated by its position like
/// a scrim opacity. Only its tallest detent pushes, as only a native sheet's
/// large detent pushes back the one beneath, once it reaches the strip the
/// fan's edges peek out of.
struct StackPush: Equatable {
  let candidate: BottomSheetHostingView
  let depth: Int
  let level: StackLevel
  /// Whether the card slides further back to this push's level.
  let slides: Bool
  let progresses: [CGFloat]
  /// How far the card's top moves up, or down when negative.
  let shifts: [CGFloat]
  /// The shift once the push is full, at the candidate's tallest detent.
  let fullShift: CGFloat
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
      stackLastDimColor = nil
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
    var beneathOf: [ObjectIdentifier: [BottomSheetHostingView]] = [:]
    for sheet in participants where sheet.stacked {
      beneathOf[ObjectIdentifier(sheet)] = sheet.sheetsBeneath(among: participants)
    }
    for sheet in sheets {
      if !sheet.stacked {
        sheet.setStackDrop(0)
      } else if let beneath = beneathOf[ObjectIdentifier(sheet)] {
        sheet.setStackDrop(sheet.stackDrop(over: beneath.count))
      }
      // A stacked sheet not laid out yet keeps its first guess, so one that
      // opens over open sheets doesn't open taller and then settle lower.
    }
    for sheet in sheets {
      // A sheet whose provider doesn't stack is left alone.
      sheet.stackAbove =
        sheet.isStackParticipant && sheet.stacked ? sheet.stackedSheets(among: participants) : []
      // A sheet that is closing is not pushed: the push reads where it rests,
      // and only sheets resting open are beneath one.
      sheet.followStack(sheet.stackAbove.compactMap { above in
        guard let beneath = beneathOf[ObjectIdentifier(above)],
              let depth = beneath.firstIndex(where: { $0 === sheet })
        else { return nil }
        return sheet.stackPush(from: above, depth: depth, beneath: beneath.count)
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
    let sorted = dims.sorted { $0.depth < $1.depth }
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
        openBeneath[ObjectIdentifier(above)] = max(openBeneath[ObjectIdentifier(above)] ?? 0, open)
      }
      // The nearest sheet above dims by how open it is, as native sheets do;
      // each deeper level darkens the card as far as its sheet pushes it back,
      // so a card darkens while it slides further back. One that stays right
      // behind the card in front, as with the default levels, darkens as the
      // sheet opens.
      let nearest = sheet.stackPushes.map(\.depth).min()
      if let dim = foldStackDims(sheet.stackPushes.map {
        StackDim(
          depth: $0.depth,
          color: $0.level.dimColor,
          opacity: $0.depth == nearest || !$0.slides
            ? $0.candidate.openProgress
            : min(max(stackPushProgress($0, at: $0.candidate.currentSheetHeight), 0), 1)
        )
      }) {
        sheet.stackLastDimColor = (dim.over?.opacity ?? 0) >= 0.5 ? dim.over?.color : dim.base.color
        sheet.setStackDim(dim.base.color, opacity: dim.base.opacity, over: dim.over)
      } else if sheet.restingPosition <= 0, let color = sheet.stackLastDimColor, !sheet.stackAbove.isEmpty {
        // Closing beneath the sheets above, it takes no push, but its dim
        // still fades with them rather than going at once.
        sheet.setStackDim(color, opacity: sheet.stackAbove.map(\.openProgress).max() ?? 0)
      } else {
        sheet.stackLastDimColor = nil
        sheet.setStackDim(nil, opacity: 0)
      }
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
  private var restingPosition: CGFloat {
    detent(at: targetIndex).position
  }

  /// How open the sheet is, from closed (0) to any open detent (1), and in
  /// between as it moves: how far it dims what it covers.
  private var openProgress: CGFloat {
    openProgress(atPosition: currentSheetHeight)
  }

  private func openProgress(atPosition position: CGFloat) -> CGFloat {
    interpolate(forPosition: position, values: detentSpecs.map { $0.position > 0 ? 1 : 0 })
  }

  /// Where the sheet's model puts its card's top: the settle target while a
  /// spring runs.
  private var modelPosition: CGFloat {
    sheetContainerHeight - sheetContainer.transform.ty
  }

  /// Whether `other` is above this sheet in the same window and fills the same
  /// area. Only such sheets stack; positions compare directly.
  private func isBelow(_ other: BottomSheetHostingView) -> Bool {
    guard other !== self, other.window === window, other.stackRank > stackRank else { return false }
    let frame = convert(bounds, to: nil)
    let otherFrame = other.convert(other.bounds, to: nil)
    return abs(otherFrame.minX - frame.minX) < 0.5 && abs(otherFrame.maxX - frame.maxX) < 0.5
      && abs(otherFrame.minY - frame.minY) < 0.5 && abs(otherFrame.maxY - frame.maxY) < 0.5
  }

  /// The sheets that may push this one back and dim it: every `stacked` one
  /// above it. Also those whose scrims leave the background to this one.
  private func stackedSheets(among sheets: [BottomSheetHostingView]) -> [BottomSheetHostingView] {
    sheets.filter { $0.stacked && isBelow($0) }
  }

  /// The open sheets this stacked sheet pushes back, nearest first: the
  /// stacked ones beneath it that rest open.
  private func sheetsBeneath(among sheets: [BottomSheetHostingView]) -> [BottomSheetHostingView] {
    sheets
      .filter { $0.stacked && $0.isBelow(self) && $0.restingPosition > 0 }
      .sorted { $0.stackRank > $1.stackRank }
  }

  /// How much lower this stacked sheet stops so the edges beneath it show: the
  /// peeks of the levels the `beneath` open sheets beneath it take, none
  /// without any.
  private func stackDrop(over beneath: Int) -> CGFloat {
    let levels = resolvedStackLevels
    return peekThrough(levels, min(beneath, levels.count))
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
    let candidates = pushes.map(\.candidate)
    let transform = stackTransform(pushes, at: candidates.map(\.modelPosition))
    if stackView.transform != transform {
      stackView.transform = transform
    }

    // A new settle starts its own spring; the curves of those still running
    // are analytic, so rebuilding mid-flight picks them up seamlessly. So do
    // new pushes, as when the levels change.
    let springs = candidates.map(\.activeSpring)
    let starts = springs.compactMap { $0?.startTime }
    guard starts != stackAnimationSprings || pushes != stackAnimationPushes else { return }
    stackAnimationSprings = starts
    stackAnimationPushes = pushes
    stackView.layer.removeAnimation(forKey: Self.stackAnimationKey)
    guard let end = springs.compactMap({ $0 }).map({ $0.startTime + $0.duration }).max() else { return }
    let now = CACurrentMediaTime()
    let duration = end - now
    guard duration > 0 else { return }
    let sampleCount = max(Int((duration * Self.stackSampleRate).rounded()), 1)
    let values = (0 ... sampleCount).map { i in
      let time = now + duration * CFTimeInterval(i) / CFTimeInterval(sampleCount)
      let positions = zip(candidates, springs).map { candidate, spring in
        spring.map { candidate.sheetContainerHeight - $0.value(at: time) } ?? candidate.modelPosition
      }
      return NSValue(caTransform3D: CATransform3DMakeAffineTransform(stackTransform(pushes, at: positions)))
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

  /// How far `candidate` pushes this sheet back, `depth` places beneath it of
  /// the `beneath` open sheets there. This sheet's edge goes the peeks of the
  /// levels up to its own above the candidate's top.
  private func stackPush(from candidate: BottomSheetHostingView, depth: Int, beneath: Int) -> StackPush {
    let levels = candidate.resolvedStackLevels
    let index = min(depth, levels.count - 1)
    let fan = peekThrough(levels, min(beneath, levels.count))
    let edge = peekThrough(levels, index + 1)
    let resting = restingPosition
    let tallest = candidate.detentSpecs.map(\.position).max() ?? 0
    let covers = candidate.detentSpecs.map {
      $0.position > 0 && $0.position == tallest && $0.position + fan - resting >= 0
    }
    return StackPush(
      candidate: candidate,
      depth: depth,
      level: levels[index],
      slides: slidesToLevel(levels, depth),
      progresses: covers.map { $0 ? 1 : 0 },
      shifts: zip(candidate.detentSpecs, covers).map { $1 ? min($0.position + edge - resting, edge) : 0 },
      fullShift: covers.contains(true) ? min(tallest + edge - resting, edge) : 0
    )
  }

  /// How far `push` pushes the sheet back, eased, with its candidate at
  /// `position`.
  private static func stackPushProgress(_ push: StackPush, at position: CGFloat) -> CGFloat {
    easedStackProgress(push.candidate.interpolate(forPosition: position, values: push.progresses))
  }

  /// The pushes with each candidate at the matching position, folded by
  /// depth: the nearest one's push is the base, and each deeper level takes
  /// over from it as its sheet's push grows, so every sheet beneath moves at
  /// once with the one being dragged. How much narrower the card is drawn and
  /// how far it moves up; nil without any push.
  private func foldStackPushes(
    _ pushes: [StackPush], at positions: [CGFloat]
  ) -> (inset: CGFloat, shift: CGFloat)? {
    let progress = Self.stackPushProgress
    // At equal depths the weaker push folds first, so the stronger one wins
    // whichever sheet registered first.
    let sorted = zip(pushes, positions).sorted {
      $0.0.depth != $1.0.depth
        ? $0.0.depth < $1.0.depth
        : progress($0.0, $0.1) < progress($1.0, $1.1)
    }
    guard let (first, firstPosition) = sorted.first else { return nil }
    var inset = progress(first, firstPosition) * first.level.widthInset
    var shift = first.candidate.interpolate(forPosition: firstPosition, values: first.shifts)
    for (push, position) in sorted.dropFirst() {
      let weight = min(max(progress(push, position), 0), 1)
      inset = inset * (1 - weight) + push.level.widthInset * weight
      shift = shift * (1 - weight) + push.fullShift * weight
    }
    return (inset, shift)
  }

  /// This sheet's transform with each candidate at the matching position.
  private func stackTransform(_ pushes: [StackPush], at positions: [CGFloat]) -> CGAffineTransform {
    guard let (inset, shift) = foldStackPushes(pushes, at: positions) else { return .identity }
    let resting = restingPosition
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
    stackLastDimColor = nil
    stackAnimationSprings = []
    stackAnimationPushes = []
    stackView.layer.removeAnimation(forKey: Self.stackAnimationKey)
    stackView.transform = .identity
    setStackDim(nil, opacity: 0)
    scrimPaintView.alpha = 1
  }
}
