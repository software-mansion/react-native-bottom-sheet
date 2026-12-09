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
let stacking = NOT_STACKED;
const listeners = new Set<() => void>();

export const setDemoStacking = (next: DemoStacking | undefined) => {
  stacking = next ?? NOT_STACKED;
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
