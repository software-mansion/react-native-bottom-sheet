import { useEffect, useState } from 'react';
import { Button, StyleSheet, Switch, Text, View } from 'react-native';
import {
  ModalBottomSheet,
  type StackLevel,
} from '@swmansion/react-native-bottom-sheet';

import { DemoScreen, SheetHeader } from '../demoShared';
import { setDemoStacking } from '../stackLevelsStore';

const SHEETS = [
  { name: 'First', color: '#ffffff' },
  { name: 'Second', color: '#eef4ff' },
  { name: 'Third', color: '#f1fbef' },
  { name: 'Fourth', color: '#fff6e8' },
  { name: 'Fifth', color: '#f7eefe' },
  { name: 'Sixth', color: '#e9f8f8' },
];

const DIM_COLORS = [
  { name: 'black', rgb: '0, 0, 0' },
  { name: 'red', rgb: '220, 40, 40' },
  { name: 'blue', rgb: '30, 90, 220' },
];

type LevelSettings = {
  count: number;
  peek: number;
  /** The first level's width inset; each deeper level adds another. */
  widthInset: number;
  dimColor: number;
  /** The first level's dim alpha; each deeper level adds 0.04. */
  dimAlpha: number;
};

const INITIAL_SETTINGS: LevelSettings = {
  count: 3,
  peek: 10,
  widthInset: 32,
  dimColor: 0,
  dimAlpha: 0.12,
};

const toLevels = (settings: LevelSettings): StackLevel[] => {
  const { rgb } = DIM_COLORS[settings.dimColor]!;
  return Array.from({ length: settings.count }, (_, level) => ({
    peek: settings.peek,
    widthInset: settings.widthInset * (level + 1),
    dimColor: `rgba(${rgb}, ${Math.min(1, settings.dimAlpha + level * 0.04).toFixed(2)})`,
  }));
};

const Stepper = ({
  label,
  value,
  onChange,
  step,
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step: number;
  min: number;
  max: number;
}) => (
  <View style={styles.row}>
    <Text style={styles.label}>{label}</Text>
    <Button
      title="−"
      disabled={value <= min}
      onPress={() => onChange(Math.max(min, +(value - step).toFixed(2)))}
    />
    <Text style={styles.value}>{value}</Text>
    <Button
      title="+"
      disabled={value >= max}
      onPress={() => onChange(Math.min(max, +(value + step).toFixed(2)))}
    />
  </View>
);

/** Edits the provider's `stackLevels`, which apply to open sheets at once. */
const LevelControls = ({
  settings,
  onChange,
}: {
  settings: LevelSettings;
  onChange: (settings: LevelSettings) => void;
}) => {
  const set = (patch: Partial<LevelSettings>) =>
    onChange({ ...settings, ...patch });
  return (
    <View style={styles.controls}>
      <Stepper
        label="levels"
        value={settings.count}
        onChange={(count) => set({ count })}
        step={1}
        min={1}
        max={5}
      />
      <Stepper
        label="peek"
        value={settings.peek}
        onChange={(peek) => set({ peek })}
        step={2}
        min={0}
        max={30}
      />
      <Stepper
        label="widthInset"
        value={settings.widthInset}
        onChange={(widthInset) => set({ widthInset })}
        step={8}
        min={0}
        max={64}
      />
      <Stepper
        label="dim alpha"
        value={settings.dimAlpha}
        onChange={(dimAlpha) => set({ dimAlpha })}
        step={0.04}
        min={0}
        max={0.6}
      />
      <View style={styles.row}>
        <Text style={styles.label}>dim color</Text>
        {DIM_COLORS.map(({ name }, index) => (
          <Button
            key={name}
            title={name}
            disabled={settings.dimColor === index}
            onPress={() => set({ dimColor: index })}
          />
        ))}
      </View>
    </View>
  );
};

/**
 * Six sheets to open over one another. With `custom`, the provider gets
 * `stackLevels` edited live from the screen and every sheet; without it, the
 * provider's default look, as native iOS sheets.
 */
