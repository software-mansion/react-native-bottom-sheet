'use client';

import clsx from 'clsx';
import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import styles from './styles.module.css';

/*
 * After the star counter on enriched.swmansion.com: every digit is a wheel, a
 * strip of 0–9 three times over. On entering the page each strip spins
 * through two full turns to its digit, the rightmost first, fading in as it
 * goes so its starting zeros never show. Commas, dots and "k" fade up as the
 * digits settle. The wheel's edges fade, so digits blur in and out of view
 * rather than being cut off.
 */

/** Each wheel's spin, and the beat between wheels, right to left. */
const DURATION_MS = 600;
const STAGGER_MS = 50;
/** The symbols' fade, and how far into the spin it starts. */
const SYMBOL_DURATION_MS = 250;
const SYMBOL_OFFSET_MS = 300;
/** How long after the page opens the number starts to spin. */
const ENTRANCE_DELAY_MS = 150;
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

const TURNS = 3;
const STRIP = Array.from({ length: TURNS * 10 }, (_, i) => i % 10);
/**
 * Each digit's cell, in em: taller than the 1em the digit takes in the line,
 * so the faded edges above and below it show nothing at rest.
 */
const CELL_EM = 1.5;
/** At rest each wheel shows its digit from the middle turn, so it can spin either way. */
const rest = (digit: number) => 10 + digit;
const offset = (index: number) => `translateY(-${index * CELL_EM}em)`;

const noop = () => () => {};

/** True only while hydrating the server's markup; false on later mounts. */
const useHydrating = () =>
  useSyncExternalStore(
    noop,
    () => false,
    () => true
  );

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * When something mounted now should start its entrance, in ms, or `null` for
 * the server's markup, whose stylesheet delay starts with the page.
 *
 * The entrance is timed from when the page opened, not from mount, so a number
 * mounted again partway through it (the hero swaps its server copy for the
 * live one) carries on where it was instead of starting over. Mounts after the
 * entrance (a number that arrives late, a new digit) start right away.
 */
const useEntranceDelay = (offsetMs: number, durationMs: number) => {
  const hydrating = useHydrating();
  const [delay] = useState(() => {
    if (hydrating) return null;
    const start = ENTRANCE_DELAY_MS + offsetMs;
    const sinceOpen = performance.now();
    return sinceOpen < start + durationMs ? start - sinceOpen : offsetMs;
  });
  return delay;
};

const entranceStyle = (delay: number | null) =>
  delay === null ? undefined : { animationDelay: `${delay}ms` };

/**
 * One digit's wheel. After its entrance, a change spins it the short way to
 * the new digit: up when the number grew, down when it shrank.
 */
const DigitWheel = ({
  digit,
  order,
  growing,
}: {
  digit: number;
  /** Its place among the digits from the right: the rightmost spins first. */
  order: number;
  growing: boolean;
}) => {
  const strip = useRef<HTMLSpanElement>(null);
  const shown = useRef(digit);
  const [entering, setEntering] = useState(true);
  const entranceDelay = useEntranceDelay(order * STAGGER_MS, DURATION_MS);

  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = digit;
    if (from === digit || strip.current === null) return;
    // The entrance's spin ends where the wheel rests, so it can just go.
    setEntering(false);
    if (prefersReducedMotion()) return;
    const end = growing
      ? digit > from
        ? rest(digit)
        : rest(digit) + 10
      : digit < from
        ? rest(digit)
        : rest(digit) - 10;
    strip.current.getAnimations().forEach((animation) => animation.cancel());
    // It ends on the same digit the wheel rests on, a turn off at most.
    strip.current.animate(
      [{ transform: offset(rest(from)) }, { transform: offset(end) }],
      {
        duration: DURATION_MS,
        delay: order * STAGGER_MS,
        easing: EASE,
        fill: 'backwards',
      }
    );
  }, [digit, growing, order]);

  return (
    <span className={styles.wheel}>
      <span
        ref={strip}
        className={clsx(
          styles.strip,
          entering && styles.entrance,
          entering && entranceDelay === null && styles.entranceFromPage
        )}
        style={{
          transform: offset(rest(digit)),
          ['--to' as string]: offset((TURNS - 1) * 10 + digit),
          ['--order' as string]: order,
          ...(entering ? entranceStyle(entranceDelay) : undefined),
        }}
      >
        {STRIP.map((n, i) => (
          <span key={i} className={styles.cell}>
            {n}
          </span>
        ))}
      </span>
    </span>
  );
};

/** A comma, dot or letter: it fades up when it first shows. */
const SymbolChar = ({ char }: { char: string }) => {
  const delay = useEntranceDelay(SYMBOL_OFFSET_MS, SYMBOL_DURATION_MS);
  return (
    <span
      className={clsx(styles.symbol, delay === null && styles.symbolFromPage)}
      style={entranceStyle(delay)}
    >
      {char}
    </span>
  );
};

/**
 * A number whose digits spin on wheels: in when the page opens or the number
 * first shows, and again as it changes, each digit on its own. Characters
 * line up from the right, so 999 → 1,000 keeps the ones in place. It's for
 * showing only: give its value to assistive tech some other way.
 */
export const RollingNumber = ({
  value,
  format = String,
  className,
}: {
  value: number;
  format?: (value: number) => string;
  className?: string;
}) => {
  const previous = useRef(value);
  const growing = value >= previous.current;
  useLayoutEffect(() => {
    previous.current = value;
  }, [value]);

  const chars = [...format(value)];
  const digitCount = chars.filter((char) => /\d/.test(char)).length;
  let digitsSeen = 0;

  return (
    <span
      className={clsx(styles.number, className)}
      style={
        {
          '--duration': `${DURATION_MS}ms`,
          '--stagger': `${STAGGER_MS}ms`,
          '--symbol-duration': `${SYMBOL_DURATION_MS}ms`,
          '--symbol-offset': `${SYMBOL_OFFSET_MS}ms`,
          '--entrance-delay': `${ENTRANCE_DELAY_MS}ms`,
          '--ease': EASE,
          '--cell': `${CELL_EM}em`,
        } as React.CSSProperties
      }
      aria-hidden
    >
      {chars.map((char, i) => {
        const place = chars.length - i;
        if (!/\d/.test(char)) {
          return <SymbolChar key={`${place}-${char}`} char={char} />;
        }
        digitsSeen += 1;
        return (
          <DigitWheel
            key={`${place}-digit`}
            digit={Number(char)}
            order={digitCount - digitsSeen}
            growing={growing}
          />
        );
      })}
    </span>
  );
};
