import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  BottomSheetProvider,
  type StackLevel,
} from '@swmansion/react-native-bottom-sheet';

import {
  ControlButton,
  ControlGroup,
  ControlRow,
  EventLog,
  Example,
  Hint,
  interactiveExample,
  Segmented,
  SheetBody,
  SheetText,
  Slider,
  StageButton,
  StageContent,
  StageSheet,
  Toggle,
  useEventLog,
} from '../components/InteractiveExample';
import { PeekingCat } from './PeekingCat';

const SCRIM_COLORS = [
  { label: 'Black', value: 'rgba(0, 0, 0, 0.5)', swatch: '#000000' },
  { label: 'Navy', value: 'rgba(0, 26, 114, 0.5)', swatch: '#001a72' },
  { label: 'Purple', value: 'rgba(120, 42, 235, 0.5)', swatch: '#782aeb' },
];

export const ScrimExample = interactiveExample(
  () => {
    const [index, setIndex] = useState(1);
    const [scrimColor, setScrimColor] = useState(SCRIM_COLORS[0]!.value);
    const [middle, setMiddle] = useState(0.5);
    const [top, setTop] = useState(1);

    return (
      <Example
        stage={
          <>
            <StageContent>
              <StageButton label="Open sheet" onPress={() => setIndex(1)} />
            </StageContent>
            <StageSheet
              detents={[
                0,
                { value: 140, scrimOpacity: middle },
                { value: 'content', scrimOpacity: top },
              ]}
              index={index}
              onIndexChange={setIndex}
              scrimColor={scrimColor}
            >
              <SheetBody title="Drag between detents">
                <SheetText>
                  Each detent has its own scrim opacity. Tap the scrim to close
                  the sheet.
                </SheetText>
                <SheetText>
                  Keep dragging up to reach the content detent, which is as tall
                  as everything in this sheet.
                </SheetText>
                <SheetText>
                  Change the color and opacities while the sheet is open to see
                  how they look over what's behind it.
                </SheetText>
              </SheetBody>
            </StageSheet>
          </>
        }
        controls={
          <ControlGroup>
            <Segmented
              label="index"
              options={[
                { value: 0, label: '0' },
                { value: 1, label: '1' },
                { value: 2, label: '2' },
              ]}
              value={index}
              onChange={setIndex}
            />
            <Segmented
              label="scrimColor"
              options={SCRIM_COLORS}
              value={scrimColor}
              onChange={setScrimColor}
            />
            <Slider
              label="Opacity at index 1"
              value={middle}
              onChange={setMiddle}
            />
            <Slider label="Opacity at index 2" value={top} onChange={setTop} />
          </ControlGroup>
        }
        code={`const [index, setIndex] = useState(1);

<ModalBottomSheet
  detents={[
    0,
    { value: 140, scrimOpacity: ${Number(middle.toFixed(2))} },
    { value: 'content', scrimOpacity: ${Number(top.toFixed(2))} },
  ]}
  index={index}
  onIndexChange={setIndex}
  scrimColor="${scrimColor}"
  surface={
    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'white' }]} />
  }
>
  {/* ... */}
</ModalBottomSheet>;`}
      />
    );
  },
  { height: 420 }
);

const ExpensiveContent = ({ onLog }: { onLog: (message: string) => void }) => {
  const [count, setCount] = useState(0);

  useEffect(() => {
    onLog('<ExpensiveContent /> mounted');
    return () => onLog('<ExpensiveContent /> unmounted');
  }, [onLog]);

  return (
    <>
      <SheetText>This counter is state inside the sheet's content.</SheetText>
      <StageButton
        secondary
        label={`Tapped ${count} ${count === 1 ? 'time' : 'times'}`}
        onPress={() => setCount((current) => current + 1)}
      />
    </>
  );
};

