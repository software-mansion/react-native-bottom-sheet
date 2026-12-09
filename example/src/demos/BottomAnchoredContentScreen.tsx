import { useState } from 'react';
import {
  Button,
  FlatList,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import {
  type Detent,
  ModalBottomSheet,
} from '@swmansion/react-native-bottom-sheet';

import {
  DATA,
  DemoScreen,
  ListRow,
  MODAL_SCRIM_COLOR,
  SHEET_HEADER_HEIGHT,
  SheetBackground,
  SheetHeader,
  useSheetBottomPadding,
} from '../demoShared';

const OPTIONS_HEIGHT = 48;
const HEADER_HEIGHT = SHEET_HEADER_HEIGHT + OPTIONS_HEIGHT;

/**
 * `bottomAnchoredContent` with `contentClipTopInset`. The list and composer
 * are laid out once at the full-height detent and stay pinned to the card's
 * bottom edge while it moves; the inset keeps them below the header. The
 * switch in the header mounts and unmounts the slot while the sheet is open.
 */
export const BottomAnchoredContentScreen = () => {
  const [index, setIndex] = useState(0);
  const [showSlot, setShowSlot] = useState(true);
  const [draft, setDraft] = useState('');
  const sheetBottomPadding = useSheetBottomPadding(8);
  // The sheet leaves keyboard avoidance to the app; the slot is laid out at
  // the full-height detent, so bottom padding lifts the composer.
  const keyboardHeight = useKeyboardState((state) => state.height);
  const composerBottomPadding = Math.max(
    sheetBottomPadding,
    keyboardHeight + 8
  );
  const detents: Detent[] = [
    0,
    { value: '50%', contentClipTopInset: HEADER_HEIGHT },
    { value: '100%', contentClipTopInset: HEADER_HEIGHT },
  ];

  return (
    <DemoScreen
      title="Bottom-anchored content"
      sheet={
        <ModalBottomSheet
          detents={detents}
          index={index}
          onIndexChange={setIndex}
          scrimColor={MODAL_SCRIM_COLOR}
          surface={<SheetBackground style={StyleSheet.absoluteFill} />}
          bottomAnchoredContent={
            showSlot ? (
              <View style={styles.conversation}>
                <FlatList
                  testID="anchored-list"
                  inverted
                  data={DATA}
                  keyExtractor={(item) => item.id}
                  renderItem={({ item, index: itemIndex }) => (
                    <ListRow item={item} index={itemIndex} />
                  )}
                />
                <View
                  style={[
                    styles.composer,
                    { paddingBottom: composerBottomPadding },
                  ]}
                >
                  <TextInput
                    testID="anchored-composer"
                    value={draft}
                    onChangeText={setDraft}
                    placeholder="Message"
                    style={styles.input}
                  />
                  <Button title="Send" onPress={() => setDraft('')} />
                </View>
              </View>
            ) : undefined
          }
        >
          <SheetHeader
            title="Bottom-anchored content"
            onClose={() => setIndex(0)}
          />
          <View style={styles.options}>
            <Text>Show anchored content</Text>
            <Switch
              testID="anchored-toggle"
              value={showSlot}
              onValueChange={setShowSlot}
            />
          </View>
        </ModalBottomSheet>
      }
    >
      <Button title="Open at 50%" onPress={() => setIndex(1)} />
      <Button title="Open at 100%" onPress={() => setIndex(2)} />
    </DemoScreen>
  );
};

const styles = StyleSheet.create({
  conversation: { flex: 1 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#eee',
    backgroundColor: 'white',
  },
  input: {
    flex: 1,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#f3f3f3',
  },
  options: {
    height: OPTIONS_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
});
