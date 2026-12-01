import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { breakRemaining, expiryTime, isActive } from './model';
import { useFocusDemo } from './focus-provider';

export function useFocusClock() {
  const { state, appActive, refresh } = useFocusDemo();
  const [now, setNow] = useState(() => new Date());
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true); setNow(new Date()); void refresh();
    return () => setFocused(false);
  }, [refresh]));
  useEffect(() => {
    if (!focused || !appActive) return;
    setNow(new Date());
    // Display only: ticks never bank running time, write storage or extend expiry.
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [focused, appActive]);
  useEffect(() => {
    if (!focused || !appActive || !state) return;
    if ((state.session && isActive(state.session) && now.getTime() >= expiryTime(state.session))
      || (state.break?.status === 'running' && breakRemaining(state, now) === 0)) void refresh();
  }, [focused, appActive, now, refresh, state]);
  return { now, focused, appActive };
}