const StackedSheetsDemo = ({
  title,
  custom,
}: {
  title: string;
  custom: boolean;
}) => {
  // The detent index of each sheet: closed, medium, large.
  const [indices, setIndices] = useState(() => SHEETS.map(() => 0));
  const [stacked, setStacked] = useState(true);
  const [windowOverlay, setWindowOverlay] = useState(false);
  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  // Colorful sheets tell the cards apart; white ones show the dim as on
  // native iOS.
  const [colorful, setColorful] = useState(true);
  // Buttons rather than a switch: a `Switch` in a sheet doesn't follow its
  // value there.
  const colorfulPicker = (
    <View style={styles.row}>
      <Text style={styles.label}>sheet color</Text>
      <Button
        title="white"
        disabled={!colorful}
        onPress={() => setColorful(false)}
      />
      <Button
        title="colorful"
        disabled={colorful}
        onPress={() => setColorful(true)}
      />
    </View>
  );

  // The app's root provider stacks only while this screen is shown.
  const [owner] = useState(() => ({}));
  useEffect(() => {
    setDemoStacking(owner, {
      stacked,
      stackLevels: custom ? toLevels(settings) : undefined,
    });
  }, [owner, stacked, custom, settings]);
  useEffect(() => () => setDemoStacking(owner, undefined), [owner]);

  const setIndex = (sheet: number, index: number) =>
    setIndices((current) =>
      current.map((value, other) => (other === sheet ? index : value))
    );

  return (
    <DemoScreen
      title={title}
      sheet={SHEETS.map(({ name, color }, sheet) => (
        <ModalBottomSheet
          key={name}
          windowOverlay={windowOverlay}
          detents={[0, '50%', '100%']}
          index={indices[sheet]!}
          onIndexChange={(index) => setIndex(sheet, index)}
          // What native iOS sheets dim the background by.
          scrimColor="rgba(0, 0, 0, 0.2)"
          surfaceStyle={styles.card}
          surface={
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: colorful ? color : '#ffffff' },
              ]}
            />
          }
        >
          <SheetHeader
            title={`${name} sheet`}
            onClose={() => setIndex(sheet, 0)}
          />
          <View style={styles.content}>
            {sheet < SHEETS.length - 1 && (
              <View style={styles.row}>
                <Button
                  title="Next (large)"
                  onPress={() => setIndex(sheet + 1, 2)}
                />
                <Button
                  title="Next (medium)"
                  onPress={() => setIndex(sheet + 1, 1)}
                />
              </View>
            )}
            <Button
              title="Close all"
              onPress={() => setIndices(SHEETS.map(() => 0))}
            />
            {colorfulPicker}
            {custom && (
              <LevelControls settings={settings} onChange={setSettings} />
            )}
          </View>
        </ModalBottomSheet>
      ))}
    >
      <View style={styles.controls}>
        <View style={styles.row}>
          <Text style={styles.label}>stacked</Text>
          <Switch value={stacked} onValueChange={setStacked} />
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>windowOverlay</Text>
          <Switch value={windowOverlay} onValueChange={setWindowOverlay} />
        </View>
        {colorfulPicker}
        {custom && <LevelControls settings={settings} onChange={setSettings} />}
        <Button title="Open sheet (large)" onPress={() => setIndex(0, 2)} />
        <Button title="Open sheet (medium)" onPress={() => setIndex(0, 1)} />
      </View>
    </DemoScreen>
  );
};

/** The provider's default stack: one sheet shows beneath, as on native iOS. */
export const StackedSheetsScreen = () => (
  <StackedSheetsDemo title="Stacked sheets (default)" custom={false} />
);

/** The provider's `stackLevels`, edited live. */
export const CustomStackedSheetsScreen = () => (
  <StackedSheetsDemo title="Stacked sheets (custom levels)" custom />
);

const styles = StyleSheet.create({
  // The corners of a native iOS page sheet.
  card: {
    borderTopLeftRadius: 38,
    borderTopRightRadius: 38,
    borderCurve: 'continuous',
    boxShadow: '0px -1px 11px rgba(0, 0, 0, 0.16)',
  },
  content: { padding: 16, gap: 12, alignItems: 'flex-start' },
  controls: { gap: 8, alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { minWidth: 120 },
  value: { minWidth: 40, textAlign: 'center' },
});
