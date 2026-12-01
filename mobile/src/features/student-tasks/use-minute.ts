import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState } from 'react-native';
export function useMinute() {
  const [now, setNow] = useState(new Date());
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; };
    function tick() { stop(); setNow(new Date()); if (AppState.currentState === 'active') timer = setTimeout(tick, 60_000 - Date.now() % 60_000); }
    tick(); const listener = AppState.addEventListener('change', status => status === 'active' ? tick() : stop());
    return () => { stop(); listener.remove(); };
  }, []));
  return now;
}
