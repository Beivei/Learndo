import { usePresentation } from '../../theme/presentation';
import Ionicons from '@expo/vector-icons/Ionicons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen } from '../../components/screen';
import { classicBlue } from '../../theme/classic-blue';
import { breakRemaining, isActive, MOODS, remainingSeconds, shouldKeepAwake, timerLabel } from './model';
import { demoFocusRepository as repository } from './demo-storage';
import { useFocusDemo } from './focus-provider';
import { useFocusClock } from './use-focus-clock';
import { createAwakeController } from './keep-awake';
import { useCompletionAudio } from '../shop/completion-audio';
import { usePreferences } from '../profile/preferences-provider';
import { demoPreferencesRepository } from '../profile/demo-storage';

function Action({ label, onPress, disabled = false, secondary = false }: { label: string; onPress(): void; disabled?: boolean; secondary?: boolean }) {
  const { styles, ink, theme } = usePresentation(baseStyles);
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={[styles.action, secondary && styles.secondary, disabled && styles.disabled]}>
    <Text style={[styles.actionText, secondary && styles.secondaryText]}>{label}</Text>
  </Pressable>;
}

export function FocusScreen() {
  const audio = useCompletionAudio();
  const { styles, ink, theme } = usePresentation(baseStyles);
  const router = useRouter();
  const { state, busy, error, refresh, act } = useFocusDemo();
  const { now, focused, appActive } = useFocusClock();
  const preferences = usePreferences();
  const awakeEnabled = preferences.state?.keepScreenAwake ?? false;
  const [awakeError, setAwakeError] = useState(false);
  const mounted = useRef(true);
  const awake = useMemo(() => createAwakeController({ activate: activateKeepAwakeAsync, deactivate: deactivateKeepAwake }, 'LearnDO-Focus-Demo', () => {
    if (mounted.current) setAwakeError(true);
  }), []);
  const s = state?.session ?? null;
  const left = remainingSeconds(s, now);
  const runningBreak = state?.break?.status === 'running';
  const keepAwake = shouldKeepAwake(awakeEnabled, focused, appActive, s, now) && !error && !awakeError && !preferences.error;
  useEffect(() => { void awake.set(keepAwake); return () => { void awake.set(false); }; }, [awake, keepAwake]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; void awake.set(false); }; }, [awake]);

  function reset() {
    if (!s) return;
    const id = s.id;
    Alert.alert('Reset this Focus session?', 'This cancels your unfinished session. You can start a new 25-minute session afterward.', [
      { text: 'Keep session', style: 'cancel' },
      { text: 'Reset session', style: 'destructive', onPress: () => void act(() => repository.reset(id)) },
    ]);
  }

  return <SafeAreaView edges={['bottom']} style={styles.page}>
    <Screen title="Focus Timer" subtitle="One thing at a time. Make room to concentrate." home>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Home" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={styles.back}>
        <Ionicons name="arrow-back" color={ink(classicBlue.colors.primary)} size={20} /><Text style={styles.link}>Back to Home</Text>
      </Pressable>
      <View style={styles.demo}><Text style={styles.demoText}>Local demo · Timer and mood stay on this phone. Points and streaks are not awarded.</Text></View>
      {error && <View style={styles.errorCard}><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Action secondary label="Try again" onPress={() => void refresh()} disabled={busy} /></View>}
      {!state ? !error && <View style={styles.card}><ActivityIndicator color={ink(classicBlue.colors.primary)} /><Text style={styles.detail}>Loading your saved Focus session…</Text></View> : <>
        <View style={styles.card}>
          <View style={styles.badge}><Ionicons name={runningBreak ? 'cafe-outline' : 'timer-outline'} size={20} color={ink(classicBlue.colors.heading)} /><Text style={styles.badgeText}>{runningBreak ? 'SHORT BREAK' : s?.status === 'paused' ? 'PAUSED' : 'FOCUS · 25 MINUTES'}</Text></View>
          <Text accessibilityLabel={`${runningBreak ? 'Break' : 'Focus'} time remaining ${timerLabel(runningBreak ? breakRemaining(state, now) : isActive(s) ? left : s?.status === 'completed' ? 0 : 1500)}`} style={styles.timer}>
            {timerLabel(runningBreak ? breakRemaining(state, now) : isActive(s) ? left : s?.status === 'completed' ? 0 : 1500)}
          </Text>
          <Text style={styles.detail}>{runningBreak ? 'Rest your eyes and take a breath. This break is optional.' : s?.status === 'paused' ? 'Paused time does not count. Resume whenever you are ready.' : s?.status === 'running' ? left === 0 ? 'Your 25 minutes are ready. Tap Complete Focus below.' : 'Your progress is saved. Locking your phone does not cancel it.' : s?.status === 'cancelled' ? 'Session reset. A fresh start is ready when you are.' : s?.status === 'expired' ? 'The unfinished session expired. You can start fresh.' : s?.status === 'completed' ? 'Focus complete. Well done on making time to study.' : 'Start a 25-minute Focus session.'}</Text>
          {busy && <ActivityIndicator accessibilityLabel="Saving Focus change" color={ink(classicBlue.colors.primary)} />}
          {s?.status === 'running' && <Action label={left === 0 ? 'Complete Focus' : 'Pause'} disabled={busy || !!error} onPress={() => void act(async () => {
            if (left !== 0) return repository.pause(s.id);
            const saved = await repository.complete(s.id);
            audio.completed();
            return saved;
          })} />}
          {s?.status === 'paused' && <Action label="Resume" disabled={busy || !!error} onPress={() => void act(() => repository.resume(s.id))} />}
          {isActive(s) && <Action secondary label="Reset session" disabled={busy || !!error} onPress={reset} />}
          {!isActive(s) && s?.status !== 'completed' && <Action label="Start Focus" disabled={busy || !!error || (s?.status === 'expired' && !s.expiredNoticeSeenAt)} onPress={() => void act(() => repository.start())} />}
          {runningBreak && s && <Action secondary label="Skip break" disabled={busy || !!error} onPress={() => void act(() => repository.skipBreak(s.id))} />}
        </View>
        {s?.status === 'completed' && <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>How did that feel?</Text>
          <Text style={styles.detail}>Optional Study Mood · only saved with this demo session.</Text>
          {!state.moodHandled ? <>
            <View style={styles.moods}>{MOODS.map(mood => <Pressable key={mood} accessibilityRole="button" accessibilityLabel={`Study mood: ${mood}`} disabled={busy || !!error} style={styles.mood} onPress={() => void act(() => repository.setMood(s.id, mood))}><Text style={styles.moodText}>{mood[0]!.toUpperCase() + mood.slice(1)}</Text></Pressable>)}</View>
            <Action secondary label="Skip mood" disabled={busy || !!error} onPress={() => void act(() => repository.setMood(s.id, null))} />
          </> : <Text accessibilityLiveRegion="polite" style={styles.saved}>{s.mood ? `Mood saved: ${s.mood[0]!.toUpperCase() + s.mood.slice(1)}` : 'Mood skipped. That is okay.'}</Text>}
          {state.break?.status === 'ready' && <>
            <Action label="Start 5-minute break" disabled={busy || !!error} onPress={() => void act(() => repository.startBreak(s.id))} />
            <Action secondary label="Skip break" disabled={busy || !!error} onPress={() => void act(() => repository.skipBreak(s.id))} />
          </>}
          {state.break?.status === 'completed' && <Text accessibilityLiveRegion="polite" style={styles.saved}>Break complete. Ready when you are.</Text>}
          {(state.break?.status === 'completed' || state.break?.status === 'skipped') && <Action label="Start next Focus session" disabled={busy || !!error} onPress={() => void act(() => repository.start())} />}
        </View>}
      </>}
      <View style={styles.setting}>
        <View style={styles.settingText}><Text style={styles.title}>Keep Screen Awake</Text><Text style={styles.detail}>Only while Focus is running and this screen is visible. Off by default.</Text></View>
        <Switch accessibilityLabel="Keep Screen Awake" value={awakeEnabled} disabled={!preferences.state || preferences.busy || !!preferences.error} onValueChange={value => { setAwakeError(false); void preferences.act(() => demoPreferencesRepository.setKeepScreenAwake(value)); }} trackColor={{ false: '#A4B4C9', true: theme.primary }} thumbColor="#FFFFFF" />
      </View>
      {awakeError && <Text accessibilityRole="alert" style={styles.error}>Screen awake could not be enabled. Your timer is still saved.</Text>}
      {preferences.error && <Text accessibilityRole="alert" style={styles.error}>{preferences.error} Open Settings to retry.</Text>}
      <Text style={styles.footer}>An unfinished session expires 2 hours after its last Start, Pause or Resume. There are no background reminders. This demo keeps the latest session; server activity tracking and rewards come later.</Text>
    </Screen>
  </SafeAreaView>;
}

