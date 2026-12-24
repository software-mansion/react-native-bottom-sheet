/// <reference lib="dom" />

import { CONTENT_HEIGHT_MARKER_NATIVE_ID } from '../bottomSheetUtils';
import { placeCard } from '../cardPlacement';
import { clamp, OVERDRAG_LIMIT } from './dom';
import type {
  BottomSheetWebCallbacks,
  BottomSheetWebConfig,
  BottomSheetWebElements,
  RawDetent,
  ResolvedDetent,
} from './types';

export type SideInsets = Readonly<{ insetLeft: number; insetRight: number }>;

/** The controller's state that the card's width and scale derive from. */
type CardLayoutHost = Readonly<{
  elements: BottomSheetWebElements | null;
  rawDetents: ReadonlyArray<RawDetent>;
  /** The side insets of the widest card, which the content is laid out against. */
  widestCardInsets: SideInsets;
}>;

/** The controller's state that detents resolve from. */
export type DetentsHost = {
  readonly elements: BottomSheetWebElements | null;
  readonly rawDetents: ReadonlyArray<RawDetent>;
  readonly config: BottomSheetWebConfig | null;
  readonly hostHeight: number;
  readonly statusBarOverlap: number;
  readonly widestCardInsets: SideInsets;
  /** How much lower a stacked sheet's card stops below the default top inset. */
  readonly stackDrop: number;
  lastReportedError: string | null;
  emit(event: (callbacks: BottomSheetWebCallbacks) => void): void;
};

/**
 * The space a detent's insets leave the card: the host's height, less its top
 * and bottom insets. Percentages resolve against it, so `100%` fits.
 */
const availableCardHeight = (
  spec: RawDetent,
  hostHeight: number,
  statusBarOverlap: number
) =>
  Math.max(
    0,
    hostHeight -
      (spec.usesStatusBarTopInset ? statusBarOverlap : spec.insetTop) -
      spec.insetBottom
  );

/**
 * The tallest the card may get at a detent: the `available` height, less the
 * stack's drop for a stacked sheet on the default top inset. Its card then
 * stops below the edges of the sheets it covers, as native iOS sheets do,
 * while its percentages still match those of the sheets beneath.
 */
const tallestCardHeight = (
  host: DetentsHost,
  spec: RawDetent,
  available: number
) =>
  host.config?.stacked === true && spec.usesStatusBarTopInset
    ? Math.max(0, available - host.stackDrop)
    : available;

/**
 * How much lower the stack's drop makes the tallest detent rest, or null when
 * it doesn't reach the height the drop caps.
 */
export const tallestDrop = (
  host: DetentsHost & { readonly detents: ReadonlyArray<ResolvedDetent> }
) => {
  const spec = host.rawDetents[host.rawDetents.length - 1];
  const tallest = host.detents[host.detents.length - 1];
  if (
    spec === undefined ||
    tallest === undefined ||
    host.config?.stacked !== true ||
    !spec.usesStatusBarTopInset
  ) {
    return null;
  }
  const available = availableCardHeight(
    spec,
    host.hostHeight,
    host.statusBarOverlap
  );
  const cap = tallestCardHeight(host, spec, available) + spec.insetBottom;
  return tallest.position >= cap - 0.5 ? host.stackDrop : null;
};

/**
 * The tallest the card gets at a detent. A `content` detent is bounded by the
 * space its insets leave alone, since it is measured from the content region.
 */
const cardHeightBound = (host: DetentsHost, spec: RawDetent) => {
  const available = availableCardHeight(
    spec,
    host.hostHeight,
    host.statusBarOverlap
  );
  const tallest = tallestCardHeight(host, spec, available);
  let bound: number;
  switch (spec.kind) {
    case 'points':
      bound = spec.value;
      break;
    case 'percentage':
      bound = available * spec.value;
      break;
    default:
      bound = tallest;
  }
  return clamp(bound, 0, tallest);
};

/**
 * The height the content wrapper is laid out in: the card's height at the
 * tallest detent. In layout units, so divided by the scale at that detent: a
 * narrow card's region can outgrow the host.
 */
export const contentRegionHeight = (host: DetentsHost) => {
  const tallest = host.rawDetents[host.rawDetents.length - 1];
  if (tallest === undefined) return host.hostHeight;
  const height = cardHeightBound(host, tallest);
  const scale = contentScale(host, tallest);
  return scale > 0 ? height / scale : height;
};