export const LazyExample = interactiveExample(
  () => {
    const [index, setIndex] = useState(1);
    const [lazy, setLazy] = useState(true);
    const { entries, log, clear } = useEventLog();

    return (
      <Example
        stage={
          <>
            <StageContent>
              <StageButton label="Open sheet" onPress={() => setIndex(1)} />
            </StageContent>
            <StageSheet
              lazy={lazy}
              detents={[0, '65%']}
              index={index}
              onIndexChange={setIndex}
              onSettle={(settled) => log(`onSettle(${settled})`)}
              scrimColor="rgba(0, 0, 0, 0.4)"
            >
              <SheetBody title="Sheet content">
                <ExpensiveContent onLog={log} />
              </SheetBody>
            </StageSheet>
          </>
        }
        controls={
          <>
            <ControlGroup>
              <Toggle label="lazy" value={lazy} onChange={setLazy} />
              <Hint>
                Tap the counter, then close and reopen the sheet. With{' '}
                <code>lazy</code>, its state resets, and the content unmounts
                only once the sheet settles.
              </Hint>
            </ControlGroup>
            <ControlGroup>
              <EventLog
                entries={entries}
                onClear={clear}
                empty="Events appear here as they fire."
              />
            </ControlGroup>
          </>
        }
        code={`const [index, setIndex] = useState(1);

<ModalBottomSheet${lazy ? '\n  lazy' : ''}
  detents={[0, '65%']}
  index={index}
  onIndexChange={setIndex}
  surface={
    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'white' }]} />
  }
>
  <ExpensiveContent />
</ModalBottomSheet>;`}
      />
    );
  },
  { height: 320 }
);

const STACKED_SHEETS = [
  { name: 'A', height: 340, color: 'var(--example-tint-blue)' },
  { name: 'B', height: 240, color: 'var(--example-tint-green)' },
  { name: 'C', height: 140, color: 'var(--example-tint-purple)' },
];

export const StackingExample = interactiveExample(
  () => {
    // Most recently opened last, which is also the order the sheets stack in.
    const [openOrder, setOpenOrder] = useState<string[]>(['A', 'B']);

    const setOpen = (name: string, open: boolean) =>
      setOpenOrder((order) => {
        const others = order.filter((other) => other !== name);
        return open ? [...others, name] : others;
      });

    return (
      <Example
        stage={
          <>
            <StageContent>
              <StageButton
                label="Open sheet A"
                onPress={() => setOpen('A', true)}
              />
            </StageContent>
            {STACKED_SHEETS.map(({ name, height, color }, position) => (
              <StageSheet
                key={name}
                detents={[0, height]}
                index={openOrder.includes(name) ? 1 : 0}
                onIndexChange={(next) => setOpen(name, next === 1)}
                scrimColor="rgba(0, 0, 0, 0.25)"
                surfaceColor={color}
              >
                <View style={{ flex: 1 }}>
                  <SheetBody title={`Sheet ${name}`}>
                    {position < STACKED_SHEETS.length - 1 && (
                      <StageButton
                        secondary
                        label={`Open sheet ${STACKED_SHEETS[position + 1]!.name}`}
                        onPress={() =>
                          setOpen(STACKED_SHEETS[position + 1]!.name, true)
                        }
                      />
                    )}
                  </SheetBody>
                  {name === 'C' && (
                    <PeekingCat active={openOrder.includes('C')} />
                  )}
                </View>
              </StageSheet>
            ))}
          </>
        }
        controls={
          <>
            <ControlGroup>
              {STACKED_SHEETS.map(({ name }) => (
                <Toggle
                  key={name}
                  label={`Sheet ${name}`}
                  value={openOrder.includes(name)}
                  onChange={(open) => setOpen(name, open)}
                />
              ))}
            </ControlGroup>
            <ControlGroup>
              <Hint>
                The tree always renders A, B, C, but the last sheet you opened
                is on top. Open C and then A, and the taller A covers it.
              </Hint>
            </ControlGroup>
          </>
        }
        code={`// The tree order doesn't matter: the most recently opened sheet is on top.
<>
  <ModalBottomSheet detents={[0, 340]} index={a} onIndexChange={setA}>
    {/* Sheet A */}
  </ModalBottomSheet>
  <ModalBottomSheet detents={[0, 240]} index={b} onIndexChange={setB}>
    {/* Sheet B */}
  </ModalBottomSheet>
  <ModalBottomSheet detents={[0, 140]} index={c} onIndexChange={setC}>
    {/* Sheet C */}
  </ModalBottomSheet>
</>;`}
      />
    );
  },
  { height: 420 }
);

const STACK_SHEETS = [
  { name: 'A', tint: 'var(--example-tint-blue)' },
  { name: 'B', tint: 'var(--example-tint-green)' },
  { name: 'C', tint: 'var(--example-tint-purple)' },
  { name: 'D', tint: 'var(--example-tint-blue)' },
];

