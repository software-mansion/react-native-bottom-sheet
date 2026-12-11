/// <reference types="bun" />
/// <reference lib="dom" />

import { afterEach, beforeAll, describe, expect, mock, test } from 'bun:test';

import type { StackSheet } from '../web/stacking';
import type { BottomSheetWebConfig, WebStackLevel } from '../web/types';

// Just enough of React Native for level resolution, which only processes the
// dim colors.
mock.module('react-native', () => ({
  I18nManager: { isRTL: false, doLeftAndRightSwapInRTL: true },
  Platform: { OS: 'ios' },
  // Bun shares module mocks across test files, so this matches theirs.
  processColor: (color: unknown) => (color === 'nope' ? null : color),
  StyleSheet: { flatten: (style: unknown) => style },
}));

// React Native's dev flag, which the level warnings check.
(globalThis as { __DEV__?: boolean }).__DEV__ = true;

let applyStacks: typeof import('../web/stacking').applyStacks;
let setStackRegistration: typeof import('../web/stacking').setStackRegistration;
let foldStackPushes: typeof import('../web/stacking').foldStackPushes;
let resolveStackLevels: typeof import('../stackLevels').resolveStackLevels;

beforeAll(async () => {
  ({ applyStacks, foldStackPushes, setStackRegistration } =
    await import('../web/stacking'));
  ({ resolveStackLevels } = await import('../stackLevels'));
});

const HOST_HEIGHT = 874;
const WIDTH = 402;
// The card's top on the default top inset, as a height above the host's bottom.
const FULL = HOST_HEIGHT - 62;

type FakeSheet = StackSheet & {
  drop: number;
  transform: { scale: number; originX: number; shift: number } | null;
  dim: { color: unknown; opacity: number };
  dimOver: { color: unknown; opacity: number };
  scrimPaint: number;
  moveTo(position: number): void;
};

const makeSheet = (options: {
  openOrder: number;
  /** Resting position of the open detent: the card's top above the bottom. */
  open: number;
  /** A shorter detent under the open one, if any. */
  shorter?: number;
  stacked?: boolean;
  stackLevels?: ReadonlyArray<WebStackLevel>;
  windowOverlay?: boolean;
  /** The sides of the sheet's column, the whole host without any. */
  column?: { left: number; right: number };
}): FakeSheet => {
  const positions = [
    0,
    ...(options.shorter ? [options.shorter] : []),
    options.open,
  ];
  const sheet: FakeSheet = {
    config: {
      modal: true,
      windowOverlay: options.windowOverlay ?? false,
      openOrder: options.openOrder,
      stacked: options.stacked ?? true,
      stackLevels: options.stackLevels ?? [],
    } as unknown as BottomSheetWebConfig,
    hasLaidOut: true,
    detents: positions.map((position) => ({
      position,
      programmatic: false,
      insetLeft: 0,
      insetRight: 0,
      insetBottom: 0,
    })),
    targetIndex: positions.length - 1,
    hostHeight: HOST_HEIGHT,
    translateY: HOST_HEIGHT - options.open,
    hostRect: { left: 0, top: 0, width: WIDTH, height: HOST_HEIGHT } as DOMRect,
    isHostShown: true,
    columnSides: options.column ?? { left: 0, right: WIDTH },
    cardSides: () => ({ left: 0, right: WIDTH }),
    drop: 0,
    tallestDrop: null,
    transform: null,
    dim: { color: null, opacity: 0 },
    dimOver: { color: null, opacity: 0 },
    scrimPaint: 1,
    setStackTransform(transform) {
      sheet.transform = transform;
    },
    setStackDim(color, opacity, overColor = null, overOpacity = 0) {
      sheet.dim = { color, opacity };
      sheet.dimOver = { color: overColor, opacity: overOpacity };
    },
    setScrimPaint(opacity) {
      sheet.scrimPaint = opacity;
    },
    setStackDrop(drop) {
      sheet.drop = drop;
    },
    moveTo(position) {
      (sheet as { translateY: number }).translateY = HOST_HEIGHT - position;
      (sheet as { targetIndex: number }).targetIndex = sheet.detents.findIndex(
        (detent) => detent.position === position
      );
    },
  };
  return sheet;
};

const registered: FakeSheet[] = [];
const register = (...sheets: FakeSheet[]) => {
  for (const sheet of sheets) {
    registered.push(sheet);
    setStackRegistration(sheet, true);
  }
  applyStacks();
};

