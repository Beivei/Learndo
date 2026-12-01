import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio';
import { Asset } from 'expo-asset';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { DEFAULT_SOUND } from './catalog';
import type { SoundCode } from './catalog';
import { soundAssets } from './audio-assets';
import { createSoundController, soundRequestAllowed } from './audio-controller';
import type { SoundEvent } from './audio-controller';
import type { AudioStatus } from 'expo-audio';


interface AudioContextValue { playing: SoundCode | null; preview(code: SoundCode): void; completed(): void; stop(): void; error: string | null }
const AudioContext = createContext<AudioContextValue | null>(null);
export function CompletionAudioEngine({ children, settings }: PropsWithChildren<{ settings: { soundEffectsEnabled: boolean; equippedSound: SoundCode | null } | null }>) {
  const state = settings;
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<SoundCode | null>(null);
  const mounted = useRef(true);
  const lastDiagnostic = useRef('');
  const report = useCallback((event: SoundEvent) => {
    if (mounted.current) {
      if (event.phase === 'configuring') setPlaying(event.code);
      else if (['finished', 'error', 'stopped'].includes(event.phase)) setPlaying(null);
    }
    if (!__DEV__) return;
    // Only relevant state transitions; no wallet or student data, no per-tick logging.
    const safeEvent = { ...event, status: event.status && {
      isLoaded: event.status.isLoaded, playing: event.status.playing, error: event.status.error,
      duration: event.status.duration, playbackState: event.status.playbackState, mute: event.status.mute,
      currentTime: event.status.currentTime === undefined ? undefined : Math.round(event.status.currentTime * 4) / 4,
      didJustFinish: event.status.didJustFinish, volume: event.status.volume, muted: event.status.muted, paused: event.status.paused,
    } };
    const signature = JSON.stringify(safeEvent);
    if (signature === lastDiagnostic.current) return;
    lastDiagnostic.current = signature;
    console.info('[LearnDO audio]', safeEvent);
  }, []);
  const controller = useMemo(() => createSoundController({
    configure: async code => {
      await setAudioModeAsync({ playsInSilentMode: false, allowsRecording: false, shouldPlayInBackground: false, shouldRouteThroughEarpiece: false, interruptionMode: 'mixWithOthers' });
      await setIsAudioActiveAsync(true);
      report({ code, phase: 'audio-configured', detail: 'active=true; mixWithOthers; silent-mode playback=false; background=false; earpiece=false' });
    },
    create: async code => {
      const asset = Asset.fromModule(soundAssets[code]);
      await asset.downloadAsync();
      if (!asset.localUri) throw new Error('The sound asset could not be loaded on this device. Please try again.');
      report({ code, phase: 'asset-loaded', detail: `Cached ${asset.type} asset; ${asset.localUri.startsWith('file:') ? 'local file' : 'local URI'}.` });
      const player = createAudioPlayer({ uri: asset.localUri }, { updateInterval: 100 });
      player.muted = false;
      player.volume = 0.65;
      function snapshot(status: AudioStatus) {
        try { return { ...status, volume: player.volume, muted: player.muted, paused: player.paused }; }
        catch { return status; } // Diagnostics must never prevent normal native status handling.
      }
      return {
        status: () => snapshot(player.currentStatus),
        subscribe: listener => player.addListener('playbackStatusUpdate', status => listener(snapshot(status))),
        play: () => player.play(),
        pause: () => player.pause(),
        remove: () => player.remove(),
      };
    },
  }, cause => {
    if (__DEV__) console.warn('[LearnDO audio] Playback failed:', cause.message);
    if (mounted.current) setError('The sound could not be played. Check phone Sound mode and media volume, then try again. Your saved work is unchanged.');
  }, { report }), [report]);
  const play = useCallback((code: SoundCode) => {
    if (!soundRequestAllowed(state?.soundEffectsEnabled, AppState.currentState)) {
      report({ code, phase: 'skipped', detail: !state?.soundEffectsEnabled ? 'App sound effects are off or still loading.' : 'App is not in the foreground.' });
      return;
    }
    setError(null); void controller.play(code);
  }, [state?.soundEffectsEnabled, controller, report]);
  const completed = useCallback(() => play(state?.equippedSound ?? DEFAULT_SOUND), [play, state?.equippedSound]);
  useEffect(() => {
    mounted.current = true;
    const listener = AppState.addEventListener('change', s => { if (s !== 'active') controller.stop(`AppState:${s}`); });
    return () => { mounted.current = false; listener.remove(); controller.stop('provider unmount'); };
  }, [controller]);
  useEffect(() => { if (!state?.soundEffectsEnabled) controller.stop('sound effects off or loading'); }, [state?.soundEffectsEnabled, controller]);
  return <AudioContext.Provider value={{ playing, preview: play, completed, stop: controller.stop, error }}>{children}</AudioContext.Provider>;
}
export function useCompletionAudio() { const value = useContext(AudioContext); if (!value) throw new Error('CompletionAudioProvider missing.'); return value; }
