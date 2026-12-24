/// <reference types="bun" />

import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';

// Just enough of React Native for detent normalization and the web host's
// placement, which only reach for these at call time.
mock.module('react-native', () => ({
  I18nManager: { isRTL: false, doLeftAndRightSwapInRTL: true },
  Platform: { OS: 'ios' },
  // Bun shares module mocks across test files, so this matches theirs.
  processColor: (color: unknown) => (color === 'nope' ? null : color),
  StyleSheet: { flatten: (style: unknown) => style },
}));

let CONTENT_HEIGHT_MARKER_NATIVE_ID: string;
let normalizeDetents: typeof import('../bottomSheetUtils').normalizeDetents;
let cardSpan: typeof import('../web/detents').cardSpan;
let resolveDetentSpecs: typeof import('../web/detents').resolveDetentSpecs;
let contentScale: typeof import('../web/detents').contentScale;
let surfaceOverflow: typeof import('../web/detents').surfaceOverflow;
let resolvePlacement: typeof import('../cardPlacement').resolvePlacement;
let OVERDRAG_LIMIT: typeof import('../web/dom').OVERDRAG_LIMIT;

beforeAll(async () => {
  ({ CONTENT_HEIGHT_MARKER_NATIVE_ID, normalizeDetents } =
    await import('../bottomSheetUtils'));
  ({ cardSpan, contentScale, resolveDetentSpecs, surfaceOverflow } =
    await import('../web/detents'));
  ({ resolvePlacement } = await import('../cardPlacement'));
  ({ OVERDRAG_LIMIT } = await import('../web/dom'));
});

describe('normalizeDetents', () => {
  test('carries maxWidth and placement on every detent, the closed one too', () => {
    const detents = normalizeDetents(
      [0, { value: 300, insets: { left: 16, right: 16 } }, '100%'],
      undefined,
      { maxWidth: 540, placementBias: 1 },
      false,
      false
    );
    for (const detent of detents) {
      expect(detent.maxWidth).toBe(540);
      expect(detent.placementBias).toBe(1);
    }
    // A closed detent's insets are 0, whatever was passed.
    expect(detents[0]!.insetLeft).toBe(0);
  });

  test('flags the card with the tightest side insets as widest', () => {
    const detents = normalizeDetents(
      [
        { value: 200, insets: { left: 40, right: 40 } },
        { value: 400, insets: { left: 8, right: 8 } },
      ],
      undefined,
      { maxWidth: 300, placementBias: 0.5 },
      false,
      false
    );
    expect(detents.map((detent) => detent.widestCard)).toEqual([false, true]);
  });
});

describe('detent corner radius', () => {
  const normalize = (
    detents: Parameters<typeof normalizeDetents>[0],
    rtl = false
  ) =>
    normalizeDetents(
      detents,
      0,
      { maxWidth: 0, placementBias: 0.5 },
      true,
      rtl,
      [32, 24, 16, 8]
    );

  test('inherits the sheet shape and resolves only the overridden corners', () => {
    expect(
      normalize(
        [
          { value: 0, surfaceStyle: { borderRadius: -1 } },
          '30%',
          { value: '40%', surfaceStyle: {} },
          { value: '50%', surfaceStyle: { borderBottomLeftRadius: 0 } },
          {
            value: '100%',
            surfaceStyle: { borderRadius: 0, borderTopStartRadius: 12 },
          },
        ],
        true
      ).map((detent) => detent.cornerRadii)
    ).toEqual([[], [], [], [32, 24, 16, 0], [0, 12, 0, 0]]);
  });

  test('validates per-detent radii', () => {
    for (const radius of [-1, Infinity, NaN]) {
      expect(() =>
        normalize([
          { value: 300, surfaceStyle: { borderBottomEndRadius: radius } },
        ])
      ).toThrow('borderBottomEndRadius');
    }
  });
});