afterEach(() => {
  for (const sheet of registered.splice(0)) {
    setStackRegistration(sheet, false);
  }
});

const DEFAULT: WebStackLevel = {
  peek: 10,
  widthInset: 32,
  dimColor: 'rgba(0, 0, 0, 0.12)',
};

const NATIVE: WebStackLevel[] = [
  DEFAULT,
  { peek: 0, widthInset: 32, dimColor: 'rgba(0, 0, 0, 0.16)' },
];

const FAN3: WebStackLevel[] = [
  { peek: 10, widthInset: 32, dimColor: 'rgba(0, 0, 0, 0.12)' },
  { peek: 8, widthInset: 56, dimColor: 'rgba(0, 0, 0, 0.16)' },
  { peek: 6, widthInset: 76, dimColor: 'rgba(0, 0, 0, 0.2)' },
];

describe('resolveStackLevels', () => {
  test('uses the native look for none or an empty list', () => {
    expect(resolveStackLevels(undefined)).toEqual(NATIVE);
    expect(resolveStackLevels([])).toEqual(NATIVE);
  });

  test('fills omitted fields from the defaults', () => {
    expect(resolveStackLevels([{ peek: 4 }, { widthInset: 0 }])).toEqual([
      { ...DEFAULT, peek: 4 },
      { ...DEFAULT, widthInset: 0 },
    ]);
  });

  test('keeps at most 5 levels, with a warning', () => {
    const warn = console.warn;
    const warnings: unknown[] = [];
    console.warn = (message: unknown) => warnings.push(message);
    try {
      expect(
        resolveStackLevels(Array.from({ length: 7 }, () => ({})))
      ).toHaveLength(5);
    } finally {
      console.warn = warn;
    }
    expect(warnings).toHaveLength(1);
  });

  test('throws on invalid values, naming the level and key', () => {
    expect(() => resolveStackLevels([{}, { peek: -1 }])).toThrow(
      'stackLevels[1]: `peek`'
    );
    expect(() => resolveStackLevels([{ widthInset: Number.NaN }])).toThrow(
      'stackLevels[0]: `widthInset`'
    );
    expect(() => resolveStackLevels([{ dimColor: 'nope' }])).toThrow(
      'stackLevels[0]: `dimColor`'
    );
  });
});

describe('foldStackPushes', () => {
  test('folds pushes at the same depth the same way in any order', () => {
    const weak = {
      depth: 1,
      progress: 0.25,
      widthInset: 32,
      shift: 2,
      fullShift: 10,
    };
    const strong = {
      depth: 1,
      progress: 1,
      widthInset: 56,
      shift: 18,
      fullShift: 18,
    };
    const fold = foldStackPushes([weak, strong]);
    expect(foldStackPushes([strong, weak])).toEqual(fold);
    expect(fold).toEqual({ inset: 56, shift: 18 });
  });
});

