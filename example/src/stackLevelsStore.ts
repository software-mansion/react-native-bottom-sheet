import { useSyncExternalStore } from 'react';
import type { StackLevel } from '@swmansion/react-native-bottom-sheet';

// The app's `BottomSheetProvider` sits at the root, so the stacked sheets demo
// sets its `stacked` and `stackLevels` through this store to show them
// changing live. Other demos get a provider that doesn't stack.
export interface DemoStacking {
  stacked: boolean;
  stackLevels?: StackLevel[];
}

const NOT_STACKED: DemoStacking = { stacked: false };
// Each mounted demo's stacking, by its owner token. The one mounted last wins,
// so leaving a demo pushed over another hands stacking back to it.
const owners = new Map<object, DemoStacking>();
let stacking = NOT_STACKED;
const listeners = new Set<() => void>();

/** Sets `owner`'s stacking, or removes it with `undefined`. */
export const setDemoStacking = (
  owner: object,
  next: DemoStacking | undefined
) => {
  if (next === undefined) owners.delete(owner);
  else owners.set(owner, next);
  stacking = [...owners.values()].at(-1) ?? NOT_STACKED;
  listeners.forEach((listener) => listener());
};

export const useDemoStacking = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => stacking
  );
