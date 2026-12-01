import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Modal, Pressable, ScrollView, StyleSheet, View, findNodeHandle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Copy, Feedback, IconButton, useUiColors } from '../../components/ui';
import { useAccessibleMotion } from '../student-profile/motion';
import { timerLabel } from '../focus/model';
import { dueLabel } from '../tasks/model';
import { homeTaskLabel } from '../student-tasks/home-model';
import { moodOptions, moodCopy } from './mood-model';
import type { MoodSuggestion } from './mood-model';
import type { DailyMood } from './recommendations';
export function MoodDialog(p: { stage: 'select' | 'recommend' | 'result'; selected: DailyMood | null; choice: DailyMood | null; result: MoodSuggestion | null;
  cooldown: number; busy: boolean; error: string | null; now: Date; onSelect(m: DailyMood): void; onContinue(): void; onClose(): void;
  onSuggest(): void; onTask(): void; onTasks(): void; onBreak(): void; onRetry(): void }) {
  const c = useUiColors(), motion = useAccessibleMotion(), opacity = useRef(new Animated.Value(1)).current, heading = useRef<View>(null);
  const option = moodOptions.find(m => m.code === p.choice), mood = p.choice ?? 'focused', copy = moodCopy(mood, p.result), select = p.stage === 'select';
  useEffect(() => {
    opacity.stopAnimation(); opacity.setValue(motion.reduced ? 1 : 0);
    const animation = Animated.timing(opacity, { toValue: 1, duration: motion.reduced ? 0 : 150, useNativeDriver: true }); animation.start();
    const id = setTimeout(() => { const node = findNodeHandle(heading.current); if (node) AccessibilityInfo.setAccessibilityFocus(node); }, 180);
    return () => { clearTimeout(id); animation.stop(); };
  }, [p.stage, motion.reduced, opacity]);
  return <Modal visible transparent animationType="none" onRequestClose={p.onClose} statusBarTranslucent>
    <SafeAreaView style={s.scrim}><Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => { if (!select) p.onClose(); }} />
      <View testID="study-mood-dialog" accessibilityViewIsModal style={[s.dialog, { backgroundColor: c.surface }]}>
        <View style={s.close}><IconButton icon="close" label="Dismiss" disabled={p.busy} onPress={p.onClose} /></View>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <Animated.View style={{ opacity, gap: 16 }}>
            {!select && <View style={s.identity}><View style={[s.glyph, { backgroundColor: c.subtle }]}><Ionicons accessible={false} name={option?.icon ?? 'flash-outline'} size={24} color={c.action} /></View><Copy tone="muted" variant="label">{option?.label}</Copy></View>}
            <View ref={heading} accessible accessibilityRole="header"><Copy style={s.heading}>{select ? 'How are you feeling today?' : copy.heading}</Copy></View>
            {select ? <><View accessibilityRole="radiogroup" style={s.grid}>{moodOptions.map(m => <Pressable key={m.code} testID={`mood-${m.code}`} accessibilityRole="radio" accessibilityLabel={m.label} accessibilityState={{ checked: p.selected === m.code, disabled: p.busy }} disabled={p.busy} onPress={() => p.onSelect(m.code)}
              style={[s.option, { borderColor: p.selected === m.code ? c.primary : c.outline, borderWidth: p.selected === m.code ? 2.5 : 1.5, backgroundColor: p.selected === m.code ? c.subtle : c.surface }]}>
              {p.selected === m.code && <Ionicons accessible={false} name="checkmark-circle" size={22} color={c.action} style={s.check} />}<Copy style={s.emoji}>{m.emoji}</Copy><Copy variant="label" style={s.optionText}>{m.label}</Copy>
            </Pressable>)}</View><Button label="Continue" busy={p.busy} disabled={!p.selected || !!p.error} onPress={p.onContinue} /></> : <>
              <Copy tone="muted" style={s.body}>{copy.body}</Copy>
              {p.result?.kind === 'task' && <Pressable testID="mood-task" accessibilityRole="button" accessibilityLabel={`${p.result.task.priority === 'high' ? 'High priority. ' : ''}${p.result.task.title}. ${dueLabel(p.result.task, p.now)}. Open task details.`} onPress={p.onTask} style={[s.task, { backgroundColor: c.background, borderColor: c.border }]}>
                <View style={{ flex: 1, minWidth: 0 }}><Copy variant="label" style={{ fontSize: 17 }}>{p.result.task.priority === 'high' ? '★ ' : ''}{p.result.task.title}</Copy><Copy variant="caption" tone="muted">{dueLabel(p.result.task, p.now)}</Copy><Copy variant="caption" tone="action">{homeTaskLabel(p.result.task, p.now).label}</Copy></View><Ionicons accessible={false} name="chevron-forward" size={18} color={c.muted} />
              </Pressable>}
              {p.stage === 'recommend' && (mood === 'focused' || mood === 'unmotivated') && <Button label="Suggest a task" disabled={p.busy} onPress={p.onSuggest} />}
              {p.stage === 'recommend' && mood === 'stressed' && <>{p.cooldown > 0 && <Copy accessibilityLiveRegion="none" tone="muted">Available again in {timerLabel(p.cooldown)}</Copy>}<Button label="Take a break" accessibilityLabel={p.cooldown > 0 ? `Take a break unavailable. Available again in ${timerLabel(p.cooldown)}` : 'Take a break'} disabled={p.busy || p.cooldown > 0} onPress={p.onBreak} /></>}
              {p.result?.kind === 'unsuitable' && <Button label="View tasks" variant="secondary" onPress={p.onTasks} />}
              {p.result?.kind === 'unavailable' && <Button label="Retry tasks" variant="secondary" disabled={p.busy} onPress={p.onRetry} />}
              <Button label={p.stage === 'result' ? 'Close' : mood === 'tired' || mood === 'stressed' && p.cooldown > 0 ? 'Done' : 'Not now'} variant={mood === 'tired' ? 'primary' : 'quiet'} disabled={p.busy} onPress={p.onClose} />
            </>}
            {p.error && <><Feedback error message={p.error} /><Button label="Retry Study Mood" variant="quiet" disabled={p.busy} onPress={p.onRetry} /></>}
          </Animated.View>
        </ScrollView>
      </View>
    </SafeAreaView>
  </Modal>;
}
const s = StyleSheet.create({ scrim: { flex: 1, backgroundColor: 'rgba(8,12,28,.68)', alignItems: 'center', justifyContent: 'center', padding: 24 }, dialog: { width: '100%', maxWidth: 480, maxHeight: '95%', borderRadius: 24, overflow: 'hidden' }, close: { position: 'absolute', top: 6, right: 6, zIndex: 2 }, content: { paddingTop: 24, paddingHorizontal: 20, paddingBottom: 20 }, heading: { fontSize: 24, lineHeight: 30, fontWeight: '800', paddingRight: 36 }, body: { fontSize: 17, lineHeight: 25 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, option: { flexBasis: '45%', flexGrow: 1, minHeight: 92, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingVertical: 16, paddingHorizontal: 4, gap: 6 }, optionText: { fontSize: 16, textAlign: 'center' }, emoji: { fontSize: 30, lineHeight: 38 }, check: { position: 'absolute', right: 8, top: 8 }, identity: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 48, marginTop: -8 }, glyph: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }, task: { padding: 14, borderRadius: 14, borderWidth: 1, minHeight: 60, flexDirection: 'row', gap: 12, alignItems: 'center' } });
