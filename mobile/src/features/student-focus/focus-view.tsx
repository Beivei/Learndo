import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Copy, useUiColors } from '../../components/ui';
import { ProgressRing } from '../../components/progress-ring';
import { FOCUS_PRESETS } from './api';
import { focusCountdown } from './focus-duration';
import { DurationWheel } from './duration-wheel';
export interface FocusPresentation {
  mode: 'idle' | 'running' | 'paused' | 'complete' | 'break'; left: number; busy: boolean; actionsDisabled?: boolean; awake: boolean; resetOpen: boolean;
  plannedMinutes: number; preset: number | null; custom: number | null;
  onPreset(value: number): void; onCustomSelect(value: number): void;
  completion: string; hint: string; children?: ReactNode; onBack(): void; onPrimary(): void; onSecondary(): void;
  onAwake(value: boolean): void; onResetClose(): void; onResetConfirm(): void;
}
export function FocusView(p: FocusPresentation) {
  const c = useUiColors(), { width, fontScale } = useWindowDimensions(), size = Math.min(264, width - 64), complete = p.mode === 'complete';
  const stackActions = fontScale >= 1.6 || width < 315;
  const [durationOpen, setDurationOpen] = useState(false);
  useEffect(() => { if (p.mode !== 'idle') setDurationOpen(false); }, [p.mode]);
  const long = p.mode !== 'break' && p.plannedMinutes >= 60;
  const countdown = focusCountdown(p.left, long);
  const fraction = complete || p.mode === 'idle' ? 1 : Math.min(1, p.left / (p.mode === 'break' ? 300 : p.plannedMinutes * 60));
  const label = complete ? 'Complete' : p.mode === 'idle' ? 'Ready to focus' : p.mode === 'paused' ? 'Paused' : p.mode === 'break' ? 'Final break' : 'Focus';
  const primary = p.mode === 'idle' ? 'Start focus' : complete ? 'Start break' : p.mode === 'break' ? 'End break early' : p.left === 0 ? 'Complete Focus' : p.mode === 'paused' ? 'Resume' : 'Pause';
  return <SafeAreaView testID="focus-v41" style={[s.fill, { backgroundColor: c.background }]}>
    <View style={s.header}><Pressable accessibilityRole="button" accessibilityLabel="Back to Home" onPress={p.onBack} style={s.back}><Ionicons name="chevron-back" size={24} color={c.text} /></Pressable><Copy variant="heading" style={s.title}>Focus Timer</Copy></View>
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <View style={s.hero} accessible accessibilityLabel={complete ? `Session complete. ${p.completion}` : `${countdown}, ${label}`} accessibilityLiveRegion="none">
        <ProgressRing size={size} stroke={10} track={c.border} arcs={[{ start: 0, sweep: fraction * 360, color: c.primary }]} round>
          {complete ? <Ionicons accessible={false} name="checkmark" size={80} color={c.action} /> :
            <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
              style={[s.digits, { width: size - 44, color: c.text, fontSize: long ? 42 : 62 }]}>{countdown}</Text>}
          <Copy tone="muted" style={[s.label, { fontSize: 16, lineHeight: 23 }]}>{label}</Copy>
        </ProgressRing>
        <Copy tone="muted" style={s.center}>{complete ? `Session complete.\n${p.completion}` : p.hint}</Copy>
      </View>
      {p.mode === 'idle' && <View style={s.duration}><Copy variant="label">Duration</Copy>
        <View style={s.presets}>{FOCUS_PRESETS.map(minutes => {
          const selected = minutes === p.preset;
          return <Pressable key={minutes} accessibilityRole="button" accessibilityLabel={minutes + ' minutes'}
            accessibilityState={{ selected, disabled: p.busy }} disabled={p.busy} onPress={() => p.onPreset(minutes)}
            style={[s.pill, { borderColor: selected ? c.primary : c.border, backgroundColor: selected ? c.subtle : c.surface }]}>
            <Copy tone={selected ? 'action' : undefined} variant="label">{minutes}m</Copy>
          </Pressable>;
        })}</View>
        <Pressable accessibilityRole="button" accessibilityLabel="Custom duration" accessibilityState={{ selected: p.custom !== null, disabled: p.busy }}
          disabled={p.busy} onPress={() => setDurationOpen(true)}
          style={[s.pill, s.custom, { borderColor: p.custom !== null ? c.primary : c.border, backgroundColor: p.custom !== null ? c.subtle : c.surface }]}>
          <Copy variant="label" tone={p.custom !== null ? 'action' : undefined}>{p.custom === null ? 'Custom' : 'Custom · ' + focusCountdown(p.custom * 60, true)}</Copy>
        </Pressable>
        {durationOpen && <DurationWheel value={p.plannedMinutes} onCancel={() => setDurationOpen(false)}
          onConfirm={value => { p.onCustomSelect(value); setDurationOpen(false); }} />}
      </View>}
      <View style={[s.setting, { borderColor: c.border }]}><Copy variant="label" style={s.settingText}>Keep screen awake</Copy>
        <Switch accessibilityLabel="Keep Screen Awake" value={p.awake} onValueChange={p.onAwake}
          trackColor={{ false: c.border, true: c.primary }} thumbColor={p.awake ? c.onPrimary : c.muted} /></View>
      {p.children}
    </ScrollView>
    <View testID="focus-action-bar" style={[s.actions, { borderColor: c.border, backgroundColor: c.background }, stackActions && { flexDirection: 'column' }]}>
      <Button label={primary} busy={p.busy} disabled={p.actionsDisabled} style={[s.control, !stackActions && s.mainAction]} onPress={p.onPrimary} />
      {(complete || p.mode === 'running' || p.mode === 'paused') && <Pressable accessibilityRole="button"
        accessibilityState={{ disabled: p.busy || p.actionsDisabled || !complete && p.left === 0 }}
        disabled={p.busy || p.actionsDisabled || !complete && p.left === 0} onPress={p.onSecondary}
        style={({ pressed }) => [s.control, s.outlinedAction, !stackActions && s.secondAction, { borderColor: c.action,
          opacity: p.busy || p.actionsDisabled || !complete && p.left === 0 ? 0.55 : pressed ? 0.75 : 1 }]}>
        {!complete && <Ionicons name="refresh-outline" size={20} color={c.action} />}
        <Copy tone="action" variant="label" style={s.actionText}>{complete ? 'Done' : 'Reset'}</Copy>
      </Pressable>}
    </View>
    <Modal visible={p.resetOpen} transparent animationType="none" onRequestClose={p.onResetClose}>
      <SafeAreaView style={s.scrim}><View accessibilityViewIsModal style={[s.dialog, { backgroundColor: c.surface }]}><ScrollView contentContainerStyle={s.dialogContent}>
        <Copy variant="heading" accessibilityRole="header">Reset session?</Copy><Copy tone="muted">This will end your unfinished session. You won’t earn any points.</Copy>
        <Button label="No, keep session" disabled={p.busy} style={s.control} onPress={p.onResetClose} />
        <Pressable accessibilityRole="button" accessibilityLabel="Yes, reset session" disabled={p.busy} onPress={p.onResetConfirm} style={[s.destructive, { backgroundColor: c.dark ? '#B91C1C' : c.error }]}><Text style={s.destructiveText}>Yes, reset session</Text></Pressable>
      </ScrollView></View></SafeAreaView>
    </Modal>
  </SafeAreaView>;
}
const s = StyleSheet.create({ fill: { flex: 1 }, header: { minHeight: 56, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }, back: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }, title: { fontSize: 22, lineHeight: 28, fontWeight: '800', flex: 1 }, content: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 20, gap: 16 }, hero: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 28, paddingVertical: 28, minHeight: 360 }, digits: { fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'center', includeFontPadding: false }, label: { textAlign: 'center' }, center: { textAlign: 'center' }, duration: { gap: 10 }, presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, pill: { minHeight: 48, justifyContent: 'center', padding: 12, borderRadius: 12, borderWidth: 1 }, custom: { alignSelf: 'flex-start' }, setting: { minHeight: 52, paddingVertical: 8, borderTopWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }, settingText: { flex: 1 }, actions: { padding: 20, paddingTop: 12, borderTopWidth: 1, flexDirection: 'row', gap: 12 }, control: { minHeight: 56, borderRadius: 14 }, mainAction: { flex: 1.65, minWidth: 0 }, secondAction: { flex: 1, minWidth: 0 }, outlinedAction: { borderWidth: 1.5, flexDirection: 'row', gap: 7, padding: 10, alignItems: 'center', justifyContent: 'center' }, actionText: { textAlign: 'center', fontSize: 16, fontWeight: '700' }, scrim: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: 'rgba(8,12,28,.65)' }, dialog: { borderRadius: 20, maxHeight: '90%' }, dialogContent: { padding: 20, gap: 10 }, destructive: { minHeight: 56, borderRadius: 14, padding: 14, alignItems: 'center', justifyContent: 'center' }, destructiveText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' } });
