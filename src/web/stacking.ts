/// <reference lib="dom" />

import { interpolate } from './scrim';
import type {
  BottomSheetWebConfig,
  ResolvedDetent,
  WebStackLevel,
} from './types';

// The level a stacked sheet without levels pushes by: one sheet, as native iOS
// sheets show. JS always passes at least one; this guards a missing prop.
const DEFAULT_LEVELS: ReadonlyArray<WebStackLevel> = [
  { peek: 10, widthInset: 32, dimColor: 'rgba(0, 0, 0, 0.12)' },
];

// How far a sheet is pushed back for `progress`, the covering sheet's linear
// progress towards its tallest detent: the curve measured on native iOS sheets,
// which push back quickly at first and ease into the end.
const easedStackProgress = (progress: number) =>
  // 1.38p - 0.38p², written to land exactly on 0 and 1.
  progress + 0.38 * progress * (1 - progress);

/** The controller's state and effects that stacking reads and drives. */
export type StackSheet = {
  readonly config: BottomSheetWebConfig | null;
  readonly hasLaidOut: boolean;
  readonly detents: ResolvedDetent[];
  readonly targetIndex: number;
  readonly hostHeight: number;
  readonly translateY: number;
  /** The host's place on the page, as of its last layout. */
  readonly hostRect: DOMRect | null;
  /** Whether the host shows, rather than sitting in a `display: none` screen. */
  readonly isHostShown: boolean;
  /** The sides of the sheet's column (see `maxWidth`) on the page. */
  readonly columnSides: { left: number; right: number };
  /**
   * How much lower the stack's drop makes the tallest detent rest, or null when
   * it doesn't reach the height the drop caps.
   */
  readonly tallestDrop: number | null;
  /** The card's left and right edges at a sheet position. */
  cardSides(position: number): { left: number; right: number };
  /**
   * Scales the sheet about a point on its top edge and moves it up by `shift`
   * (down when negative). Null puts it back.
   */
  setStackTransform(
    transform: { scale: number; originX: number; shift: number } | null
  ): void;
  /**
   * Dims the card while stacked sheets cover it: a color, faded by `opacity`,
   * and over it a second one the dim crossfades to, faded by `overOpacity`.
   */
  setStackDim(
    color: WebStackLevel['dimColor'] | null,
    opacity: number,
    overColor?: WebStackLevel['dimColor'] | null,
    overOpacity?: number
  ): void;
  /**
   * How much of the scrim is painted, in 0-1. A stacked sheet leaves the
   * background to the sheet beneath it, which dims it already.
   */
  setScrimPaint(opacity: number): void;
  /**
   * How much lower a stacked sheet's card stops below the default top inset,
   * so the edges of the sheets beneath it show. Re-resolves its detents when
   * it changes.
   */
  setStackDrop(drop: number): void;
};

// A `stacked` modal sheet pushes back the open modal sheets beneath it, as
// native iOS sheets do: each is scaled down about its top edge and moved so its
// edge peeks out above the sheet in front of it. The provider's levels say how:
// the nearest sheet beneath takes the first level, the next one the second,
// and sheets deeper than the last level are pushed back as far as it, so they
// hide behind it. The pushes of the stacked sheets above a sheet blend by
// depth (see `foldStackPushes`), so every sheet beneath a dragged one moves
// with it at once, whatever sits between them.
//
// The sheet beneath never moves on its own clock: its transform is a function
// of the positions of the sheets above, applied in the frame they move in.
//
// Dimming follows native sheets too: a covered card is dimmed on its own, and a
// stacked sheet leaves the background to the scrim of the sheet beneath it, so
// the background is dimmed once however many sheets are open.

// Every attached sheet. Few enough that each update walks them all.
const sheets: StackSheet[] = [];

// The detent each sheet last rested open at. A sheet that closes beneath the
// sheets above is still placed as if it rested there, so it doesn't jump.
const lastOpenIndexes = new WeakMap<StackSheet, number>();

type DimLayer = { color: WebStackLevel['dimColor']; opacity: number };