const baseStyles = StyleSheet.create({
  page: { flex: 1, backgroundColor: classicBlue.colors.page },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }, link: { color: classicBlue.colors.primary, fontSize: 16, fontWeight: '700' },
  demo: { padding: 12, borderRadius: 12, backgroundColor: '#EEF5FF' }, demoText: { color: classicBlue.colors.primary, fontSize: 13, lineHeight: 20 },
  card: { padding: 22, borderRadius: 24, backgroundColor: '#FFFFFF', alignItems: 'stretch', gap: 16 },
  badge: { alignSelf: 'center', flexDirection: 'row', gap: 8, alignItems: 'center' }, badgeText: { color: classicBlue.colors.heading, fontWeight: '800', fontSize: 14 },
  timer: { color: classicBlue.colors.primary, fontSize: 64, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'center', letterSpacing: 2 },
  detail: { color: classicBlue.colors.muted, fontSize: 14, lineHeight: 22 },
  action: { minHeight: 50, padding: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: classicBlue.colors.primary, borderRadius: 14 },
  actionText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' }, secondary: { backgroundColor: '#EAF2FF' }, secondaryText: { color: classicBlue.colors.primary }, disabled: { opacity: 0.5 },
  title: { color: classicBlue.colors.heading, fontSize: 18, fontWeight: '800' },
  moods: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, mood: { padding: 14, minHeight: 48, backgroundColor: '#EAF2FF', borderRadius: 14, flexGrow: 1, alignItems: 'center' }, moodText: { color: classicBlue.colors.primary, fontWeight: '700', fontSize: 15 },
  saved: { color: '#146134', fontSize: 15, lineHeight: 22, fontWeight: '600' },
  setting: { backgroundColor: classicBlue.colors.card, padding: 18, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 12 }, settingText: { flex: 1, gap: 5 },
  footer: { color: classicBlue.colors.text, fontSize: 13, lineHeight: 21 }, error: { color: '#AF1831', lineHeight: 21 }, errorCard: { backgroundColor: '#FFFFFF', padding: 16, borderRadius: 16, gap: 10 },
});
