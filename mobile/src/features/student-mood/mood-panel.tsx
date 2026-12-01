import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { AppState, Pressable, Vibration, View } from 'react-native';
import { Button, Copy, Feedback, useUiColors } from '../../components/ui';
import { Sheet } from '../../components/sheet';
import { dateKey } from '../../lib/calendar-time';
import { useAuth } from '../auth/provider';
import { useStudentWorkspace } from '../student-tasks/provider';
import { useStudentFeatures } from '../student-features/provider';
import { COFFEE_CUP, cosmetic } from '../student-profile/catalog';
import { dueLabel } from '../tasks/model';
import { timerLabel } from '../focus/model';
import { cooldownSeconds, stressSeconds } from './api';
import type { DailyMood } from './recommendations';
import { useStudentMood } from './provider';
import { MoodDialog } from './mood-dialog';
import { StressView } from './stress-view';
import { suggestMoodTask } from './mood-model';
import type { MoodSuggestion } from './mood-model';
import { useStressFeedback, useStressPreferences } from './stress-feedback-native';

export function StudentMoodPanel({ now = new Date() }: { now?: Date }) {
  const { data, busy, error, refresh, change } = useStudentMood(), tasks = useStudentWorkspace(), { shop } = useStudentFeatures(), { state } = useAuth(), c = useUiColors(), router = useRouter();
  const [tick, setTick] = useState(performance.now()), [foreground, setForeground] = useState(AppState.currentState === 'active'), [focused, setFocused] = useState(false);
  const [stage, setStage] = useState<'select' | 'recommend' | 'result' | null>(null), [selected, setSelected] = useState<DailyMood | null>(null), [result, setResult] = useState<MoodSuggestion | null>(null);
  const [breakStage, setBreakStage] = useState<'ready' | 'playing' | 'complete' | null>(null), [detailsId, setDetailsId] = useState<string | null>(null);
  const mutation = useRef(false), attempted = useRef<string | null>(null), handled = useRef(''), continuing = useRef(false), rollover = useRef(''), pendingEnd = useRef<'complete' | 'cancel' | null>(null);
  const zone = state.user?.timeZoneId ?? 'Asia/Manila', accountId = String(state.user?.id ?? 'unavailable'), preferences = useStressPreferences(accountId);
  const active = focused && foreground, remaining = data ? stressSeconds(data, tick) : null, cooldown = data ? cooldownSeconds(data, tick) : 0;
  const feedback = useStressFeedback(!!breakStage && breakStage !== 'complete' && active && preferences.sound && !!shop.data?.soundEffectsEnabled && (remaining === null || remaining > 0));
  useFocusEffect(useCallback(() => { setFocused(true); void refresh(); return () => setFocused(false); }, [refresh]));
  useEffect(() => { const sub = AppState.addEventListener('change', s => { setForeground(s === 'active'); if (s === 'active') { setTick(performance.now()); void refresh(); } }); return () => sub.remove(); }, [refresh]);
  useEffect(() => { if (!active) return; setTick(performance.now()); const timer = setInterval(() => setTick(performance.now()), remaining === null && cooldown === 0 ? 30_000 : 250); return () => clearInterval(timer); }, [active, remaining === null, cooldown > 0]);
  const projected = data ? new Date(Date.parse(data.serverNow) + Math.max(0, tick - data.receivedAt)) : now;
  const currentDay = data?.localDate === dateKey(projected, zone);
  useEffect(() => {
    if (!data || !active || busy) return;
    if (!currentDay) { const key = `${data.localDate}:${dateKey(projected, zone)}`; if (rollover.current !== key) { rollover.current = key; setStage(null); void refresh(); } return; }
    const key = `${accountId}:${data.localDate}`;
    if (!data.choice && !data.dismissed && handled.current !== key) { handled.current = key; setSelected(null); setResult(null); setStage('select'); }
    if (continuing.current && data.choice) { continuing.current = false; setStage('recommend'); }
    if (data.stressBreakStartedAt) { setStage(null); setBreakStage('playing'); }
    else if (pendingEnd.current === 'complete' && cooldown > 0) { pendingEnd.current = null; setBreakStage('complete'); }
    else if (pendingEnd.current === 'cancel') { pendingEnd.current = null; setBreakStage(null); }
  }, [data, active, busy, currentDay, accountId, tick, now.getTime(), refresh]);
  async function mutate(action: Parameters<typeof change>[0]) {
    if (busy || mutation.current || error || !data) return false;
    mutation.current = true; try { return await change(action); } catch { return false; } finally { mutation.current = false; }
  }
  useEffect(() => {
    if (!data?.stressBreakStartedAt || remaining !== 0 || busy || !active || attempted.current === data.stressBreakStartedAt) return;
    attempted.current = data.stressBreakStartedAt; pendingEnd.current = 'complete';
    void mutate(api => api.act('stress-complete')).then(saved => { if (saved) { setBreakStage('complete'); feedback.stop(); } });
  }, [data?.stressBreakStartedAt, remaining, busy, active]);
  function closeMood() {
    if (busy || mutation.current) return;
    const select = stage === 'select'; setStage(null); continuing.current = false;
    if (select && data && !data.choice) void mutate(api => api.act('dismiss'));
  }
  function openBreak() {
    if (!data || !currentDay || data.choice !== 'stressed' || cooldown > 0 || busy || shop.busy || error || !shop.data || shop.error) return;
    setStage(null); setBreakStage(remaining === null ? 'ready' : 'playing');
  }
  function closeBreak() {
    if (busy || mutation.current) return;
    feedback.stop();
    if (data?.stressBreakStartedAt) { pendingEnd.current = 'cancel'; void mutate(api => api.act('stress-cancel')).then(saved => { if (saved) setBreakStage(null); }); }
    else setBreakStage(null);
  }
  function begin(surprise: boolean) {
    if (!active || remaining !== null || cooldown > 0 || !currentDay || data?.choice !== 'stressed' || shop.busy || shop.error || !shop.data) return;
    feedback.stop(); attempted.current = null; void mutate(api => api.start(surprise)).then(saved => { if (saved) setBreakStage('playing'); });
  }
  function chooseObject(code: string) {
    if (remaining !== null || busy || mutation.current || shop.busy || shop.error || !shop.data) return;
    const item = shop.data.items.find(i => i.code === code && i.owned && i.isActive && i.kind === 'stressObject');
    if (code !== COFFEE_CUP && !item) return;
    feedback.stop(); void shop.change(api => api.equip('stressObject', code === COFFEE_CUP ? null : item!.id)).catch(() => {});
  }
  function suggestion() { setResult(suggestMoodTask(data?.choice ?? 'focused', tasks.error ? null : tasks.data?.tasks ?? null, projected, zone)); setStage('result'); }
  const activeCode=remaining!==null?data?.stressObjectCode:shop.data?.appearance?.stressObject;
  const code=activeCode&&['stress_slime','stress_pancake','stress_marshmallow','stress_pop_it'].includes(activeCode)?activeCode:COFFEE_CUP;
  const owned = [COFFEE_CUP, ...(shop.data?.items.filter(i => i.kind === 'stressObject' && i.owned && i.isActive && cosmetic(i.code) && i.code !== COFFEE_CUP).map(i => i.code) ?? [])];
  const task = detailsId ? tasks.data?.tasks.find(t => t.id === detailsId && !t.deletedAt) : null;
  return <>
    {error && <View style={{ gap: 8 }}><Feedback error message={error} /><Button label="Retry Study Mood" variant="quiet" disabled={busy} onPress={() => { attempted.current = null; void refresh(); }} /></View>}
    {currentDay && data?.choice === 'stressed' && <Pressable testID="home-stress-shortcut" accessibilityRole="button" accessibilityState={{ disabled: cooldown > 0 || busy }} accessibilityLabel={cooldown > 0 ? `Stress Break available in ${timerLabel(cooldown)}` : 'Stress Break. Play again'} disabled={cooldown > 0 || busy} onPress={openBreak}
      style={{ minHeight: 56, padding: 16, borderWidth: 1, borderRadius: 14, borderColor: c.border, backgroundColor: c.surface, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Copy style={{ flex: 1 }}>Stress Break</Copy><Copy tone={cooldown > 0 ? 'muted' : 'action'} accessibilityLiveRegion="none">{cooldown > 0 ? `◷ ${timerLabel(cooldown)}` : 'Play again ›'}</Copy>
    </Pressable>}
    {stage && active && <MoodDialog stage={stage} selected={selected} choice={data?.choice ?? selected} result={result} cooldown={cooldown} busy={busy} error={error} now={projected}
      onSelect={setSelected} onContinue={() => { if (!selected || !data || !currentDay) return; continuing.current = true; void mutate(api => api.choose(selected)).then(saved => { if (saved) setStage('recommend'); }); }} onClose={closeMood} onSuggest={suggestion}
      onTask={() => { if (result?.kind !== 'task') return; setDetailsId(result.task.id); setStage(null); void tasks.refresh(); }} onTasks={() => { setStage(null); router.navigate('/(student)/tasks'); }} onBreak={openBreak}
      onRetry={() => { if (result?.kind === 'unavailable') { void tasks.refresh(); setStage('recommend'); setResult(null); } else void refresh(); }} />}
    {breakStage && active && <StressView stage={breakStage} code={code} owned={owned} left={remaining} busy={busy || shop.busy} active={active} sound={preferences.sound} haptics={preferences.haptics} preferencesReady={preferences.ready}
      masterSound={!!shop.data?.soundEffectsEnabled} error={error ?? shop.error ?? feedback.error} onPreference={preferences.set} onClose={closeBreak} onStart={begin} onSelect={chooseObject}
      onTap={(direction,automatic) => { if (!active) return; if (preferences.haptics && !automatic) Vibration.vibrate(12); feedback.tap(code,direction); }} onRetry={() => { attempted.current = null; void refresh(); void shop.refresh(); }} />}
    {detailsId && active && <Sheet title="Task Details" onClose={() => setDetailsId(null)}>
      {tasks.error ? <><Feedback error message="Task details couldn’t load. Refresh before continuing." /><Button label="Retry task details" onPress={() => void tasks.refresh()} /></> : task ? <><Copy variant="heading">{task.title}</Copy><Copy tone="muted">{dueLabel(task, projected)}</Copy><Copy>Priority: {task.priority}</Copy>{task.subjectName && <Copy>{task.subjectName}</Copy>}{task.description && <Copy>{task.description}</Copy>}<Copy tone="muted">{task.status === 'completed' ? 'Completed' : 'Pending'}</Copy></> : <Copy tone="muted">This task is no longer available.</Copy>}
      <Button label="Back to Home" variant="secondary" onPress={() => setDetailsId(null)} />
    </Sheet>}
  </>;
}
