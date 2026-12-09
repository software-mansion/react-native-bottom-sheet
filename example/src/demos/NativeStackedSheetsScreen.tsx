import { router, useLocalSearchParams } from 'expo-router';
import { Button, StyleSheet, Text, View } from 'react-native';

import { DemoScreen } from '../demoShared';

// The same sheets as the stacked sheets demo, presented as fully native iOS
// form sheets (UISheetPresentationController through react-native-screens),
// so the system stacks them.
export const NATIVE_SHEETS = [
  { name: 'First', color: '#ffffff' },
  { name: 'Second', color: '#eef4ff' },
  { name: 'Third', color: '#f1fbef' },
  { name: 'Fourth', color: '#fff6e8' },
  { name: 'Fifth', color: '#f7eefe' },
  { name: 'Sixth', color: '#e9f8f8' },
];

const ROOT = '/native-stacked-sheets';

const openSheet = (index: number, detent: 'large' | 'medium') =>
  router.push({
    pathname: '/native-stacked-sheet',
    params: { index: String(index), detent },
  });

export const NativeStackedSheetsScreen = () => (
  <DemoScreen title="Native stacked sheets (iOS)">
    <Text style={styles.note}>
      Real UIKit sheets: open one over another to see how iOS stacks them.
    </Text>
    <Button title="Open sheet (large)" onPress={() => openSheet(0, 'large')} />
    <Button
      title="Open sheet (medium)"
      onPress={() => openSheet(0, 'medium')}
    />
  </DemoScreen>
);

export const NativeStackedSheet = () => {
  const params = useLocalSearchParams<{ index?: string }>();
  const index = Number(params.index ?? 0);
  const sheet = NATIVE_SHEETS[index] ?? NATIVE_SHEETS[0]!;
  const hasNext = index + 1 < NATIVE_SHEETS.length;
  return (
    <View style={[styles.sheet, { backgroundColor: sheet.color }]}>
      <Text style={styles.title}>{sheet.name} sheet</Text>
      <View style={styles.row}>
        <Button
          title="Next (large)"
          disabled={!hasNext}
          onPress={() => openSheet(index + 1, 'large')}
        />
        <Button
          title="Next (medium)"
          disabled={!hasNext}
          onPress={() => openSheet(index + 1, 'medium')}
        />
      </View>
      <View style={styles.row}>
        <Button title="Close" onPress={() => router.back()} />
        <Button title="Close all" onPress={() => router.dismissTo(ROOT)} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  note: { color: '#555', marginBottom: 12 },
  sheet: { flex: 1, padding: 20, paddingTop: 28, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
