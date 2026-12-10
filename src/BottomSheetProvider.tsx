import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { BottomSheetPortalHostView } from './BottomSheetHostViews';
import type { ColorValue } from 'react-native';
import {
  DEFAULT_STACK_SCRIM_COLOR,
  resolveStackLevels,
  type NativeStackLevel,
  type StackLevel,
} from './stackLevels';

type PortalSnapshot = Array<[string, ReactNode]>;

interface PortalEntry {
  element: ReactNode;
  order: number;
}

interface PortalContextType {
  addPortal: (key: string, element: ReactNode, order: number) => void;
  removePortal: (key: string) => void;
  subscribe: (callback: () => void) => () => void;
  getSnapshot: () => PortalSnapshot;
}

const PortalContext = createContext<PortalContextType | null>(null);

type StackContext = Readonly<{
  levels: NativeStackLevel[];
  /** The scrim color of a sheet that sets none. */
  scrimColor: ColorValue;
}>;

// The nearest provider's stack levels, resolved. Null when the modal sheets
// within it don't stack, or outside a provider.
const StackLevelsContext = createContext<StackContext | null>(null);

/**
 * How the modal sheets push the sheets beneath them back, from the nearest
 * `BottomSheetProvider`, or null when they don't stack.
 */
export const useStackLevels = () => useContext(StackLevelsContext);

const PortalHost = () => {
  const context = useContext(PortalContext)!;
  const portals = useSyncExternalStore(
    context.subscribe,
    context.getSnapshot,
    context.getSnapshot
  );

  if (portals.length === 0) {
    return null;
  }

  return (
    // While a sheet in it is open, the native host hides its siblings - the
    // screen behind the sheets - from screen readers. See issue #75.
    <BottomSheetPortalHostView
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
    >
      {portals.map(([key, element]) => (
        <View
          key={key}
          style={StyleSheet.absoluteFill}
          pointerEvents="box-none"
          // Keep this wrapper a real native view (Android). As a layout-only
          // view Fabric flattens it, and portal-entry churn (a sheet remounted
          // while the previous instance tears down) makes the differ unflatten
          // it mid-flight - a reparenting batch that can arrive without the
          // wrapper's Create mutation, killing the surface with "Unable to
          // find viewState for tag". See issue #78.
          collapsable={false}
        >
          {element}
        </View>
      ))}
    </BottomSheetPortalHostView>
  );
};

/** Props for {@link BottomSheetProvider}. */
export interface BottomSheetProviderProps {
  /** The app content. Modal sheets render above it. */
  children: ReactNode;
  /**
   * Stack the modal sheets within this provider, as native iOS sheets do:
   * a sheet at its tallest detent pushes back the open sheets whose top edge
   * it covers, scaling each down so its edge peeks out above the one in front
   * of it. Its other detents leave the sheets beneath in place, and the effect
   * follows the sheet as it is dragged or settles between its two tallest
   * detents. `windowOverlay` sheets rendered within the provider stack too;
   * outside a provider nothing stacks.
   *
   * A full-height sheet rests lower by the `peek`s of the levels the open
   * sheets beneath it take, so their edges show above it (10 points by
   * default), and as high as any sheet with none beneath it; shorter detents
   * are unaffected. An explicit `topInset` is respected, and
   * the sheets beneath are then shifted up as far as their edges need to show.
   * A sheet's scrim is not painted over the open sheets beneath it, whose
   * scrim already dims the background.
   *
   * Only sheets that fill the same area stack. For screens whose sheets
   * shouldn't stack, wrap them in a provider without `stacked`: its sheets
   * are never pushed back, even by a stacked sheet from another provider.
   *
   * @default false
   */
  stacked?: boolean;
  /**
   * How the open modal sheets beneath a sheet are pushed back when the
   * provider is `stacked`, one entry per sheet shown, nearest first: the
   * first level is the sheet directly beneath, the next one the sheet under
   * it. Up to 5 sheets show; sheets deeper than the last level are pushed back
   * as far as it, so they hide behind it.
   *
   * Changing it while sheets are stacked updates them in place.
   *
   * By default, as native iOS sheets look, one sheet shows, and the sheets
   * under it hide behind it, dimmed a little more while a shorter sheet on top
   * leaves them in view:
   *
   * @default [
   *   { peek: 10, widthInset: 32, dimColor: 'rgba(0, 0, 0, 0.12)' },
   *   { peek: 0, widthInset: 32, dimColor: 'rgba(0, 0, 0, 0.16)' },
   * ]
   */
  stackLevels?: ReadonlyArray<StackLevel>;
}

/** Provides the portal host required for modal bottom sheets. */
export const BottomSheetProvider = ({
  children,
  stacked = false,
  stackLevels,
}: BottomSheetProviderProps) => {
  // Keyed by value, so an inline array literal neither re-sends the levels to
  // every stacked sheet nor repeats the over-limit warning on each render.
  const stackLevelsKey = JSON.stringify(stackLevels ?? [], (_, value) =>
    typeof value === 'number' && !Number.isFinite(value) ? String(value) : value
  );
  // Levels apply only to a stacked provider, so one that doesn't stack never
  // validates them.
  const resolvedStack = useMemo<StackContext>(
    () => ({
      levels: resolveStackLevels(stacked ? stackLevels : undefined),
      scrimColor: DEFAULT_STACK_SCRIM_COLOR,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stacked, stackLevelsKey]
  );
  const [context] = useState<PortalContextType>(() => {
    const portals = new Map<string, PortalEntry>();
    const subscribers = new Set<() => void>();
    let snapshot: PortalSnapshot = [];
    const notify = () => {
      // Higher orders render later, so on top. The sort is stable, so equal
      // orders keep the order in which their portals mounted.
      snapshot = Array.from(portals.entries())
        .sort(([, a], [, b]) => a.order - b.order)
        .map(([key, { element }]) => [key, element]);
      subscribers.forEach((subscriber) => subscriber());
    };
    return {
      addPortal: (key, element, order) => {
        portals.set(key, { element, order });
        notify();
      },
      removePortal: (key) => {
        portals.delete(key);
        notify();
      },
      subscribe: (callback) => {
        subscribers.add(callback);
        return () => {
          subscribers.delete(callback);
        };
      },
      getSnapshot: () => snapshot,
    };
  });

  return (
    <PortalContext.Provider value={context}>
      <StackLevelsContext.Provider value={stacked ? resolvedStack : null}>
        {children}
        <PortalHost />
      </StackLevelsContext.Provider>
    </PortalContext.Provider>
  );
};

export const Portal = ({
  children,
  order = 0,
}: {
  children: ReactNode;
  /** Stacking order among portals: higher renders on top. */
  order?: number;
}) => {
  const context = useContext(PortalContext);
  if (context === null) {
    throw new Error('`Portal` must be used within `BottomSheetProvider`.');
  }

  const { addPortal, removePortal } = context;
  const id = useId();

  useLayoutEffect(() => {
    addPortal(id, children, order);
  }, [id, children, order, addPortal]);
  useLayoutEffect(() => {
    return () => {
      removePortal(id);
    };
  }, [id, removePortal]);
  return null;
};
