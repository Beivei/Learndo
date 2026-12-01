import { useEffect } from 'react';
import { AppState, Switch, Vibration, View } from 'react-native';
import { Copy } from '../../components/ui';
import { useAuth } from '../auth/provider';
import { useStudentFeatures } from '../student-features/provider';
import { useAccessibleMotion } from '../student-profile/motion';
import { StressObject } from '../student-profile/stress-art';
import { useStressFeedback, useStressPreferences } from './stress-feedback-native';
// Presentation-only preview: no Mood API, round timer, equip, purchase or completion action.
export function StressPreview({ code }: { code: string }) {
  const { state } = useAuth(), { shop } = useStudentFeatures(), prefs = useStressPreferences(String(state.user?.id ?? 'unavailable')), motion = useAccessibleMotion();
  const audio = useStressFeedback(motion.active && prefs.sound && !!shop.data?.soundEffectsEnabled);
  useEffect(()=>{audio.stop();return()=>audio.stop();},[code,audio.stop]);
  return <><StressObject code={code} interactive enabled={motion.active} size={188} onTap={(direction,automatic) => { if (!motion.active || AppState.currentState !== 'active') return; if (prefs.haptics && !automatic) Vibration.vibrate(12); audio.tap(code,direction); }} />
    {(['sound', 'haptics'] as const).map(kind => <View key={kind} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 }}><Copy variant="label" style={{ flex: 1 }}>{kind === 'sound' ? 'Sound effects' : 'Gentle vibration'}</Copy><Switch accessibilityLabel={kind === 'sound' ? 'Sound effects' : 'Gentle vibration'} value={prefs[kind]} disabled={!prefs.ready} onValueChange={v => prefs.set(kind, v)} /></View>)}
    {prefs.sound && !shop.data?.soundEffectsEnabled && <Copy variant="caption" tone="muted">App sound effects are off in Shop. Your preference is kept.</Copy>}
    {audio.error && <Copy tone="error">{audio.error}</Copy>}
  </>;
}
