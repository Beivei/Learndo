import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren, RefObject } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, useWindowDimensions } from 'react-native';
import type { View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { useDevicePreferences } from '../student-settings/device-preferences';

const Viewport = createContext(0);
export function useMotionViewport() {
  const [revision, setRevision] = useState(0);
  const onScroll = useCallback(() => setRevision(v => v + 1), []);
  return { revision, onScroll };
}
// Shared screen providers use this directly so scrolling never changes the provider component identity.
export function MotionViewport({ revision, children }: PropsWithChildren<{ revision: number }>) {
  return <Viewport.Provider value={revision}>{children}</Viewport.Provider>;
}
export function useAccessibleMotion() {
  const prefs = useDevicePreferences();
  const [deviceReduced, setReduced] = useState<boolean|null>(null), [foreground, setForeground] = useState(AppState.currentState === 'active'), [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useEffect(() => {
    let alive = true, observed = false;
    void AccessibilityInfo.isReduceMotionEnabled().then(v => { if (alive && !observed) setReduced(v); }).catch(() => {});
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { observed = true; if (alive) setReduced(value); });
    const app = AppState.addEventListener('change', s => setForeground(s === 'active'));
    return () => { alive = false; motion.remove(); app.remove(); };
  }, []);
  return { deviceReduced, reduced: deviceReduced !== false || (prefs.owner !== 0 && (!prefs.ready || prefs.reduceAnimations)), active: focused && foreground };
}
export function useSceneMotion(ref: RefObject<View | null>, visible = true, duration = 8000) {
  const { active, reduced } = useAccessibleMotion(), revision = useContext(Viewport), { height } = useWindowDimensions();
  const [inViewport, setInViewport] = useState(false), value = useRef(new Animated.Value(0)).current;
  const measure = useCallback(() => {
    if (!active || !visible) { setInViewport(false); return; }
    ref.current?.measureInWindow((_x, y, width, h) => setInViewport(width > 0 && h > 0 && y < height && y + h > 0));
  }, [active, visible, height, ref]);
  useEffect(measure, [measure, revision]);
  useEffect(() => {
    if (!active || reduced || !visible || !inViewport) { value.stopAnimation(); value.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(value, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true, isInteraction: false }));
    loop.start(); return () => { loop.stop(); value.stopAnimation(); value.setValue(0); };
  }, [active, reduced, visible, inViewport, duration, value]);
  return { value, reduced, onLayout: measure };
}
