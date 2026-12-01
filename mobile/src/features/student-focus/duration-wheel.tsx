import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Copy, useUiColors } from '../../components/ui';
import { createWheelSelection } from '../schedule/wheel-selection';
import { ScheduleSheet } from '../schedule/visual-ui';
import { useAccessibleMotion } from '../student-profile/motion';
import { durationInMinutes, durationMinuteRange } from './focus-duration';

function DurationColumn({ label, min, max, value, row, rows, onChange }: {
  label: string; min: number; max: number; value: number; row: number; rows: number; onChange(value: number): void;
}) {
  const ref = useRef<ScrollView>(null), aligned = useRef(false), { reduced } = useAccessibleMotion();
  const selection = useRef(createWheelSelection(value - min, max - min, row)).current;
  const jump = (i: number) => ref.current?.scrollTo({ y: i * row, animated: !reduced });
  return <View style={styles.column} accessible accessibilityRole={min === max ? undefined : 'adjustable'} accessibilityLabel={label}
    accessibilityValue={{ min, max, now: value, text: String(value) }}
    accessibilityActions={min === max ? [] : [{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={e => {
      const delta = e.nativeEvent.actionName === 'increment' ? 1 : e.nativeEvent.actionName === 'decrement' ? -1 : 0;
      if (!delta) return;
      const i = selection.adjust(delta);
      onChange(i + min); jump(i);
    }}>
    <ScrollView ref={ref} style={{ height: rows * row }} contentContainerStyle={{ paddingVertical: (rows - 1) / 2 * row }}
      scrollEnabled={min !== max} nestedScrollEnabled overScrollMode="never" showsVerticalScrollIndicator={false}
      snapToInterval={row} decelerationRate="fast" scrollEventThrottle={16}
      onContentSizeChange={() => {
        if (aligned.current) return;
        aligned.current = true;
        ref.current?.scrollTo({ y: selection.current() * row, animated: false });
      }}
      onScrollBeginDrag={event => {
        const y = event.nativeEvent.contentOffset.y;
        ref.current?.scrollTo({ y, animated: false });
        selection.drag(y, event.timeStamp);
        onChange(selection.current() + min);
      }}
      onScroll={event => {
        if (!aligned.current) return;
        const before = selection.current();
        selection.scroll(event.nativeEvent.contentOffset.y, event.timeStamp);
        if (before !== selection.current()) onChange(selection.current() + min);
      }}>
      {Array.from({ length: max - min + 1 }, (_, index) => {
        const option = min + index, distance = Math.abs(value - option);
        return <Pressable key={option} accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.option, { height: row }]}
          onPress={() => { selection.tap(index); onChange(option); jump(index); }}>
          <Copy tone={distance ? 'muted' : 'action'} style={[styles.value,
            distance ? { opacity: distance === 1 ? 0.7 : 0.4 } : styles.selected]}>{String(option).padStart(2, '0')}</Copy>
        </Pressable>;
      })}
    </ScrollView>
  </View>;
}

export function DurationWheel({ value, onCancel, onConfirm }: { value: number; onCancel(): void; onConfirm(minutes: number): void }) {
  const colors = useUiColors(), { height, fontScale, width } = useWindowDimensions();
  const row = useRef(Math.max(44, Math.ceil(34 * fontScale + 8))).current;
  const rows = height < 570 || fontScale > 1.65 ? 3 : 5;
  const [draft, setDraft] = useState(value), current = useRef(value);
  const hour = Math.floor(draft / 60), minute = draft % 60, range = durationMinuteRange(hour);
  function select(h: number, m: number) {
    current.current = durationInMinutes(h, m);
    setDraft(current.current);
  }
  return <ScheduleSheet title="Custom duration" onClose={onCancel} hideClose>
    <ScrollView style={styles.body} keyboardShouldPersistTaps="handled" bounces={false} showsVerticalScrollIndicator={false}>
    <View style={styles.wheelArea}>
    <View style={styles.head}>
      <Copy tone="muted" variant="caption" style={styles.label}>Hours</Copy>
      <View style={styles.separator} />
      <Copy tone="muted" variant="caption" style={styles.label}>Minutes</Copy>
    </View>
    <View style={styles.wheels}>
      <View pointerEvents="none" style={[styles.band, { top: (rows - 1) / 2 * row, height: row, backgroundColor: colors.subtle }]} />
      <DurationColumn label="Hours" min={0} max={5} value={hour} row={row} rows={rows}
        onChange={value => select(value, current.current % 60)} />
      <Copy accessible={false} importantForAccessibility="no" tone="action" style={[styles.separator, styles.colon]}>:</Copy>
      <DurationColumn key={`${range.min}:${range.max}`} label="Minutes" {...range} value={minute} row={row} rows={rows}
        onChange={value => select(Math.floor(current.current / 60), value)} />
    </View>
    </View>
    <View style={[styles.actions, (fontScale > 1.6 || width < 325) && styles.stacked]}>
      <Button label="Cancel" variant="secondary" style={styles.action} onPress={onCancel} />
      <Button label="Confirm" style={styles.action} onPress={() => onConfirm(current.current)} />
    </View>
    </ScrollView>
  </ScheduleSheet>;
}

const styles = StyleSheet.create({
  body: { flexGrow: 0, flexShrink: 1, marginTop: 8 },
  wheelArea: { width: '100%', maxWidth: 300, alignSelf: 'center' },
  head: { flexDirection: 'row' }, label: { flex: 1, textAlign: 'center' },
  wheels: { flexDirection: 'row', alignItems: 'center', position: 'relative' },
  band: { position: 'absolute', left: 0, right: 0, borderRadius: 12 },
  column: { flex: 1, minWidth: 0 }, option: { alignItems: 'center', justifyContent: 'center' },
  value: { fontSize: 27, lineHeight: 34, fontVariant: ['tabular-nums'], fontWeight: '500' },
  selected: { fontWeight: '700' }, separator: { width: 24 }, colon: { textAlign: 'center', fontSize: 23 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 }, stacked: { flexDirection: 'column' }, action: { flexGrow: 1, flexBasis: 'auto' },
});