const STACK_DETENTS = [0, '50%', '100%'] as const;
const FULL = STACK_DETENTS.length - 1;

interface EditableLevel {
  peek: number;
  widthInset: number;
  /** The alpha of the black `dimColor`. */
  dim: number;
}

// The first is what native iOS sheets use; each deeper one steps further back.
const INITIAL_STACK_LEVELS: EditableLevel[] = [
  { peek: 10, widthInset: 32, dim: 0.12 },
  { peek: 8, widthInset: 64, dim: 0.2 },
  { peek: 6, widthInset: 96, dim: 0.28 },
];

const INITIAL_LEVEL_COUNT = 2;

const LEVEL_ORDINALS = ['1st', '2nd', '3rd'];

const toStackLevel = ({
  peek,
  widthInset,
  dim,
}: EditableLevel): StackLevel => ({
  peek,
  widthInset,
  dimColor: `rgba(0, 0, 0, ${dim})`,
});

export const StackedExample = interactiveExample(
  () => {
    const [stacked, setStacked] = useState(true);
    const [tinted, setTinted] = useState(true);
    const [indices, setIndices] = useState([FULL, FULL, FULL, 0]);
    const [levels, setLevels] = useState(INITIAL_STACK_LEVELS);
    const [levelCount, setLevelCount] = useState(INITIAL_LEVEL_COUNT);
    const [editing, setEditing] = useState(0);

    const openCount = indices.filter((index) => index > 0).length;
    // Opens the first `count` sheets, keeping the detent of any already open.
    const openSheets = (count: number) =>
      setIndices((current) =>
        current.map((index, sheet) => (sheet < count ? index || FULL : 0))
      );
    const setIndex = (sheet: number, index: number) =>
      setIndices((current) =>
        current.map((value, other) => (other === sheet ? index : value))
      );

    const shown = levels.slice(0, levelCount);
    const level = levels[Math.min(editing, levelCount - 1)]!;
    const editLevel = (change: Partial<EditableLevel>) =>
      setLevels((current) =>
        current.map((value, index) =>
          index === Math.min(editing, levelCount - 1)
            ? { ...value, ...change }
            : value
        )
      );

    return (
      <Example
        stage={
          // A provider of its own, so only this example's sheets stack.
          <BottomSheetProvider
            stacked={stacked}
            stackLevels={shown.map(toStackLevel)}
          >
            <StageContent>
              <StageButton
                label="Open sheet A"
                onPress={() => setIndex(0, FULL)}
              />
            </StageContent>
            {STACK_SHEETS.map(({ name, tint }, sheet) => {
              const next = STACK_SHEETS[sheet + 1];
              return (
                <StageSheet
                  key={name}
                  detents={[...STACK_DETENTS]}
                  index={indices[sheet]!}
                  onIndexChange={(index) => setIndex(sheet, index)}
                  scrimColor="rgba(0, 0, 0, 0.2)"
                  surfaceColor={tinted ? tint : undefined}
                >
                  <View style={{ flex: 1 }}>
                    <SheetBody title={`Sheet ${name}`}>
                      {next === undefined ? (
                        <SheetText>
                          Drag me to the middle detent: every sheet beneath
                          moves forward at once.
                        </SheetText>
                      ) : (
                        <StageButton
                          secondary
                          label={`Open sheet ${next.name}`}
                          onPress={() => setIndex(sheet + 1, FULL)}
                        />
                      )}
                    </SheetBody>
                    {next === undefined && (
                      <PeekingCat active={indices[sheet]! > 0} />
                    )}
                  </View>
                </StageSheet>
              );
            })}
          </BottomSheetProvider>
        }
        controls={
          <>
            <ControlGroup>
              <ControlRow>
                <Toggle label="stacked" value={stacked} onChange={setStacked} />
                <Toggle
                  label="Tinted sheets"
                  value={tinted}
                  onChange={setTinted}
                />
              </ControlRow>
              <Segmented
                label="Open sheets"
                options={STACK_SHEETS.map((_, sheet) => ({
                  value: sheet + 1,
                  label: String(sheet + 1),
                }))}
                value={openCount}
                onChange={openSheets}
              />
              <ControlRow>
                <Segmented
                  label="stackLevels"
                  options={LEVEL_ORDINALS.map((_, index) => ({
                    value: index + 1,
                    label: String(index + 1),
                  }))}
                  value={levelCount}
                  onChange={(count) => {
                    setLevelCount(count);
                    setEditing((current) => Math.min(current, count - 1));
                  }}
                />
                <Segmented
                  label="Edit level"
                  options={shown.map((_, index) => ({
                    value: index,
                    label: LEVEL_ORDINALS[index]!,
                  }))}
                  value={Math.min(editing, levelCount - 1)}
                  onChange={setEditing}
                />
              </ControlRow>
              <ControlRow>
                <Slider
                  label="peek"
                  min={0}
                  max={24}
                  value={level.peek}
                  formatValue={(value) => `${Math.round(value)} pt`}
                  onChange={(value) => editLevel({ peek: Math.round(value) })}
                />
                <Slider
                  label="widthInset"
                  min={0}
                  max={120}
                  value={level.widthInset}
                  formatValue={(value) => `${Math.round(value)} pt`}
                  onChange={(value) =>
                    editLevel({ widthInset: Math.round(value) })
                  }
                />
              </ControlRow>
              <ControlRow>
                <Slider
                  label="dimColor alpha"
                  min={0}
                  max={0.5}
                  value={level.dim}
                  onChange={(value) =>
                    editLevel({ dim: Math.round(value * 100) / 100 })
                  }
                />
                <ControlButton
                  label="Reset to defaults"
                  disabled={
                    levels === INITIAL_STACK_LEVELS &&
                    levelCount === INITIAL_LEVEL_COUNT
                  }
                  onClick={() => {
                    setLevels(INITIAL_STACK_LEVELS);
                    setLevelCount(INITIAL_LEVEL_COUNT);
                    setEditing(0);
                  }}
                />
              </ControlRow>
            </ControlGroup>
          </>
        }
        code={`<BottomSheetProvider${stacked ? '\n  stacked' : ''}
  stackLevels={[
${shown
  .map(
    ({ peek, widthInset, dim }) =>
      `    { peek: ${peek}, widthInset: ${widthInset}, dimColor: 'rgba(0, 0, 0, ${dim})' },`
  )
  .join('\n')}
  ]}
>
  <ModalBottomSheet detents={[0, '50%', '100%']} index={a} onIndexChange={setA}>
    {/* Sheet A */}
  </ModalBottomSheet>
  <ModalBottomSheet detents={[0, '50%', '100%']} index={b} onIndexChange={setB}>
    {/* Sheet B */}
  </ModalBottomSheet>
  {/* ... */}
</BottomSheetProvider>;`}
      />
    );
  },
  { height: 400 }
);

