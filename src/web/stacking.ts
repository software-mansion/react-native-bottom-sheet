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

// The color each covered sheet was last dimmed with, kept while it closes
// beneath the sheets above: it then takes no push, but its dim still fades
// with them rather than going at once.
const lastDimColors = new WeakMap<StackSheet, WebStackLevel['dimColor']>();

type DimLayer = { color: WebStackLevel['dimColor']; opacity: number };

/**
 * How a covered sheet is dimmed by the stacked sheets above it, given the
 * level each dims it with at its depth beneath them and how much each counts:
 * the nearest by how open it is, deeper ones by how far they push it back. As
 * on native iOS, the dim follows the depth under the topmost open sheet: it
 * crossfades from the shallower level to the deeper one as each sheet above
 * opens, whatever detent it rests at, so dragging a sheet never jumps it.
 * Returns the base layer and the one fading in over it.
 */
export const foldStackDims = (
  dims: ReadonlyArray<{ depth: number; color: DimLayer['color']; open: number }>
): { base: DimLayer; over: DimLayer | null } | null => {
  const sorted = [...dims].sort((a, b) => a.depth - b.depth);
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
  sheet.hostRect !== null;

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

/** Only sheets that fill the same area stack; positions compare directly. */
const fillSameArea = (sheet: StackSheet, other: StackSheet) => {
  const a = sheet.hostRect!;
  const b = other.hostRect!;
  return (
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5
  );
};

/**
 * The open sheets a stacked sheet pushes back, nearest first: the stacked
 * ones beneath it in the same area that rest open. A sheet whose provider
 * doesn't stack is left alone.
 */
const sheetsBeneath = (above: StackSheet, participants: StackSheet[]) =>
  participants
    .filter(
      (other) =>
        other !== above &&
        isStacked(other) &&
        isAbove(above, other) &&
        fillSameArea(above, other) &&
        restingPosition(other) > 0
    )
    .sort((a, b) => (isAbove(a, b) ? -1 : 1));

/** The peeks of the first `count` levels together, the last one repeating. */
const peekThrough = (levels: ReadonlyArray<WebStackLevel>, count: number) => {
  let total = 0;
  for (let i = 0; i < count; i++) {
    total += levels[Math.min(i, levels.length - 1)]!.peek;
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

type Push = {
  /** The eased progress towards the full push, in 0-1. */
  progress: number;
  /** How far the card's top moves up, or down when negative. */
  shift: number;
  level: WebStackLevel;
  /** How open the pushing sheet is, which fades the dim. */
  open: number;
  /** Whether the card slides further back to this push's level. */
  slides: boolean;
  /** The shift once the push is full, at the pushing sheet's tallest detent. */
  fullShift: number;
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
 * `depth` places beneath it, whose card rests at `resting`. Only its tallest
 * detent pushes, as only a native sheet's large detent pushes back the one
 * beneath, once it reaches the strip the fan's edges peek out of; the push is
 * interpolated between detents by its position, like a scrim opacity. The
 * sheet's edge goes `peek`s of the levels up to its own above the stacked
 * sheet's top. A closed sheet pushes nothing, and a closing one fades its push
 * out as it goes.
 */
const stackPush = (
  above: StackSheet,
  depth: number,
  beneath: number,
  resting: number
): Push => {
  const levels = levelsOf(above);
  const index = Math.min(depth, levels.length - 1);
  const fan = peekThrough(levels, Math.min(beneath, levels.length));
  const edge = peekThrough(levels, index + 1);
  const tallest = Math.max(0, ...above.detents.map((d) => d.position));
  const covers = above.detents.map(
    (detent) =>
      detent.position > 0 &&
      detent.position === tallest &&
      detent.position + fan - resting >= 0
  );
  const position = above.hostHeight - above.translateY;
  return {
    progress: easedStackProgress(
      interpolate(
        position,
        above.detents,
        covers.map((cover) => (cover ? 1 : 0))
      )
    ),
    shift: interpolate(
      position,
      above.detents,
      above.detents.map((detent, i) =>
        covers[i] ? Math.min(detent.position + edge - resting, edge) : 0
      )
    ),
    level: levels[index]!,
    open: openProgress(above),
    slides: slidesToLevel(levels, depth),
    fullShift: covers.some(Boolean)
      ? Math.min(tallest + edge - resting, edge)
      : 0,
  };
};

/**
 * Pushes the sheet back by the blended pushes of the `stacked` sheets above
 * it, and dims it with their levels. Returns the stacked sheets above it.
 */
const follow = (
  sheet: StackSheet,
  participants: StackSheet[],
  beneathOf: Map<StackSheet, StackSheet[]>
) => {
  const above =
    isParticipant(sheet) && isStacked(sheet)
      ? participants.filter(
          (other) =>
            other !== sheet &&
            isStacked(other) &&
            isAbove(other, sheet) &&
            fillSameArea(other, sheet)
        )
      : [];
  // A sheet that is closing is not pushed: the push reads where it rests.
  const resting = restingPosition(sheet);
  const pushes: (Push & { depth: number })[] = [];
  for (const other of above) {
    const beneath = beneathOf.get(other) ?? [];
    const depth = beneath.indexOf(sheet);
    if (depth === -1) continue;
    const push = stackPush(other, depth, beneath.length, resting);
    pushes.push({ ...push, depth });
  }
  const folded = foldStackPushes(
    pushes.map((push) => ({ ...push, widthInset: push.level.widthInset }))
  );
  if (folded === null) {
    const lastColor = lastDimColors.get(sheet);
    if (resting <= 0 && lastColor !== undefined && above.length > 0) {
      sheet.setStackDim(lastColor, Math.max(...above.map(openProgress)));
    } else {
      lastDimColors.delete(sheet);
      sheet.setStackDim(null, 0);
    }
    sheet.setStackTransform(null);
    return above;
  }
  // The nearest sheet above dims by how open it is, as native sheets do; each
  // deeper level darkens the card as far as its sheet pushes it back, so a
  // card darkens while it slides further back. One that stays right behind the
  // card in front, as with the default levels, darkens as the sheet opens.
  const nearest = Math.min(...pushes.map((push) => push.depth));
  const dim = foldStackDims(
    pushes.map((push) => ({
      depth: push.depth,
      color: push.level.dimColor,
      open:
        push.depth === nearest || !push.slides
          ? push.open
          : Math.min(Math.max(push.progress, 0), 1),
    }))
  )!;
  lastDimColors.set(
    sheet,
    dim.over !== null && dim.over.opacity >= 0.5
      ? dim.over.color
      : dim.base.color
  );
  sheet.setStackDim(
    dim.base.color,
    dim.base.opacity,
    dim.over?.color ?? null,
    dim.over?.opacity ?? 0
  );

  const { inset, shift } = folded;
  const { left, right } = sheet.cardSides(resting);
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
  const beneathOf = new Map<StackSheet, StackSheet[]>();
  for (const sheet of participants) {
    if (isStacked(sheet)) {
      beneathOf.set(sheet, sheetsBeneath(sheet, participants));
    }
  }
  for (const sheet of sheets) {
    if (!isStacked(sheet)) {
      sheet.setStackDrop(0);
    } else if (beneathOf.has(sheet)) {
      sheet.setStackDrop(stackDrop(sheet, beneathOf.get(sheet)!.length));
    }
    // A stacked sheet not laid out yet keeps its first guess, so one that
    // opens over open sheets doesn't open taller and then settle lower.
  }
  // How open the sheets beneath each stacked sheet are, which dim the
  // background already.
  const openBeneath = new Map<StackSheet, number>();
  for (const sheet of sheets) {
    const open = openProgress(sheet);
    for (const above of follow(sheet, participants, beneathOf)) {
      openBeneath.set(above, Math.max(openBeneath.get(above) ?? 0, open));
    }
  }
  for (const sheet of sheets) {
    sheet.setScrimPaint(1 - (openBeneath.get(sheet) ?? 0));
  }
};