/**
 * How far the surface extends below the host, in layout units, so that once
 * scaled it still covers the card. A card's height and width are linear in the
 * sheet's position between detents, so their ratio peaks at a detent. A detents
 * change can leave the card above all of them, so its current height counts too.
 * A `content` detent counts at its bound rather than its measured height on
 * purpose, matching the native platforms, where a surface following the
 * measurement would be a commit behind a card that grows, showing a gap. One
 * that's too tall is just clipped.
 */
export const surfaceOverflow = (
  host: DetentsHost,
  currentCardLayoutHeight: number
) => {
  let tallest = Math.max(host.hostHeight, currentCardLayoutHeight);
  const lastIndex = host.rawDetents.length - 1;
  let lastDraggableIndex = -1;
  for (let i = lastIndex; i >= 0; i--) {
    if (!host.rawDetents[i]!.programmatic) {
      lastDraggableIndex = i;
      break;
    }
  }
  for (const [index, spec] of host.rawDetents.entries()) {
    const scale = contentScale(host, spec);
    if (scale > 0) {
      let height = cardHeightBound(host, spec);
      if ((index === lastIndex || index === lastDraggableIndex) && height > 0) {
        const room = Math.max(0, host.hostHeight - height - spec.insetBottom);
        height += Math.min(OVERDRAG_LIMIT, room);
      }
      tallest = Math.max(tallest, height / scale);
    }
  }
  return tallest - host.hostHeight;
};

/**
 * How much the content is scaled at a detent: its card's width over the width
 * of the widest card, which the content is laid out against.
 */
export const contentScale = (host: CardLayoutHost, insets: SideInsets) => {
  const width = host.elements?.host.clientWidth ?? 0;
  const widest = cardSpan(host, host.widestCardInsets, width).width;
  if (widest <= 0) return 1;
  return cardSpan(host, insets, width).width / widest;
};

/** The card's horizontal span at a detent's side insets. */
export const cardSpan = (
  host: Pick<CardLayoutHost, 'rawDetents'>,
  insets: SideInsets,
  width: number
) => {
  // Sheet-wide, carried on every detent. The bias is physical: JS resolved
  // `placement` against the document's direction, like `start` and `end`.
  const layout = host.rawDetents[0];
  return placeCard(
    width,
    insets.insetLeft,
    insets.insetRight,
    layout?.maxWidth ?? 0,
    layout?.placementBias ?? 0.5,
    window.devicePixelRatio || 1
  );
};

const measureContentHeight = (host: DetentsHost): number | null => {
  const wrapper = host.elements?.content.firstElementChild;
  if (wrapper == null) return null;
  let marker: Element | null = null;
  for (const child of Array.from(wrapper.children)) {
    if (child.id === CONTENT_HEIGHT_MARKER_NATIVE_ID) {
      marker = child;
      break;
    }
  }
  if (!(marker instanceof HTMLElement) || !(wrapper instanceof HTMLElement)) {
    return null;
  }
  // Layout offsets ignore the sheet's own transform. Rendered rectangles
  // would pick up its sub-pixel translation as noise in the content height,
  // which would re-anchor the sheet, which would move it again.
  const height =
    marker.offsetParent === wrapper
      ? marker.offsetTop
      : marker.offsetTop - wrapper.offsetTop;
  return Number.isFinite(height) && height > 0 ? height : null;
};