describe('web placement', () => {
  const rawDetent = (placementBias: number) => ({
    value: 300,
    kind: 'points',
    programmatic: false,
    usesStatusBarTopInset: true,
    insetTop: 0,
    insetLeft: 0,
    insetRight: 0,
    insetBottom: 0,
    widestCard: true,
    maxWidth: 400,
    placementBias,
    scrimOpacity: 1,
  });
  const host = (placementBias: number) => ({
    elements: { host: { clientWidth: 1000 } } as never,
    rawDetents: [rawDetent(placementBias)],
    widestCardInsets: { insetLeft: 0, insetRight: 0 },
  });
  const noInsets = { insetLeft: 0, insetRight: 0 };

  beforeAll(() => {
    (globalThis as { window?: unknown }).window = { devicePixelRatio: 1 };
  });

  test('places the column by the physical bias JS resolved', () => {
    expect(cardSpan(host(0), noInsets, 1000)).toEqual({ left: 0, width: 400 });
    expect(cardSpan(host(1), noInsets, 1000)).toEqual({
      left: 600,
      width: 400,
    });
  });

  test('a start sheet resolves to the right on a right-to-left page', () => {
    const [detent] = normalizeDetents(
      [{ value: 300 }],
      undefined,
      { maxWidth: 400, placementBias: resolvePlacement('start', true) },
      false,
      true
    );
    expect(cardSpan({ rawDetents: [detent!] }, noInsets, 1000)).toEqual({
      left: 600,
      width: 400,
    });
  });

  test('applies the side insets within the column', () => {
    expect(
      cardSpan(host(0.5), { insetLeft: 16, insetRight: 16 }, 1000)
    ).toEqual({ left: 316, width: 368 });
  });

  test('scales the content by the card’s width over the widest card’s', () => {
    expect(contentScale(host(0.5), noInsets)).toBe(1);
    expect(contentScale(host(0.5), { insetLeft: 100, insetRight: 100 })).toBe(
      0.5
    );
  });

  test('budgets surfaceOverflow for overdrag on a narrow tallest detent', () => {
    const detents = normalizeDetents(
      [
        0,
        { value: 200, insets: { left: 0, right: 0 } },
        { value: 700, insets: { left: 100, right: 100 } },
      ],
      0,
      { maxWidth: 0, placementBias: 0.5 },
      false,
      false
    );
    const detentsHost = {
      elements: { host: { clientWidth: 1000 } } as never,
      rawDetents: detents,
      config: null,
      hostHeight: 900,
      statusBarOverlap: 0,
      stackDrop: 0,
      widestCardInsets: noInsets,
      lastReportedError: null,
      emit: () => {},
    };
    const scale = 800 / 1000;
    const expected = (700 + OVERDRAG_LIMIT) / scale - 900;
    expect(surfaceOverflow(detentsHost, 0)).toBeCloseTo(expected, 6);
  });

  test('caps surfaceOverflow overdrag headroom by room above detent and bottom inset', () => {
    const detents = normalizeDetents(
      [
        0,
        { value: 200, insets: { left: 0, right: 0 } },
        { value: 820, insets: { left: 100, right: 100, bottom: 40 } },
      ],
      0,
      { maxWidth: 0, placementBias: 0.5 },
      false,
      false
    );
    const detentsHost = {
      elements: { host: { clientWidth: 1000 } } as never,
      rawDetents: detents,
      config: null,
      hostHeight: 900,
      statusBarOverlap: 0,
      stackDrop: 0,
      widestCardInsets: noInsets,
      lastReportedError: null,
      emit: () => {},
    };
    const scale = 800 / 1000;
    // room = 900 - 820 - 40 = 40 < OVERDRAG_LIMIT, so max card height is 860.
    expect(surfaceOverflow(detentsHost, 0)).toBeCloseTo(860 / scale - 900, 6);
  });

  test('budgets surfaceOverflow for overdrag on a narrow largest draggable detent below a programmatic detent', () => {
    const detents = normalizeDetents(
      [
        0,
        { value: 700, insets: { left: 100, right: 100 } },
        { value: 900, programmatic: true, insets: { left: 0, right: 0 } },
      ],
      0,
      { maxWidth: 0, placementBias: 0.5 },
      false,
      false
    );
    const detentsHost = {
      elements: { host: { clientWidth: 1000 } } as never,
      rawDetents: detents,
      config: null,
      hostHeight: 900,
      statusBarOverlap: 0,
      stackDrop: 0,
      widestCardInsets: noInsets,
      lastReportedError: null,
      emit: () => {},
    };
    const scale = 800 / 1000;
    expect(surfaceOverflow(detentsHost, 0)).toBeCloseTo(
      (700 + OVERDRAG_LIMIT) / scale - 900,
      6
    );
  });
});

describe('web detent order', () => {
  class FakeElement {
    id = '';
    offsetTop = 0;
    offsetParent: FakeElement | null = null;
    children: FakeElement[] = [];
  }
  const original = (globalThis as { HTMLElement?: unknown }).HTMLElement;

  beforeAll(() => {
    (globalThis as { HTMLElement?: unknown }).HTMLElement = FakeElement;
    (globalThis as { window?: unknown }).window = { devicePixelRatio: 1 };
  });

  afterAll(() => {
    (globalThis as { HTMLElement?: unknown }).HTMLElement = original;
  });

  const resolve = (
    contentHeight: number,
    detents: Parameters<typeof normalizeDetents>[0]
  ) => {
    const wrapper = new FakeElement();
    const marker = new FakeElement();
    marker.id = CONTENT_HEIGHT_MARKER_NATIVE_ID;
    marker.offsetTop = contentHeight;
    marker.offsetParent = wrapper;
    wrapper.children = [marker];
    const errors: string[] = [];
    const resolved = resolveDetentSpecs({
      elements: {
        host: { clientWidth: 400 },
        content: { firstElementChild: wrapper },
      } as never,
      rawDetents: normalizeDetents(
        detents,
        0,
        { maxWidth: 0, placementBias: 0.5 },
        false,
        false
      ),
      config: null,
      hostHeight: 900,
      statusBarOverlap: 0,
      stackDrop: 0,
      widestCardInsets: { insetLeft: 0, insetRight: 0 },
      lastReportedError: null,
      emit: (event) =>
        event({
          onError: (message: string) => errors.push(message),
        } as never),
    });
    return { resolved, errors };
  };

  test('rests a short content detent at the detent before it', () => {
    const { resolved, errors } = resolve(100, [
      0,
      { value: 156, insets: { bottom: 8 } },
      { value: 'content', programmatic: true },
      600,
    ]);
    expect(errors).toEqual([]);
    expect(resolved!.map((detent) => detent.position)).toEqual([
      0, 164, 164, 600,
    ]);
    expect(resolved![2]).toEqual({ ...resolved![1]!, programmatic: true });
  });

  test('still rejects fixed detents in descending order', () => {
    const { resolved, errors } = resolve(100, [300, 'content', 200]);
    expect(resolved).toBeNull();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('detent at index 2');
  });
});