/**
 * How a covered sheet is dimmed by the stacked sheets above it, given the
 * levels each dims it with at its depth beneath them and how much each counts:
 * the nearest by how open it is, deeper ones by how far they push it back. As
 * on native iOS, the dim follows the depth under the topmost open sheet: it
 * crossfades from the shallower level to the deeper one as each sheet above
 * opens, whatever detent it rests at, so dragging a sheet never jumps it.
 * Returns the base layer and the one fading in over it.
 */
export const foldStackDims = (
  dims: ReadonlyArray<{ depth: number; color: DimLayer['color']; open: number }>
): { base: DimLayer; over: DimLayer | null } | null => {
  const sorted = [...dims].sort((a, b) => a.depth - b.depth || a.open - b.open);
  const first = sorted[0];
  if (first === undefined) return null;
  let base: DimLayer = { color: first.color, opacity: first.open };
  let over: DimLayer | null = null;
  for (const dim of sorted.slice(1)) {
    if (dim.open <= 0) continue;
    // Two sheets moving at once: the one further along takes over.
    if (over !== null)
      base = over.opacity >= 0.5 ? { ...over, opacity: 1 } : base;
    if (dim.open >= 1) {
      base = { color: dim.color, opacity: 1 };
      over = null;
    } else {
      over = { color: dim.color, opacity: dim.open };
    }
  }
  return {
    base: {
      color: base.color,
      opacity: base.opacity * (over === null ? 1 : 1 - over.opacity),
    },
    over,
  };
};

export const setStackRegistration = (
  sheet: StackSheet,
  isRegistered: boolean
) => {
  const index = sheets.indexOf(sheet);
  if (isRegistered === (index !== -1)) return;
  if (isRegistered) {
    sheets.push(sheet);
  } else {
    sheets.splice(index, 1);
    sheet.setStackTransform(null);
    sheet.setStackDim(null, 0);
    sheet.setScrimPaint(1);
  }
  applyStacks();
};

const isParticipant = (sheet: StackSheet) =>
  sheet.config !== null &&
  sheet.config.modal &&
  sheet.hasLaidOut &&
  sheet.detents.length > 0 &&
  sheet.hostRect !== null &&
  sheet.isHostShown;

const isStacked = (sheet: StackSheet) => sheet.config?.stacked === true;

const levelsOf = (sheet: StackSheet) => {
  const levels = sheet.config?.stackLevels;
  return levels && levels.length > 0 ? levels : DEFAULT_LEVELS;
};

/** Overlays above portal sheets, then by when each last opened. */
const isAbove = (sheet: StackSheet, other: StackSheet) => {
  const a = sheet.config!;
  const b = other.config!;
  return a.windowOverlay === b.windowOverlay
    ? a.openOrder > b.openOrder
    : a.windowOverlay;
};

/**
 * Where the card's top rests once the sheet settles. The push reads this
 * rather than the moving position, so two sheets never chase each other.
 */
const restingPosition = (sheet: StackSheet) =>
  sheet.detents[sheet.targetIndex]?.position ?? 0;

/**
 * How open a sheet is, from closed (0) to any open detent (1), and in between
 * as it moves: how far it dims what it covers.
 */
const openProgress = (sheet: StackSheet) =>
  interpolate(
    sheet.hostHeight - sheet.translateY,
    sheet.detents,
    sheet.detents.map((detent) => (detent.position > 0 ? 1 : 0))
  );

/**
 * Where the card's top rests while the sheet is open, or last rested if it is
 * closing.
 */
const openRestingPosition = (sheet: StackSheet) => {
  if (restingPosition(sheet) > 0) return restingPosition(sheet);
  const index = lastOpenIndexes.get(sheet) ?? sheet.detents.length - 1;
  return sheet.detents[index]?.position ?? 0;
};

/** Whether the columns of two sheets share any width. */
const columnsOverlap = (sheet: StackSheet, other: StackSheet) => {
  const a = sheet.columnSides;
  const b = other.columnSides;
  return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5;
};

/**
 * Only sheets whose hosts fill the same area stack, so their positions compare
 * directly, and only where one can cover the other: not side by side.
 */
const sharesArea = (sheet: StackSheet, other: StackSheet) => {
  const a = sheet.hostRect!;
  const b = other.hostRect!;
  return (
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5 &&
    columnsOverlap(sheet, other)
  );
};