export const CloseRequestExample = interactiveExample(
  () => {
    const [index, setIndex] = useState(1);
    const [closes, setCloses] = useState(true);
    const { entries, log, clear } = useEventLog();

    return (
      <Example
        stage={
          <>
            <StageContent>
              <StageButton label="Open sheet" onPress={() => setIndex(1)} />
            </StageContent>
            <StageSheet
              detents={[0, '65%']}
              index={index}
              onIndexChange={setIndex}
              onCloseRequest={() => {
                log('onCloseRequest()');
                if (closes) setIndex(0);
              }}
              onSettle={(settled) => log(`onSettle(${settled})`)}
              scrimColor="rgba(0, 0, 0, 0.4)"
            >
              <SheetBody title="Press Escape or tap outside">
                <SheetText>
                  The sheet only reports the request. Your handler decides
                  whether it closes.
                </SheetText>
              </SheetBody>
            </StageSheet>
          </>
        }
        controls={
          <>
            <ControlGroup>
              <Toggle
                label="Handler closes the sheet"
                value={closes}
                onChange={setCloses}
              />
              <Hint>
                Press <kbd>Esc</kbd> or tap the scrim. On Android, the system
                Back button sends the same request.
              </Hint>
            </ControlGroup>
            <ControlGroup>
              <EventLog
                entries={entries}
                onClear={clear}
                empty="Events appear here as they fire."
              />
            </ControlGroup>
          </>
        }
        code={`const [index, setIndex] = useState(1);

<ModalBottomSheet
  detents={[0, '65%']}
  index={index}
  onIndexChange={setIndex}
  onCloseRequest={() => {${closes ? '\n    setIndex(0);' : '\n    // Keep the sheet open.'}
  }}
  surface={
    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'white' }]} />
  }
>
  {/* ... */}
</ModalBottomSheet>;`}
      />
    );
  },
  { height: 320 }
);
