import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useDevicePreferences } from '../student-settings/device-preferences';
import { Asset } from 'expo-asset';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { createStressFeedback } from './stress-feedback';
const sounds = { stress_slime: require('../../../assets/stress-break-approved/slime_bloop_v4B.wav'), stress_pancake: require('../../../assets/stress-break-approved/pancake_cushion_pat_v4C.wav'), stress_marshmallow: require('../../../assets/stress-break-approved/marshmallow_rubbery_squish_v4_1C.wav'), popit_inward: require('../../../assets/stress-break-approved/popit_inward_silicone_pop_v4A.wav'), popit_outward: require('../../../assets/stress-break-approved/popit_outward_silicone_pop_v4A.wav') };
export function useStressFeedback(enabled: boolean) {
  const [error, setError] = useState<string | null>(null), mounted = useRef(true), allowed = useRef(enabled); allowed.current = enabled;
  const controller = useMemo(() => createStressFeedback({
    later: (fn, ms) => setTimeout(fn, ms), cancel: h => clearTimeout(h as ReturnType<typeof setTimeout>),
    async create(code) {
      await setAudioModeAsync({ playsInSilentMode: false, allowsRecording: false, shouldPlayInBackground: false, shouldRouteThroughEarpiece: false, interruptionMode: 'mixWithOthers' });
      const asset = Asset.fromModule(sounds[code]); await asset.downloadAsync();
      if (!asset.localUri) throw Error('Local audio unavailable.');
      const player = createAudioPlayer({ uri: asset.localUri }); player.volume = .7; player.muted = false; let removed = false;
      const stop = () => { if (!removed) { removed = true; player.pause(); player.remove(); } };
      return { play() { if (allowed.current && AppState.currentState === 'active') player.play(); else stop(); }, stop,
        fadeOut(ms: number) { if (removed) return; player.volume = 0; setTimeout(stop, ms); } };
    },
  }, () => { if (mounted.current) setError('Sound couldn’t play. Check Sound mode and media volume. Your break is unchanged.'); }), []);
  useEffect(() => { mounted.current = true; const sub = AppState.addEventListener('change', s => { if (s !== 'active') controller.stop(); }); return () => { mounted.current = false; controller.stop(); sub.remove(); }; }, [controller]);
  useEffect(() => { if (!enabled) controller.stop(); }, [enabled, controller]);
  return { tap(code: string, direction:'inward'|'outward'='inward') { controller.tap(code, enabled && AppState.currentState === 'active',direction); }, stop: controller.stop, error };
}
export function useStressPreferences(accountId: string) {
  const prefs = useDevicePreferences();
  const sameOwner = String(prefs.owner) === accountId;
  return { sound:sameOwner && prefs.sound, haptics:sameOwner && prefs.haptics, ready:sameOwner && prefs.ready && !prefs.busy,
    set(kind:'sound'|'haptics', enabled:boolean) { if (sameOwner) void prefs.set(kind,enabled); } };
}