/**
 * How far a stacked sheet reaches one beneath it past the sheets between them
 * that don't stack, from fully (1) to not at all (0). Such a sheet bounds the
 * stack while it is open, and lets go of it as far as it is closed. `rests` is
 * whether none of them rests open. Null once one of them is fully open.
 */
const reachPast = (
  above: StackSheet,
  beneath: StackSheet,
  participants: StackSheet[]
): { reach: number; rests: boolean } | null => {
  let reach = 1;
  let rests = true;
  for (const other of participants) {
    if (
      isStacked(other) ||
      !isAbove(above, other) ||
      !isAbove(other, beneath) ||
      !columnsOverlap(other, beneath)
    ) {
      continue;
    }
    const open = openProgress(other);
    const restsOpen = restingPosition(other) > 0;
    if (restsOpen && open >= 1) return null;
    if (restsOpen) rests = false;
    reach = Math.min(reach, 1 - open);
  }
  return { reach, rests };
};

/** A sheet beneath a stacked one. */
type Beneath = {
  sheet: StackSheet;
  /** How far the stacked sheet reaches it (see `reachPast`). */
  reach: number;
  /** Whether it rests open, within the stacked sheet's reach. */
  rests: boolean;
};

/**
 * The sheets a stacked sheet pushes back, nearest first: the stacked ones
 * beneath it in the same area that rest open, or that are still closing. A
 * sheet whose provider doesn't stack is left alone.
 */
const sheetsBeneath = (
  above: StackSheet,
  participants: StackSheet[]
): Beneath[] =>
  participants
    .filter(
      (other) =>
        other !== above &&
        isStacked(other) &&
        isAbove(above, other) &&
        sharesArea(above, other) &&
        (restingPosition(other) > 0 || openProgress(other) > 0)
    )
    .sort((a, b) => (isAbove(a, b) ? -1 : 1))
    .flatMap((sheet) => {
      const past = reachPast(above, sheet, participants);
      if (past === null) return [];
      const rests = past.rests && restingPosition(sheet) > 0;
      return [{ sheet, reach: past.reach, rests }];
    });

/**
 * How many sheets these count as in a stack. One that opens or closes counts
 * only as far as it is open, so the sheets around it ease to their new levels.
 */
const countOpen = (stack: ReadonlyArray<Beneath>) =>
  stack.reduce(
    (total, { sheet, reach }) => total + openProgress(sheet) * reach,
    0
  );

/**
 * The peeks of the first `count` levels together, the last one repeating. A
 * fraction of a level adds that much of its peek.
 */
const peekThrough = (levels: ReadonlyArray<WebStackLevel>, count: number) => {
  let total = 0;
  for (let i = 0; i < count; i++) {
    total +=
      levels[Math.min(i, levels.length - 1)]!.peek * Math.min(count - i, 1);
  }
  return total;
};

/**
 * Whether the level `depth` places down sits further back than the one before
 * it, rather than right behind it, so a card slides on its way there.
 */
const slidesToLevel = (levels: ReadonlyArray<WebStackLevel>, depth: number) => {
  const level = levels[depth];
  const previous = levels[depth - 1];
  return (
    level !== undefined &&
    previous !== undefined &&
    (level.peek > 0 || level.widthInset !== previous.widthInset)
  );
};

/**
 * How much lower a stacked sheet stops so the edges beneath it show: the
 * peeks of the levels the open sheets beneath it take, none without any.
 */
const stackDrop = (sheet: StackSheet, beneath: number) => {
  const levels = levelsOf(sheet);
  return peekThrough(levels, Math.min(beneath, levels.length));
};

/**
 * How far a sheet's tallest detent is off from where the stack places its top.
 * The drop changes at once when a sheet beneath starts closing, while the stack
 * eases it as that sheet closes.
 */
const tallestLift = (sheet: StackSheet, beneath: number) =>
  sheet.tallestDrop === null
    ? 0
    : sheet.tallestDrop - stackDrop(sheet, beneath);

const tallestPosition = (sheet: StackSheet) =>
  Math.max(0, ...sheet.detents.map((detent) => detent.position));

