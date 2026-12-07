'use client';

import { useCallback, useSyncExternalStore } from 'react';

import { DARK_QUERY, STORAGE_KEY } from './colorModeScript';

/**
 * Light and dark mode as on the Docusaurus site: the rendered theme is
 * `html[data-theme]`, and the choice (`light`, `dark`, or following the system)
 * is `html[data-theme-choice]`, kept in localStorage. `COLOR_MODE_SCRIPT` sets
 * both before the first paint.
 */
export type ColorMode = 'light' | 'dark';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const systemMode = (): ColorMode =>
  window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';

const storedChoice = (): ColorMode | null => {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
};

// Keep in step with COLOR_MODE_SCRIPT, which does the same before hydration.
const apply = (choice: ColorMode | null) => {
  const root = document.documentElement;
  root.setAttribute('data-theme', choice ?? systemMode());
  root.setAttribute('data-theme-choice', choice ?? 'system');
  notify();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  // Following the system, the theme changes with it.
  const media = window.matchMedia(DARK_QUERY);
  const onSystemChange = () => {
    if (document.documentElement.dataset.themeChoice === 'system') apply(null);
  };
  // Another tab may change the choice.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) apply(storedChoice());
  };
  media.addEventListener('change', onSystemChange);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    media.removeEventListener('change', onSystemChange);
    window.removeEventListener('storage', onStorage);
  };
};

const getSnapshot = () =>
  (document.documentElement.dataset.theme as ColorMode | undefined) ?? 'light';

/** The rendered theme, or `undefined` before hydration. */
export const useColorMode = () => {
  const colorMode = useSyncExternalStore<ColorMode | undefined>(
    subscribe,
    getSnapshot,
    () => undefined
  );
  const setColorMode = useCallback((choice: ColorMode) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, choice);
    } catch {}
    apply(choice);
  }, []);
  return { colorMode, setColorMode };
};

const noop = () => () => {};

/** Whether this render is in the browser, after hydration. */
export const useIsBrowser = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false
  );
