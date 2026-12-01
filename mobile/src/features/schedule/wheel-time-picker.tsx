import { Fragment, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Copy, useUiColors } from '../../components/ui';
import { useAccessibleMotion } from '../student-profile/motion';
import { createWheelSelection, initialWheelValue, wheelTime } from './wheel-selection';
import { ScheduleSheet, scheduleVisual } from './visual-ui';

export function WheelTimePicker({ value, title, onCancel, onConfirm, taskPresentation = false }: {
  value: string; title: string; taskPresentation?: boolean; onCancel(): void; onConfirm(time: string): void;
}) {
  const colors = useUiColors(), { reduced } = useAccessibleMotion(), { fontScale, height, width } = useWindowDimensions();
  const [, redraw] = useState(0);
  const initial = useRef(initialWheelValue(value)).current;
  const visibleRows = height < 480 ? 3 : 5;
  const paddingRows = (visibleRows - 1) / 2;
  // A picker keeps one row geometry for its lifetime so scroll offsets and selection agree.
  const row = useRef(taskPresentation ? Math.max(48, Math.ceil(28 * fontScale + 10)) : 40).current;
  const stacked = width < 300 || fontScale > 1.6;
  const selection = useRef({
    hour: createWheelSelection(initial.hour, 11, row),
    minute: createWheelSelection(initial.minute, 59, row),
    period: createWheelSelection(initial.period, 1, row),
  }).current;
  const scrolls = useRef<Partial<Record<keyof typeof selection, ScrollView | null>>>({});
  const closed = useRef(false), initialized = useRef(new Set<string>());
  function finish(confirm: boolean) {
    if (closed.current) return;
    closed.current = true;
    if (confirm) {
      onConfirm(wheelTime({ hour: selection.hour.current(), minute: selection.minute.current(), period: selection.period.current() }));
    } else onCancel();
  }
  return <ScheduleSheet title={title} hideClose={taskPresentation} onClose={() => finish(false)}>
    <ScrollView style={styles.sheetContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={styles.wheels}>
        <View pointerEvents="none" style={[styles.band, { top: row * paddingRows, height: row, backgroundColor: colors.subtle }]} />
        {(['hour', 'minute', 'period'] as const).map(key => {
          const count = key === 'hour' ? 12 : key === 'minute' ? 60 : 2, control = selection[key];
          const label = (i: number) => key === 'hour' ? String(i + 1) : key === 'minute' ? String(i).padStart(2, '0') : i === 0 ? 'AM' : 'PM';
          const current = control.current();
          const jump = (i: number) => scrolls.current[key]?.scrollTo({ y: i * row, animated: !reduced });
          return <Fragment key={key}>
            {key === 'minute' && <Copy importantForAccessibility="no" maxFontSizeMultiplier={taskPresentation ? undefined : 1.35} tone="action" style={styles.colon}>:</Copy>}
            <View style={styles.column} accessible accessibilityRole="adjustable"
              accessibilityLabel={key === 'period' ? 'AM or PM' : key === 'hour' ? 'Hour' : 'Minute'}
              accessibilityValue={{ min: 0, max: count - 1, now: current, text: label(current) + (key === 'minute' ? ' minutes' : '') }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={event => {
                const delta = event.nativeEvent.actionName === 'increment' ? 1 : event.nativeEvent.actionName === 'decrement' ? -1 : 0;
                if (delta) { jump(control.adjust(delta)); redraw(n => n + 1); }
              }}>
              <ScrollView ref={ref => { scrolls.current[key] = ref; }} style={{ height: row * visibleRows }} contentContainerStyle={{ paddingVertical: row * paddingRows }}
                nestedScrollEnabled showsVerticalScrollIndicator={false} overScrollMode="never" snapToInterval={row}
                decelerationRate="fast" scrollEventThrottle={16}
                onContentSizeChange={() => {
                  if (!initialized.current.has(key)) {
                    initialized.current.add(key); scrolls.current[key]?.scrollTo({ y: control.current() * row, animated: false });
                  }
                }}
                onScrollBeginDrag={event => {
                  const y = event.nativeEvent.contentOffset.y;
                  scrolls.current[key]?.scrollTo({ y, animated: false });
                  control.drag(y, event.timeStamp); redraw(n => n + 1);
                }}
                onScroll={event => {
                  const before = control.current();
                  control.scroll(event.nativeEvent.contentOffset.y, event.timeStamp);
                  if (before !== control.current()) redraw(n => n + 1);
                }}>
                {Array.from({ length: count }, (_, i) => {
                  const distance = Math.abs(current - i);
                  return <Pressable key={i} accessible={false} importantForAccessibility="no-hide-descendants"
                    onPress={() => { control.tap(i); jump(i); redraw(n => n + 1); }} style={[styles.option, { height: row }]}>
                    <Copy tone={distance ? 'muted' : 'action'} maxFontSizeMultiplier={taskPresentation ? undefined : 1.35}
                      style={[styles.value, distance === 0 ? styles.selected : { opacity: distance === 1 ? 0.9 : 0.48 }]}>{label(i)}</Copy>
                  </Pressable>;
                })}
              </ScrollView>
            </View>
          </Fragment>;
        })}
      </View>
      <View style={[styles.actions, stacked && styles.stacked]}>
        <Button label="Cancel" variant="secondary" style={[styles.button, !stacked && styles.sideBySide, { backgroundColor: 'transparent', borderColor: colors.action }]} onPress={() => finish(false)} />
        <Button label="Confirm" style={[styles.button, !stacked && styles.sideBySide]} onPress={() => finish(true)} />
      </View>
    </ScrollView>
  </ScheduleSheet>;
}

const styles = StyleSheet.create({
  sheetContent: { flexGrow: 0 },
  wheels: { flexDirection: 'row', alignItems: 'center', position: 'relative', paddingHorizontal: 8 },
  band: { position: 'absolute', left: 0, right: 0, borderRadius: 8 },
  column: { flex: 1, minWidth: 0 },
  colon: { fontSize: 22, lineHeight: 27, fontWeight: '800', textAlign: 'center', width: 16 },
  option: { alignItems: 'center', justifyContent: 'center' },
  value: { fontSize: 21, lineHeight: 27, fontWeight: '500' },
  selected: { fontSize: 22, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  stacked: { flexDirection: 'column' },
  button: scheduleVisual.primary,
  sideBySide: { flexGrow: 1, flexBasis: 0 },
});