export const resolveDetentSpecs = (
  host: DetentsHost
): ResolvedDetent[] | null => {
  const maxHeight = host.hostHeight;
  const measuredContentHeight =
    maxHeight > 0 ? measureContentHeight(host) : null;
  const resolved: ResolvedDetent[] = [];

  for (const [index, spec] of host.rawDetents.entries()) {
    const available = availableCardHeight(
      spec,
      maxHeight,
      host.statusBarOverlap
    );
    let height: number;
    switch (spec.kind) {
      case 'points':
        height = spec.value;
        break;
      case 'percentage':
        height = available * spec.value;
        break;
      default:
        height =
          (measuredContentHeight !== null
            ? measuredContentHeight * contentScale(host, spec)
            : null) ?? unresolvedContentDetentHeight(host, index, maxHeight);
    }
    const resolvedHeight = clamp(
      height,
      0,
      tallestCardHeight(host, spec, available)
    );
    const position = resolvedHeight > 0 ? resolvedHeight + spec.insetBottom : 0;
    const previous = resolved[resolved.length - 1];
    if (previous !== undefined && position < previous.position) {
      if (spec.kind === 'content') {
        resolved.push({ ...previous, programmatic: spec.programmatic });
        continue;
      }
      const message = `Invalid bottom sheet detent at index ${index}: resolved position ${position} is lower than previous detent position ${previous.position}. Detents must be passed in ascending order.`;
      if (host.lastReportedError !== message) {
        host.lastReportedError = message;
        host.emit((callbacks) => callbacks.onError(message));
      }
      return null;
    }
    resolved.push({
      position,
      programmatic: spec.programmatic,
      insetLeft: spec.insetLeft,
      insetRight: spec.insetRight,
      insetBottom: spec.insetBottom,
    });
  }

  host.lastReportedError = null;
  return resolved;
};

const unresolvedContentDetentHeight = (
  host: DetentsHost,
  index: number,
  maxHeight: number
) => {
  for (const spec of host.rawDetents.slice(index + 1)) {
    if (spec.kind === 'content') continue;
    const available = availableCardHeight(
      spec,
      maxHeight,
      host.statusBarOverlap
    );
    const height = spec.kind === 'points' ? spec.value : available * spec.value;
    // Whatever its inset, this detent must not rise above the next one's top.
    return (
      clamp(height, 0, tallestCardHeight(host, spec, available)) +
      spec.insetBottom -
      host.rawDetents[index]!.insetBottom
    );
  }
  return maxHeight;
};

export const isInvalidContentDetentTarget = (
  host: DetentsHost,
  index: number
) => {
  const spec = host.rawDetents[index];
  if (spec === undefined || spec.kind !== 'content') return false;
  return measureContentHeight(host) === null;
};

export const firstOpenPosition = (detents: ReadonlyArray<ResolvedDetent>) =>
  detents.find((detent) => detent.position > 0)?.position ?? 0;

export const areNumbersEqual = (
  a: ReadonlyArray<number>,
  b: ReadonlyArray<number>
) => a.length === b.length && a.every((value, index) => value === b[index]);

export const areShadowsEqual = (
  a: BottomSheetWebConfig['shadows'],
  b: BottomSheetWebConfig['shadows']
) =>
  a.length === b.length &&
  a.every((shadow, index) => {
    const other = b[index]!;
    return (
      shadow.offsetX === other.offsetX &&
      shadow.offsetY === other.offsetY &&
      shadow.blurRadius === other.blurRadius &&
      shadow.spreadDistance === other.spreadDistance &&
      shadow.color === other.color
    );
  });

export const areRawDetentsEqual = (
  a: ReadonlyArray<RawDetent>,
  b: ReadonlyArray<RawDetent>
) =>
  a.length === b.length &&
  a.every(
    (detent, index) =>
      detent.value === b[index]!.value &&
      detent.kind === b[index]!.kind &&
      detent.programmatic === b[index]!.programmatic &&
      detent.usesStatusBarTopInset === b[index]!.usesStatusBarTopInset &&
      detent.insetTop === b[index]!.insetTop &&
      detent.insetLeft === b[index]!.insetLeft &&
      detent.insetRight === b[index]!.insetRight &&
      detent.insetBottom === b[index]!.insetBottom &&
      detent.widestCard === b[index]!.widestCard &&
      detent.maxWidth === b[index]!.maxWidth &&
      detent.placementBias === b[index]!.placementBias
  );

export const areDetentCornerStylesEqual = (
  a: ReadonlyArray<RawDetent>,
  b: ReadonlyArray<RawDetent>
) =>
  a.length === b.length &&
  a.every((detent, index) =>
    areNumbersEqual(detent.cornerRadii ?? [], b[index]!.cornerRadii ?? [])
  );

export const areResolvedDetentsEqual = (
  a: ResolvedDetent[],
  b: ResolvedDetent[]
) =>
  a.length === b.length &&
  a.every(
    (detent, index) =>
      detent.position === b[index]!.position &&
      detent.programmatic === b[index]!.programmatic &&
      detent.insetLeft === b[index]!.insetLeft &&
      detent.insetRight === b[index]!.insetRight &&
      detent.insetBottom === b[index]!.insetBottom
  );
