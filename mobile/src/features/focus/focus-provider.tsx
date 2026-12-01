import { usePresentation } from '../../theme/presentation';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { classicBlue } from '../../theme/classic-blue';
import { demoFocusRepository as repository } from './demo-storage';
import type { FocusState } from './model';

interface FocusContextValue {
  state: FocusState | null;
  busy: boolean;
  error: string | null;
  appActive: boolean;
  refresh(): Promise<void>;
  act(operation: () => Promise<FocusState>): Promise<void>;
}
const FocusContext = createContext<FocusContextValue | null>(null);

export function FocusProvider({ children }: PropsWithChildren) {
  const { styles, ink, theme } = usePresentation(baseStyles);
  const [state, setState] = useState<FocusState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const active = useRef(true);
  const working = useRef(false);
  const sequence = useRef(0);

  const refresh = useCallback(async () => {
    const ticket = ++sequence.current;
    try {
      const next = await repository.get();
      if (active.current && ticket === sequence.current) { setState(next); setError(null); }
    } catch (e) {
      if (active.current && ticket === sequence.current) {
        setState(null); setError(e instanceof Error ? e.message : 'Focus could not be loaded. Please try again.');
      }
    }
  }, []);

  const act = useCallback(async (operation: () => Promise<FocusState>) => {
    if (working.current) return;
    working.current = true;
    ++sequence.current;
    setBusy(true); setError(null);
    try {
      const next = await operation();
      ++sequence.current;
      if (active.current) setState(next);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'The Focus change could not be saved. Please try again.';
      // A refused action may have legitimately expired the old session. Re-read without hiding the refusal.
      await refresh();
      if (active.current) setError(message);
    } finally {
      working.current = false;
      if (active.current) setBusy(false);
    }
  }, [refresh]);

  useEffect(() => {
    active.current = true;
    void refresh();
    const subscription = AppState.addEventListener('change', status => {
      setAppActive(status === 'active');
      if (status === 'active') void refresh();
      else ++sequence.current;
    });
    return () => { active.current = false; ++sequence.current; subscription.remove(); };
  }, [refresh]);

  const expired = state?.session?.status === 'expired' && state.session.expiredNoticeSeenAt === null ? state.session : null;
  return <FocusContext.Provider value={{ state, busy, error, appActive, refresh, act }}>
    {children}
    <Modal visible={!!expired && appActive} transparent animationType="fade" onRequestClose={() => { if (expired) void act(() => repository.dismissExpired(expired.id)); }}>
      <SafeAreaView style={styles.shade}>
        <View style={styles.notice}>
          <Text accessibilityRole="header" style={styles.title}>Focus Session Expired</Text>
          <Text style={styles.body}>Your previous Focus session expired. You can start a new session whenever you're ready.</Text>
          <Text style={styles.detail}>Unfinished sessions expire 2 hours after the last Start, Pause or Resume.</Text>
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Pressable accessibilityRole="button" accessibilityLabel="Dismiss expired Focus notice" disabled={busy} onPress={() => { if (expired) void act(() => repository.dismissExpired(expired.id)); }} style={styles.button}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Got it</Text>}
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  </FocusContext.Provider>;
}

export function useFocusDemo() {
  const value = useContext(FocusContext);
  if (!value) throw new Error('FocusProvider is missing.');
  return value;
}
const baseStyles = StyleSheet.create({
  shade: { flex: 1, backgroundColor: '#00152B99', justifyContent: 'center', padding: 24 },
  notice: { padding: 24, backgroundColor: '#FFFFFF', borderRadius: 20, gap: 16 },
  title: { fontSize: 22, fontWeight: '800', color: classicBlue.colors.heading },
  body: { color: classicBlue.colors.text, fontSize: 16, lineHeight: 24 },
  detail: { color: classicBlue.colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: '#AF1831', lineHeight: 21 },
  button: { minHeight: 48, borderRadius: 14, backgroundColor: classicBlue.colors.primary, alignItems: 'center', justifyContent: 'center', padding: 12 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
