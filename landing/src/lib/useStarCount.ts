'use client';

import { useState, useSyncExternalStore } from 'react';

import { REPO_API_URL } from '@/lib/github';

/*
 * The page is built ahead of time, so the count it was built with goes stale.
 * The browser keeps it current: one shared store, fetched when the page opens,
 * every few minutes while it's visible, and when it's shown again.
 */

const REFRESH_MS = 5 * 60 * 1000;
/** Visits back and forth between tabs don't fetch more often than this. */
const MIN_GAP_MS = 60 * 1000;
/** If GitHub refuses without saying until when, try again after this. */
const RATE_LIMIT_BACKOFF_MS = 15 * 60 * 1000;

type State = { known: boolean; value: number | null };

/** Until the browser has fetched, the count the page was built with stands. */
let state: State = { known: false, value: null };
const listeners = new Set<() => void>();

let timer: ReturnType<typeof setInterval> | undefined;
let lastFetch = 0;
let pausedUntil = 0;
let inFlight = false;

const set = (value: number | null) => {
  if (state.known && state.value === value) return;
  state = { known: true, value };
  listeners.forEach((listener) => listener());
};

/** A failed fetch keeps whatever count is shown: stale beats missing. */
const refresh = async () => {
  const now = Date.now();
  if (inFlight || now < pausedUntil || now - lastFetch < MIN_GAP_MS) return;
  inFlight = true;
  lastFetch = now;
  try {
    // Revalidates with GitHub's ETag: an unchanged count costs a 304.
    const response = await fetch(REPO_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-cache',
    });
    if (response.ok) {
      const { stargazers_count } = (await response.json()) as {
        stargazers_count?: unknown;
      };
      if (typeof stargazers_count === 'number') set(stargazers_count);
    } else if (response.status === 403 || response.status === 429) {
      const reset = Number(response.headers.get('x-ratelimit-reset'));
      pausedUntil = reset > 0 ? reset * 1000 : now + RATE_LIMIT_BACKOFF_MS;
    }
  } catch {
    // Offline or blocked: try again on the next tick.
  } finally {
    inFlight = false;
  }
};

const onVisibilityChange = () => {
  if (document.visibilityState === 'visible') void refresh();
};

const start = () => {
  void refresh();
  timer = setInterval(() => {
    if (document.visibilityState === 'visible') void refresh();
  }, REFRESH_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);
  if (process.env.NODE_ENV === 'development') {
    // For trying the states out: `__stars.set(470)`, `__stars.set(null)`.
    (window as unknown as { __stars: unknown }).__stars = { set, refresh };
  }
};

const stop = () => {
  clearInterval(timer);
  document.removeEventListener('visibilitychange', onVisibilityChange);
};

const subscribe = (listener: () => void) => {
  if (listeners.size === 0) start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stop();
  };
};

/**
 * The repository's star count, kept current in the browser. `initial` is the
 * count the page was built with; `null` means none is known yet.
 */
export const useStarCount = (initial: number | null) =>
  useSyncExternalStore(
    subscribe,
    () => (state.known ? state.value : initial),
    () => initial
  );

/**
 * Whether a count shown now has arrived since the component mounted, after a
 * stretch without one, rather than being there from the start. Arrivals
 * animate in; a count that was always there just shows.
 */
export const useCountArrived = (count: number | null) => {
  const [wasMissing, setWasMissing] = useState(count === null);
  if (count === null && !wasMissing) setWasMissing(true);
  return wasMissing;
};
