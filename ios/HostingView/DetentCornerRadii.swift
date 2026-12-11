import Foundation

/// The corner radii at `position`, each grown by `spread` at the detents and
/// interpolated between them, so a spread corner changes continuously too.
func resolveDetentCornerRadii(
  position: CGFloat,
  detents: [DetentSpec],
  styles: [[CGFloat]?],
  surface: [CGFloat],
  spread: CGFloat = 0
) -> [CGFloat] {
  let spreadSurface = surface.map { spreadCornerRadius($0, by: spread) }
  guard !detents.isEmpty else { return spreadSurface }
  let upper = detents.firstIndex { position < $0.position }
  let lower = upper.map { max(0, $0 - 1) } ?? (detents.count - 1)
  let from = cornerStyle(at: lower, detents: detents, styles: styles)?
    .map { spreadCornerRadius($0, by: spread) } ?? spreadSurface
  guard let upper, upper > lower else { return from }
  let to = cornerStyle(at: upper, detents: detents, styles: styles)?
    .map { spreadCornerRadius($0, by: spread) } ?? spreadSurface
  let span = detents[upper].position - detents[lower].position
  let progress = (position - detents[lower].position) / span
  return zip(from, to).map { start, end in start + (end - start) * progress }
}

private func cornerStyle(
  at index: Int,
  detents: [DetentSpec],
  styles: [[CGFloat]?]
) -> [CGFloat]? {
  let position = detents[index].position
  var first = index
  while first > 0, detents[first - 1].position == position {
    first -= 1
  }
  var member = first
  while member < detents.count, detents[member].position == position {
    if styles.indices.contains(member), let style = styles[member] {
      return style
    }
    member += 1
  }
  return nil
}

/// Selects the component a CALayer can animate while retaining a fixed corner mask.
func detentCornerLayerIndex(
  surface: [CGFloat],
  styles: [[CGFloat]?]
) -> Int? {
  let index = surface.firstIndex { $0 > 0 } ?? 0
  let uniform = surface.allSatisfy { $0 == surface[index] }
  func fitsMask(_ radii: [CGFloat]) -> Bool {
    radii.indices.allSatisfy { corner in
      radii[corner] == ((uniform || surface[corner] > 0) ? radii[index] : 0)
    }
  }
  return fitsMask(surface) && styles.allSatisfy { $0.map(fitsMask) ?? true } ? index : nil
}

/// Grows a rounded corner by a `boxShadow` spread; sharp corners stay sharp.
func spreadCornerRadius(_ radius: CGFloat, by spread: CGFloat) -> CGFloat {
  radius > 0 ? max(0, radius + spread) : 0
}
