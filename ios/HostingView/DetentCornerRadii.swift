import Foundation

func resolveDetentCornerRadii(
  position: CGFloat,
  detents: [DetentSpec],
  styles: [[CGFloat]?],
  surface: [CGFloat]
) -> [CGFloat] {
  guard !detents.isEmpty else { return surface }
  let upper = detents.firstIndex { position < $0.position }
  let lower = upper.map { max(0, $0 - 1) } ?? (detents.count - 1)
  let from = cornerStyle(at: lower, detents: detents, styles: styles) ?? surface
  guard let upper, upper > lower else { return from }
  let to = cornerStyle(at: upper, detents: detents, styles: styles) ?? surface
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

func spreadCornerRadius(_ radius: CGFloat, by spread: CGFloat, tapered: Bool) -> CGFloat {
  guard radius > 0 else { return 0 }
  if tapered, radius < spread {
    // CSS tapered outset keeps a changing shadow radius continuous at zero.
    let ratio = radius / spread
    return radius * (4 - 3 * ratio + ratio * ratio)
  }
  return max(0, radius + spread)
}