type Push = {
  /**
   * How many open sheets are in between, a fraction while one of them opens or
   * closes.
   */
  depth: number;
  /** The eased progress towards the full push, in 0-1. */
  progress: number;
  /** How much narrower the card is drawn once the push is full. */
  widthInset: number;
  /** How far the card's top moves up, or down when negative. */
  shift: number;
  /** The shift once the push is full, at the pushing sheet's tallest detent. */
  fullShift: number;
  /**
   * What the pushing sheet dims the card with: its level at the card's depth,
   * and the next one as far as the card is on its way there.
   */
  dims: { depth: number; color: WebStackLevel['dimColor']; open: number }[];
};

/**
 * How far a covered sheet is pushed back by the stacked sheets above it, given
 * each one's push at its depth beneath it. The nearest sheet's push is the
 * base, and each deeper level takes over from it as its sheet's push grows,
 * so every sheet beneath moves at once with the one being dragged rather than
 * waiting for its push to overtake the nearer one. Returns how much narrower
 * the card is drawn and how far it moves up.
 */
export const foldStackPushes = (
  pushes: ReadonlyArray<{
    depth: number;
    progress: number;
    widthInset: number;
    shift: number;
    fullShift: number;
  }>
): { inset: number; shift: number } | null => {
  // At equal depths the weaker push folds first, so the stronger one wins
  // whichever sheet registered first.
  const sorted = [...pushes].sort(
    (a, b) => a.depth - b.depth || a.progress - b.progress
  );
  const first = sorted[0];
  if (first === undefined) return null;
  let inset = first.progress * first.widthInset;
  let shift = first.shift;
  for (const push of sorted.slice(1)) {
    const weight = Math.min(Math.max(push.progress, 0), 1);
    inset = inset * (1 - weight) + push.widthInset * weight;
    shift = shift * (1 - weight) + push.fullShift * weight;
  }
  return { inset, shift };
};

/**
 * How far a stacked sheet, at its current position, pushes back the sheet
 * `depth` places beneath it, of those `beneath`, whose card rests at `resting`.
 * Only its tallest detent pushes, as only a native sheet's large detent pushes
 * back the one beneath, once it reaches the strip the fan's edges peek out of;
 * the push is interpolated between detents by its position, like a scrim
 * opacity. The sheet's edge goes `peek`s of the levels up to its own above the
 * stacked sheet's top. A closed sheet pushes nothing, and a closing one fades
 * its push out as it goes. All of it counts only as far as the stacked sheet
 * reaches the one beneath (see `reachPast`).
 */
const stackPush = (
  above: StackSheet,
  depth: number,
  beneath: ReadonlyArray<Beneath>,
  resting: number,
  reach: number
): Push => {
  const levels = levelsOf(above);
  const last = levels.length - 1;
  const placed = Math.min(depth, last);
  const index = Math.floor(placed);
  const toNext = placed - index;
  const level = levels[index]!;
  const next = levels[Math.min(index + 1, last)]!;
  const fan = stackDrop(above, beneath.length);
  const edge = peekThrough(levels, placed + 1);
  const tallest = tallestPosition(above);
  const top = tallest + tallestLift(above, countOpen(beneath));
  const covers = above.detents.map(
    (detent) =>
      detent.position > 0 &&
      detent.position === tallest &&
      top + fan - resting >= -0.5
  );
  const fullShift = Math.min(top + edge - resting, edge);
  const position = above.hostHeight - above.translateY;
  const progress =
    reach *
    easedStackProgress(
      interpolate(
        position,
        above.detents,
        covers.map((cover) => (cover ? 1 : 0))
      )
    );
  const open = reach * openProgress(above);
  // The nearest sheet above dims by how open it is, as native sheets do; each
  // deeper level darkens the card as far as its sheet pushes it back, so a
  // card darkens while it slides further back. One that stays right behind the
  // card in front, as with the default levels, darkens as the sheet opens.
  const dimAt = (at: number) =>
    slidesToLevel(levels, at) ? Math.min(Math.max(progress, 0), 1) : open;
  const dims = [{ depth: index, color: level.dimColor, open: dimAt(index) }];
  if (toNext > 0) {
    dims.push({
      depth: index + 1,
      color: next.dimColor,
      open: toNext * dimAt(index + 1),
    });
  }
  return {
    depth,
    progress,
    widthInset:
      level.widthInset + (next.widthInset - level.widthInset) * toNext,
    shift:
      reach *
      interpolate(
        position,
        above.detents,
        covers.map((cover) => (cover ? fullShift : 0))
      ),
    fullShift: covers.some(Boolean) ? fullShift : 0,
    dims,
  };
};