describe('applyStacks', () => {
  test('matches the native look with the default level', () => {
    const beneath = makeSheet({ openOrder: 1, open: FULL });
    const stacked = makeSheet({
      openOrder: 2,
      open: FULL - 10,
      stacked: true,
      stackLevels: [DEFAULT],
    });
    register(beneath, stacked);
    expect(stacked.drop).toBe(10);
    // It shrinks in place, its edge 10 points above the stacked sheet.
    expect(beneath.transform?.shift).toBeCloseTo(0, 6);
    expect(beneath.transform?.scale).toBeCloseTo(1 - 32 / WIDTH, 6);
    expect(beneath.dim).toEqual({ color: DEFAULT.dimColor, opacity: 1 });
    expect(stacked.scrimPaint).toBe(0);
  });

  test('shifts the sheet beneath up when the stacked sheet rises above the default inset', () => {
    const beneath = makeSheet({ openOrder: 1, open: FULL });
    const stacked = makeSheet({
      openOrder: 2,
      open: FULL,
      stacked: true,
      stackLevels: [DEFAULT],
    });
    register(beneath, stacked);
    expect(beneath.transform?.shift).toBeCloseTo(10, 6);
  });

  test('fans the sheets beneath out by level', () => {
    const a = makeSheet({ openOrder: 1, open: FULL });
    const b = makeSheet({ openOrder: 2, open: FULL });
    const c = makeSheet({ openOrder: 3, open: FULL });
    const top = makeSheet({
      openOrder: 4,
      open: FULL - 24,
      stacked: true,
      stackLevels: FAN3,
    });
    register(a, b, c, top);
    expect(top.drop).toBe(24);
    // Each edge peeks out its level's `peek` above the one in front, the
    // deepest at the default inset: c moves down 14, b down 6.
    expect(c.transform?.shift).toBeCloseTo(-14, 6);
    expect(b.transform?.shift).toBeCloseTo(-6, 6);
    expect(a.transform?.shift).toBeCloseTo(0, 6);
    expect(c.transform?.scale).toBeCloseTo(370 / WIDTH, 6);
    expect(b.transform?.scale).toBeCloseTo(346 / WIDTH, 6);
    expect(a.transform?.scale).toBeCloseTo(326 / WIDTH, 6);
    expect(c.dim.color).toBe(FAN3[0]!.dimColor);
    expect(a.dim.color).toBe(FAN3[2]!.dimColor);
  });

  test('drops only as far as the levels the open sheets beneath take', () => {
    const beneath = makeSheet({ openOrder: 1, open: FULL });
    const top = makeSheet({
      openOrder: 2,
      open: FULL - 10,
      stacked: true,
      stackLevels: FAN3,
    });
    register(beneath, top);
    expect(top.drop).toBe(10);
    expect(beneath.transform?.shift).toBeCloseTo(0, 6);
  });

  test('does not drop a sheet with no open sheet beneath it', () => {
    const lone = makeSheet({ openOrder: 1, open: FULL - 10 });
    register(lone);
    expect(lone.drop).toBe(0);

    const top = makeSheet({ openOrder: 2, open: FULL - 10 });
    register(top);
    expect(top.drop).toBe(10);
    // Once the sheet beneath closes, the top one rises again.
    lone.moveTo(0);
    applyStacks();
    expect(top.drop).toBe(0);
    expect(lone.drop).toBe(0);
  });

  test('leaves sheets that are not stacked alone', () => {
    const beneath = makeSheet({ openOrder: 1, open: FULL, stacked: false });
    const top = makeSheet({ openOrder: 2, open: FULL - 10 });
    register(beneath, top);
    expect(beneath.transform).toBeNull();
    expect(beneath.dim.color).toBeNull();
    expect(beneath.drop).toBe(0);
    expect(top.drop).toBe(0);
    expect(top.scrimPaint).toBe(1);
  });

  test('pushes sheets deeper than the last level as far as it', () => {
    const a = makeSheet({ openOrder: 1, open: FULL });
    const b = makeSheet({ openOrder: 2, open: FULL });
    const top = makeSheet({
      openOrder: 3,
      open: FULL - 10,
      stacked: true,
      stackLevels: [DEFAULT],
    });
    register(a, b, top);
    expect(top.drop).toBe(10);
    expect(a.transform).toEqual(b.transform);
    expect(a.dim).toEqual(b.dim);
  });

  test('takes the deepest full push, and falls back when the top sheet lowers', () => {
    const levels: WebStackLevel[] = [
      DEFAULT,
      { peek: 10, widthInset: 56, dimColor: 'rgba(0, 0, 0, 0.16)' },
    ];
    const a = makeSheet({ openOrder: 1, open: FULL });
    const b = makeSheet({
      openOrder: 2,
      open: FULL - 10,
      stacked: true,
      stackLevels: levels,
    });
    const c = makeSheet({
      openOrder: 3,
      open: FULL - 20,
      shorter: 400,
      stacked: true,
      stackLevels: levels,
    });
    register(a, b, c);
    expect(c.drop).toBe(20);
    // Second under c, first under b: c's deeper level wins.
    expect(a.transform?.scale).toBeCloseTo(1 - 56 / WIDTH, 6);
    expect(b.transform?.scale).toBeCloseTo(1 - 32 / WIDTH, 6);

    c.moveTo(400);
    applyStacks();
    expect(a.transform?.scale).toBeCloseTo(1 - 32 / WIDTH, 6);
    expect(b.transform).toBeNull();
  });

  test('moves every sheet beneath at once while the top sheet drags', () => {
    const levels: WebStackLevel[] = [
      DEFAULT,
      { peek: 10, widthInset: 56, dimColor: 'rgba(0, 0, 0, 0.16)' },
    ];
    const a = makeSheet({ openOrder: 1, open: FULL });
    const b = makeSheet({
      openOrder: 2,
      open: FULL - 10,
      stacked: true,
      stackLevels: levels,
    });
    const c = makeSheet({
      openOrder: 3,
      open: FULL - 20,
      shorter: 400,
      stacked: true,
      stackLevels: levels,
    });
    register(a, b, c);
    const insetOf = (sheet: FakeSheet) =>
      sheet.transform === null ? 0 : WIDTH * (1 - sheet.transform.scale);
    // Dragged a quarter of the way down to the shorter detent, c lets both
    // sheets beneath it come forward together.
    const quarter = FULL - 20 - (FULL - 20 - 400) / 4;
    (c as { translateY: number }).translateY = HOST_HEIGHT - quarter;
    applyStacks();
    expect(insetOf(b)).toBeLessThan(32);
    expect(insetOf(b)).toBeGreaterThan(0);
    expect(insetOf(a)).toBeLessThan(56);
    expect(insetOf(a)).toBeGreaterThan(32);
    // In step: each is the same share of the way between its two places.
    expect((56 - insetOf(a)) / (56 - 32)).toBeCloseTo(
      (32 - insetOf(b)) / 32,
      6
    );
  });

  test('applies changed levels at once', () => {
    const beneath = makeSheet({ openOrder: 1, open: FULL });
    const top = makeSheet({
      openOrder: 2,
      open: FULL - 10,
      stacked: true,
      stackLevels: [DEFAULT],
    });
    register(beneath, top);
    (top.config as unknown as { stackLevels: WebStackLevel[] }).stackLevels = [
      { peek: 16, widthInset: 48, dimColor: 'rgba(255, 0, 0, 0.3)' },
    ];
    applyStacks();
    expect(top.drop).toBe(16);
    expect(beneath.transform?.scale).toBeCloseTo(1 - 48 / WIDTH, 6);
    expect(beneath.dim.color).toBe('rgba(255, 0, 0, 0.3)');
  });

  test('moves the sheet beneath without scaling when the level has no width inset', () => {
    const beneath = makeSheet({ openOrder: 1, open: FULL });
    const top = makeSheet({
      openOrder: 2,
      open: FULL,
      stacked: true,
      stackLevels: [{ ...DEFAULT, widthInset: 0 }],
    });
    register(beneath, top);
    expect(beneath.transform).toEqual({
      scale: 1,
      originX: WIDTH / 2,
      shift: 10,
    });
  });

  test('darkens a deeper sheet as far as the top sheet pushes it back', () => {
    const a = makeSheet({ openOrder: 1, open: FULL, stackLevels: FAN3 });
    const b = makeSheet({ openOrder: 2, open: FULL, stackLevels: FAN3 });
    const top = makeSheet({
      openOrder: 3,
      open: FULL,
      shorter: 400,
      stackLevels: FAN3,
    });
    register(a, b, top);
    expect(a.dim).toEqual({ color: FAN3[1]!.dimColor, opacity: 1 });
    expect(a.dimOver.opacity).toBe(0);

    // At its shorter detent the top sheet no longer pushes, so the card is
    // dimmed only as the first level beneath the next sheet.
    top.moveTo(400);
    applyStacks();
    expect(a.dim).toEqual({ color: FAN3[0]!.dimColor, opacity: 1 });
    expect(a.dimOver.opacity).toBe(0);

    // Partway back up, it darkens in step with how far it is pushed back.
    (top as { translateY: number }).translateY =
      HOST_HEIGHT - (400 + (FULL - 400) / 2);
    applyStacks();
    expect(a.dim.color).toBe(FAN3[0]!.dimColor);
    expect(a.dimOver.color).toBe(FAN3[1]!.dimColor);
    expect(a.dimOver.opacity).toBeGreaterThan(0);
    expect(a.dimOver.opacity).toBeLessThan(1);
    expect(a.dim.opacity).toBeCloseTo(1 - a.dimOver.opacity, 6);
  });

  test('dims the deepest sheet as native by default, whatever detent the top rests at', () => {
    const a = makeSheet({ openOrder: 1, open: FULL, stackLevels: NATIVE });
    const b = makeSheet({ openOrder: 2, open: FULL - 10, stackLevels: NATIVE });
    const top = makeSheet({
      openOrder: 3,
      open: FULL - 10,
      shorter: 400,
      stackLevels: NATIVE,
    });
    register(a, b, top);
    // Right behind the sheet in front of it, darker.
    expect(top.drop).toBe(10);
    expect(a.transform?.scale).toBeCloseTo(1 - 32 / WIDTH, 6);
    expect(a.transform?.shift).toBeCloseTo(0, 6);
    expect(a.dim).toEqual({ color: NATIVE[1]!.dimColor, opacity: 1 });
    expect(b.dim).toEqual({ color: NATIVE[0]!.dimColor, opacity: 1 });

    top.moveTo(400);
    applyStacks();
    expect(a.dim).toEqual({ color: NATIVE[1]!.dimColor, opacity: 1 });
    expect(b.dim).toEqual({ color: NATIVE[0]!.dimColor, opacity: 1 });

    // It darkens as the top sheet opens.
    (top as { translateY: number }).translateY = HOST_HEIGHT - 200;
    applyStacks();
    expect(a.dim.color).toBe(NATIVE[0]!.dimColor);
    expect(a.dimOver.color).toBe(NATIVE[1]!.dimColor);
    expect(a.dimOver.opacity).toBeCloseTo(0.5, 6);
  });

  test('keeps the dim of a covered sheet that closes beneath an open one', () => {
    const beneath = makeSheet({ openOrder: 1, open: FULL });
    const top = makeSheet({
      openOrder: 2,
      open: FULL - 10,
      stacked: true,
      stackLevels: [DEFAULT],
    });
    register(beneath, top);
    // Closing: its target is the closed detent while it still shows.
    (beneath as { targetIndex: number }).targetIndex = 0;
    applyStacks();
    // It doesn't jump back either: it stays as it is while it slides away.
    expect(beneath.transform?.scale).toBeCloseTo(1 - 32 / WIDTH, 6);
    expect(beneath.dim).toEqual({ color: DEFAULT.dimColor, opacity: 1 });

    beneath.moveTo(0);
    applyStacks();
    expect(beneath.transform).toBeNull();
    expect(beneath.dim.color).toBeNull();
  });

  test('eases the sheets around one that closes in the middle of the stack', () => {
    const a = makeSheet({ openOrder: 1, open: FULL, stackLevels: FAN3 });
    const b = makeSheet({ openOrder: 2, open: FULL - 10, stackLevels: FAN3 });
    const c = makeSheet({ openOrder: 3, open: FULL - 18, stackLevels: FAN3 });
    (c as { tallestDrop: number }).tallestDrop = 18;
    register(a, b, c);
    const before = [a, b].map((sheet) => ({
      transform: sheet.transform,
      dim: sheet.dim,
      dimOver: sheet.dimOver,
    }));
    expect(a.transform?.scale).toBeCloseTo(1 - 56 / WIDTH, 6);

    // Closing, but not moved yet: nothing changes but the drop, which lets the
    // top sheet rise.
    (b as { targetIndex: number }).targetIndex = 0;
    (c.detents[1] as { position: number }).position = FULL - 10;
    (c as { tallestDrop: number }).tallestDrop = 10;
    (c as { translateY: number }).translateY = HOST_HEIGHT - (FULL - 10);
    applyStacks();
    expect(c.drop).toBe(10);
    expect(
      [a, b].map((sheet) => ({
        transform: sheet.transform,
        dim: sheet.dim,
        dimOver: sheet.dimOver,
      }))
    ).toEqual(before);

    // Halfway, the one behind is halfway between its two levels.
    (b as { translateY: number }).translateY = HOST_HEIGHT - (FULL - 10) / 2;
    applyStacks();
    expect(a.transform?.scale).toBeCloseTo(1 - 44 / WIDTH, 6);
    expect(b.transform?.scale).toBeCloseTo(1 - 32 / WIDTH, 6);
    expect(a.dim).toEqual({ color: FAN3[0]!.dimColor, opacity: 0.5 });
    expect(a.dimOver).toEqual({ color: FAN3[1]!.dimColor, opacity: 0.5 });

    b.moveTo(0);
    applyStacks();
    expect(a.transform?.scale).toBeCloseTo(1 - 32 / WIDTH, 6);
    expect(a.dim).toEqual({ color: FAN3[0]!.dimColor, opacity: 1 });
    expect(b.transform).toBeNull();
  });

  test('keeps the edges in place as the drop of the sheet above changes at once', () => {
    const a = makeSheet({ openOrder: 1, open: FULL, stackLevels: FAN3 });
    const b = makeSheet({ openOrder: 2, open: FULL - 10, stackLevels: FAN3 });
    const c = makeSheet({ openOrder: 3, open: FULL - 18, stackLevels: FAN3 });
    for (const [sheet, drop] of [
      [a, 0],
      [b, 10],
      [c, 18],
    ] as const) {
      (sheet as { tallestDrop: number }).tallestDrop = drop;
    }
    register(a, b, c);
    expect(a.transform?.shift).toBeCloseTo(0, 6);

    // Its detents resolve higher as soon as the middle sheet starts closing.
    (b as { targetIndex: number }).targetIndex = 0;
    (c.detents[1] as { position: number }).position = FULL - 10;
    (c as { tallestDrop: number }).tallestDrop = 10;
    (c as { translateY: number }).translateY = HOST_HEIGHT - (FULL - 10);
    applyStacks();
    expect(a.transform?.shift).toBeCloseTo(0, 6);
    expect(b.transform?.shift).toBeCloseTo(2, 6);

    (b as { translateY: number }).translateY = HOST_HEIGHT - (FULL - 10) / 2;
    applyStacks();
    expect(a.transform?.shift).toBeCloseTo(0, 6);
  });

  test('stops at an open sheet that does not stack', () => {
    const a = makeSheet({ openOrder: 1, open: FULL });
    const b = makeSheet({ openOrder: 2, open: FULL, stacked: false });
    const c = makeSheet({ openOrder: 3, open: FULL });
    register(a, b, c);
    expect(a.transform).toBeNull();
    expect(a.dim.color).toBeNull();
    expect(c.drop).toBe(0);
    expect(c.scrimPaint).toBe(1);

    // As it closes, the stack above takes hold of the sheet beneath it.
    (b as { targetIndex: number }).targetIndex = 0;
    applyStacks();
    expect(a.dim.opacity).toBe(0);
    expect(a.transform).toBeNull();
    (b as { translateY: number }).translateY = HOST_HEIGHT - FULL / 2;
    applyStacks();
    expect(a.transform?.scale).toBeCloseTo(1 - 16 / WIDTH, 6);
    expect(a.dim.opacity).toBeCloseTo(0.5, 6);
    expect(c.scrimPaint).toBeCloseTo(0.5, 6);

    b.moveTo(0);
    applyStacks();
    expect(a.transform?.scale).toBeCloseTo(1 - 32 / WIDTH, 6);
    expect(c.drop).toBe(10);
    expect(c.scrimPaint).toBe(0);
  });

  test('stops at a sheet that does not stack among window overlays', () => {
    const a = makeSheet({ openOrder: 9, open: FULL });
    const b = makeSheet({
      openOrder: 1,
      open: FULL,
      stacked: false,
      windowOverlay: true,
    });
    const c = makeSheet({ openOrder: 2, open: FULL, windowOverlay: true });
    register(a, b, c);
    expect(a.transform).toBeNull();
    expect(c.scrimPaint).toBe(1);
  });

  test('leaves sheets side by side alone, but not a narrower one over a wider', () => {
    const left = makeSheet({
      openOrder: 1,
      open: FULL,
      column: { left: 0, right: 180 },
    });
    const right = makeSheet({
      openOrder: 2,
      open: FULL,
      column: { left: 222, right: WIDTH },
    });
    register(left, right);
    expect(left.transform).toBeNull();
    expect(left.dim.color).toBeNull();
    expect(right.drop).toBe(0);
    expect(right.scrimPaint).toBe(1);

    const wide = makeSheet({ openOrder: 3, open: FULL });
    const narrow = makeSheet({
      openOrder: 4,
      open: FULL,
      column: { left: 100, right: 300 },
    });
    register(wide, narrow);
    expect(wide.dim.opacity).toBe(1);
    expect(narrow.scrimPaint).toBe(0);
  });

  test('ignores sheets on a hidden screen', () => {
    const hidden = makeSheet({ openOrder: 1, open: FULL });
    const top = makeSheet({ openOrder: 2, open: FULL });
    register(hidden, top);
    expect(top.scrimPaint).toBe(0);
    (hidden as { isHostShown: boolean }).isHostShown = false;
    applyStacks();
    expect(hidden.transform).toBeNull();
    expect(top.drop).toBe(0);
    expect(top.scrimPaint).toBe(1);
  });

  test('follows a sheet without a closed detent as it animates in', () => {
    const beneath = makeSheet({ openOrder: 1, open: FULL });
    const top = makeSheet({ openOrder: 2, open: FULL });
    (top as { detents: StackSheet['detents'] }).detents = top.detents.slice(1);
    (top as { targetIndex: number }).targetIndex = 0;
    (top as { translateY: number }).translateY = HOST_HEIGHT;
    register(beneath, top);
    expect(beneath.dim.opacity).toBe(0);
    expect(beneath.transform).toBeNull();
    (top as { translateY: number }).translateY = HOST_HEIGHT - FULL / 2;
    applyStacks();
    expect(beneath.dim.opacity).toBeCloseTo(0.5, 6);
  });
});
