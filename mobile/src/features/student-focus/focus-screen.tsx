import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { AppState } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { FocusView } from './focus-view';
import { completionCopy, resetStillAllowed } from './presentation-model';
import { Button, Copy, Feedback, StatePanel, Surface } from '../../components/ui';
import { createAwakeController } from '../focus/keep-awake';
import { useCompletionAudio } from '../shop/audio-player-provider';
import { useStudentWorkspace } from '../student-tasks/provider';
import { DEFAULT_FOCUS_MINUTES, focusRemaining } from './api';
import { useStudentFocus } from './provider';

export function StudentFocusScreen() {
  const { data, busy, error, refresh, change } = useStudentFocus(), tasks = useStudentWorkspace(), audio = useCompletionAudio(), router = useRouter();
  const [focused, setFocused] = useState(false), [active, setActive] = useState(AppState.currentState === 'active'), [tick, setTick] = useState(performance.now());
  const [keepAwake, setKeepAwake] = useState(false), [awakeError, setAwakeError] = useState(false);
  const [done, setDone] = useState(false), [breakNotice, setBreakNotice] = useState('');
  const [reset, setReset] = useState<{ id: string; openedAt: number } | null>(null), mutation = useRef(false);
  const [preset, setPreset] = useState<number>(DEFAULT_FOCUS_MINUTES), [custom, setCustom] = useState<number | null>(null);
  const minutes = custom ?? preset;
  const [breakEnd, setBreakEnd] = useState<number | null>(null);
  const awake = useMemo(() => createAwakeController({ activate: activateKeepAwakeAsync, deactivate: deactivateKeepAwake }, 'LearnDO-Student-Focus', () => setAwakeError(true)), []);
  useFocusEffect(useCallback(() => { setFocused(true); void refresh(); return () => setFocused(false); }, [refresh]));
  useEffect(() => { const sub = AppState.addEventListener('change', s => { setActive(s === 'active'); if (s === 'active') void refresh(); }); return () => sub.remove(); }, [refresh]);
  useEffect(() => { if (!focused || !active) return; setTick(performance.now()); const timer = setInterval(() => setTick(performance.now()), 1000); return () => clearInterval(timer); }, [focused, active]);
  const s = data?.session, left = data ? focusRemaining(data, tick) : DEFAULT_FOCUS_MINUTES * 60;
  const running = s?.status === 'running', unfinished = running || s?.status === 'paused';
  const expiresIn = data && s ? (Date.parse(s.expiresAt) - Date.parse(data.serverNow)) / 1000 - Math.max(0, (tick - data.receivedAt) / 1000) : null;
  const wantAwake = keepAwake && focused && active && running && left > 0 && expiresIn !== null && expiresIn > 0 && !error && !awakeError;
  useEffect(() => { if (data && unfinished && expiresIn !== null && expiresIn <= 0 && focused && active && !busy) void refresh(); }, [data, unfinished, expiresIn, focused, active, busy, refresh]);
  useEffect(() => { void awake.set(wantAwake); return () => { void awake.set(false); }; }, [awake, wantAwake]);
  function act(action: 'pause' | 'resume' | 'complete' | 'reset' | 'dismiss-expiry', id = s?.id) {
    if (!id || busy || mutation.current || error) return;
    mutation.current = true;
    let completed = false;
    void change(async api => { const result = await api.act(id, action); completed = action === 'complete' && result.session?.id === id && result.session.status === 'completed'; return result; })
      .then(saved => { if (saved && completed) { setDone(false); audio.completed(); void tasks.refresh(); } }).catch(() => {}).finally(() => { mutation.current = false; });
  }
  const breakLeft = breakEnd === null ? null : Math.max(0, Math.ceil((breakEnd - tick) / 1000));
  useEffect(() => { if (reset && (!unfinished || s?.id !== reset.id || left === 0 || expiresIn !== null && expiresIn <= 0 || !focused || !active)) setReset(null); }, [reset, unfinished, s?.id, left, expiresIn, focused, active]);
  useEffect(() => { if (breakLeft === 0 && active && focused) { setBreakEnd(null); setDone(true); setBreakNotice('Break finished. Ready for another session.'); } }, [breakLeft, active, focused]);
  function endBreak() { setBreakEnd(null); setDone(true); setBreakNotice('Break finished. Ready for another session.'); }
  const complete = s?.status === 'completed' && !done;
  const mode = breakLeft !== null ? 'break' : unfinished ? running ? 'running' : 'paused' : complete ? 'complete' : 'idle';
  function primary() {
    if (busy || mutation.current || error || !data) return;
    if (breakLeft !== null) { endBreak(); return; }
    if (complete) { const now = performance.now(); setTick(now); setBreakEnd(now + 300_000); return; }
    if (unfinished) { act(left === 0 ? 'complete' : running ? 'pause' : 'resume'); return; }
    mutation.current = true; setBreakNotice(''); setDone(false);
    void change(api => api.start(minutes)).catch(() => {}).finally(() => { mutation.current = false; });
  }
  return <FocusView mode={mode} left={breakLeft ?? (unfinished ? left : complete ? 0 : minutes * 60)}
    plannedMinutes={unfinished ? s?.plannedMinutes ?? DEFAULT_FOCUS_MINUTES : minutes}
    preset={custom === null ? preset : null} custom={custom}
    onPreset={value => { setPreset(value); setCustom(null); }} onCustomSelect={setCustom} busy={busy} actionsDisabled={!data || !!error} awake={keepAwake}
    hint={breakLeft !== null ? breakLeft === 0 ? 'Break finished. Ready for another session.' : 'Final break. Your session is complete.' : breakNotice || (s?.status === 'paused' ? 'Paused time does not count.' : '')}
    completion={completionCopy(data?.notice ?? null)} resetOpen={!!reset} onBack={() => router.back()} onPrimary={primary}
    onSecondary={() => { if (complete) setDone(true); else if (s && left > 0 && !busy) setReset({ id: s.id, openedAt: performance.now() }); }}
    onAwake={enabled => { setAwakeError(false); setKeepAwake(enabled); }} onResetClose={() => setReset(null)}
    onResetConfirm={() => { if (!reset || !data || busy || error || !resetStillAllowed(data, reset.id, reset.openedAt, performance.now())) return; const id = reset.id; setReset(null); act('reset', id); }}>
    {!data && <StatePanel loading={busy} title={error ? 'Focus couldn’t load' : 'Loading your session'} message={error ?? 'Getting your saved session…'} action={error ? 'Retry' : undefined} onAction={() => void refresh()} />}
    {data?.expiredNotices.map(n => <Surface key={n.id}><Copy>Your previous Focus session expired. You can start a new session whenever you’re ready.</Copy><Button label="Dismiss notice" variant="secondary" disabled={busy} onPress={() => act('dismiss-expiry', n.id)} /></Surface>)}
    {awakeError && <Feedback error message="Screen awake could not be enabled. Your Focus session is still saved." />}
  </FocusView>;
}