/**
 * Pushes the sheet back by the blended pushes of the `stacked` sheets above
 * it, and dims it with their levels. Returns the stacked sheets above it, with
 * how far each reaches it.
 */
const follow = (
  sheet: StackSheet,
  participants: StackSheet[],
  beneathOf: Map<StackSheet, Beneath[]>
) => {
  const above =
    isParticipant(sheet) && isStacked(sheet)
      ? participants.flatMap((other) => {
          if (
            other === sheet ||
            !isStacked(other) ||
            !isAbove(other, sheet) ||
            !sharesArea(other, sheet)
          ) {
            return [];
          }
          const past = reachPast(other, sheet, participants);
          return past === null ? [] : [{ sheet: other, reach: past.reach }];
        })
      : [];
  // The push reads where the sheet rests, and a closing one where it did.
  const rest = openRestingPosition(sheet);
  const isTallest = rest === tallestPosition(sheet);
  const resting =
    rest +
    (isTallest ? tallestLift(sheet, countOpen(beneathOf.get(sheet) ?? [])) : 0);
  const pushes: Push[] = [];
  for (const { sheet: other, reach } of above) {
    const beneath = beneathOf.get(other) ?? [];
    const place = beneath.findIndex((entry) => entry.sheet === sheet);
    if (place === -1) continue;
    const depth = countOpen(beneath.slice(0, place));
    pushes.push(stackPush(other, depth, beneath, resting, reach));
  }
  const folded = foldStackPushes(pushes);
  if (folded === null) {
    sheet.setStackDim(null, 0);
    sheet.setStackTransform(null);
    return above;
  }
  const dim = foldStackDims(pushes.flatMap((push) => push.dims))!;
  sheet.setStackDim(
    dim.base.color,
    dim.base.opacity,
    dim.over?.color ?? null,
    dim.over?.opacity ?? 0
  );

  const { inset, shift } = folded;
  const { left, right } = sheet.cardSides(rest);
  const width = right - left;
  const scale = width > inset ? 1 - inset / width : 1;
  sheet.setStackTransform(
    scale >= 1 && shift === 0
      ? null
      : { scale, originX: (left + right) / 2, shift }
  );
  return above;
};

/**
 * Brings the stack up to date after a sheet moved. Free while no sheet is
 * stacked.
 */
export const updateStacks = () => {
  if (sheets.some(isStacked)) {
    applyStacks();
  }
};

/**
 * Finds how far every sheet is pushed back and dimmed again, and how low each
 * stacked sheet stops, and brings them up to date. Also run when a sheet's
 * props change, which is when the last stacked sheet can go, to put the others
 * back, or the levels change.
 */
export const applyStacks = () => {
  const participants = sheets.filter(isParticipant);
  const beneathOf = new Map<StackSheet, Beneath[]>();
  for (const sheet of participants) {
    if (restingPosition(sheet) > 0) {
      lastOpenIndexes.set(sheet, sheet.targetIndex);
    }
    if (isStacked(sheet)) {
      beneathOf.set(sheet, sheetsBeneath(sheet, participants));
    }
  }
  for (const sheet of sheets) {
    if (!isStacked(sheet)) {
      sheet.setStackDrop(0);
    } else if (beneathOf.has(sheet)) {
      const resting = beneathOf.get(sheet)!.filter(({ rests }) => rests);
      sheet.setStackDrop(stackDrop(sheet, resting.length));
    }
    // A stacked sheet not laid out yet keeps its first guess, so one that
    // opens over open sheets doesn't open taller and then settle lower.
  }
  // How open the sheets beneath each stacked sheet are, which dim the
  // background already.
  const openBeneath = new Map<StackSheet, number>();
  for (const sheet of sheets) {
    const open = openProgress(sheet);
    const followed = follow(sheet, participants, beneathOf);
    for (const { sheet: above, reach } of followed) {
      const dimmed = open * reach;
      openBeneath.set(above, Math.max(openBeneath.get(above) ?? 0, dimmed));
    }
  }
  for (const sheet of sheets) {
    sheet.setScrimPaint(1 - (openBeneath.get(sheet) ?? 0));
  }
};
