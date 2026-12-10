import { processColor, type ColorValue } from 'react-native';

/**
 * How one sheet beneath a stacked sheet looks while it is pushed back. The
 * first level is the sheet directly beneath, the next one the sheet under it,
 * and so on.
 */
export type StackLevel = {
  /**
   * How far this sheet's top edge peeks out above the sheet in front of it,
   * in points.
   *
   * @default 10
   */
  peek?: number;
  /**
   * How much narrower this sheet is drawn than it is on its own, in points,
   * across both sides.
   *
   * @default 32
   */
  widthInset?: number;
  /**
   * The color drawn over this sheet's card while it is covered. Its alpha is
   * how dark it gets. Pass a dynamic color (`PlatformColor`, `DynamicColorIOS`)
   * or pick one with `useColorScheme()` to follow the appearance.
   *
   * @default 'rgba(0, 0, 0, 0.12)'
   */
  dimColor?: ColorValue;
};

/** The most sheets a stack shows beneath a stacked sheet. */
export const MAX_STACK_LEVELS = 5;

export const DEFAULT_STACK_PEEK = 10;
export const DEFAULT_STACK_WIDTH_INSET = 32;
export const DEFAULT_STACK_DIM_COLOR = 'rgba(0, 0, 0, 0.12)';

/**
 * The levels without `stackLevels`, as native iOS sheets look: one sheet peeks
 * out, and those under it sit right behind it, dimmed a little more.
 */
const DEFAULT_STACK_LEVELS: ReadonlyArray<StackLevel> = [
  {},
  { peek: 0, dimColor: 'rgba(0, 0, 0, 0.16)' },
];

/**
 * The scrim color of a stacked sheet that sets none: what native iOS sheets
 * dim the background by, once under the whole stack.
 */
export const DEFAULT_STACK_SCRIM_COLOR = 'rgba(0, 0, 0, 0.2)';

/** A level as the native hosts take it: every value set, the color processed. */
export type NativeStackLevel = Readonly<{
  peek: number;
  widthInset: number;
  // Processed: platform and dynamic colors stay objects the host resolves.
  dimColor: ColorValue;
}>;

const invalidStackLevelError = (index: number, key: string, value: unknown) =>
  new Error(
    `Invalid bottom sheet stackLevels[${index}]: \`${key}\` received ${JSON.stringify(value)}.`
  );

const resolveLength = (
  index: number,
  key: 'peek' | 'widthInset',
  value: number | undefined,
  fallback: number
) => {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw invalidStackLevelError(index, key, value);
  }
  return value;
};

/**
 * The levels the native hosts push sheets back by: at least one, at most
 * `MAX_STACK_LEVELS`, each filled in from the defaults.
 */
export const resolveStackLevels = (
  levels: ReadonlyArray<StackLevel> | undefined
): NativeStackLevel[] => {
  const given =
    levels === undefined || levels.length === 0 ? DEFAULT_STACK_LEVELS : levels;
  if (given.length > MAX_STACK_LEVELS && __DEV__) {
    console.warn(
      `Bottom sheet stackLevels shows at most ${MAX_STACK_LEVELS} sheets; the ${given.length - MAX_STACK_LEVELS} after them are ignored.`
    );
  }
  return given.slice(0, MAX_STACK_LEVELS).map((level, index) => {
    // Nested colors skip the view config's color processing.
    const dimColor = processColor(level.dimColor ?? DEFAULT_STACK_DIM_COLOR);
    if (dimColor == null) {
      throw invalidStackLevelError(index, 'dimColor', level.dimColor);
    }
    return {
      peek: resolveLength(index, 'peek', level.peek, DEFAULT_STACK_PEEK),
      widthInset: resolveLength(
        index,
        'widthInset',
        level.widthInset,
        DEFAULT_STACK_WIDTH_INSET
      ),
      dimColor,
    };
  });
};
