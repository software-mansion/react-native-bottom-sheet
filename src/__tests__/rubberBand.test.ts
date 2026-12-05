/// <reference types="bun" />

import { describe, expect, test } from 'bun:test';

import {
  inverseRubberBand,
  OVERDRAG_LIMIT,
  rubberBand,
  rubberBandSlope,
} from '../web/dom';

describe('rubberBand', () => {
  test('follows at 0.55 at first', () => {
    expect(rubberBand(1, 1000)).toBeCloseTo(0.55, 2);
  });

  test('lifts as far as a native iOS sheet', () => {
    // UISheetPresentationController lifted 68.5 to 70.5 pt for a 350 pt drag.
    const lift = rubberBand(350, OVERDRAG_LIMIT);
    expect(lift).toBeGreaterThan(65);
    expect(lift).toBeLessThan(75);
  });

  test('never reaches its limit', () => {
    expect(rubberBand(1e6, 400)).toBeLessThan(400);
  });

  test('does not move a sheet with no room above its detent', () => {
    expect(rubberBand(100, 0)).toBe(0);
  });
});

describe('inverseRubberBand', () => {
  test('inverts rubberBand across typical overdrags', () => {
    for (const over of [10, 100, 350, 800]) {
      const lift = rubberBand(over, OVERDRAG_LIMIT);
      expect(inverseRubberBand(lift, OVERDRAG_LIMIT)).toBeCloseTo(over, 6);
    }
  });

  test('returns 0 when not lifted or with no room', () => {
    expect(inverseRubberBand(0, OVERDRAG_LIMIT)).toBe(0);
    expect(inverseRubberBand(-10, OVERDRAG_LIMIT)).toBe(0);
    expect(inverseRubberBand(20, 0)).toBe(0);
  });

  test('stays finite when lift meets or exceeds the limit', () => {
    const over = inverseRubberBand(OVERDRAG_LIMIT + 50, OVERDRAG_LIMIT);
    expect(Number.isFinite(over)).toBe(true);
    expect(rubberBand(over, OVERDRAG_LIMIT)).toBeLessThan(OVERDRAG_LIMIT);
  });
});

describe('rubberBandSlope', () => {
  test('matches the derivative of rubberBand', () => {
    const eps = 1e-4;
    for (const over of [0, 50, 350, 800]) {
      const lift = rubberBand(over, OVERDRAG_LIMIT);
      const numeric =
        (rubberBand(over + eps, OVERDRAG_LIMIT) -
          rubberBand(Math.max(0, over - eps), OVERDRAG_LIMIT)) /
        (over === 0 ? eps : 2 * eps);
      expect(rubberBandSlope(lift, OVERDRAG_LIMIT)).toBeCloseTo(numeric, 4);
    }
  });

  test('returns 0 at or past the limit and with no room', () => {
    expect(rubberBandSlope(OVERDRAG_LIMIT, OVERDRAG_LIMIT)).toBe(0);
    expect(rubberBandSlope(OVERDRAG_LIMIT + 10, OVERDRAG_LIMIT)).toBe(0);
    expect(rubberBandSlope(10, 0)).toBe(0);
  });
});
