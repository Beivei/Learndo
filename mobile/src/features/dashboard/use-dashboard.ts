import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { demoTaskRepository } from '../tasks/demo-storage';
import { demoScheduleRepository } from '../schedule/demo-storage';
import { millisecondsUntilNextDay } from './model';
import { millisecondsUntilNextMinute } from './insights';
import { createDashboardReader, loadingDashboard } from './reader';

const sources = { tasks: demoTaskRepository, schedule: demoScheduleRepository };

export function useDashboard() {
  const [state, setState] = useState(() => loadingDashboard(new Date()));
  const reader = useMemo(() => createDashboardReader(sources, setState), []);

  useFocusEffect(useCallback(() => {
    let focused = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let minuteTimer: ReturnType<typeof setTimeout> | undefined;
    function stopMinute() { if (minuteTimer !== undefined) clearTimeout(minuteTimer); minuteTimer = undefined; }
    function stopTimer() { if (timer !== undefined) { clearTimeout(timer); timer = undefined; } }
    function armMidnight() {
      stopTimer();
      // One local-day-boundary timer, not repeated storage polling.
      timer = setTimeout(() => {
        if (focused && AppState.currentState === 'active') { void reader.refresh(); armMidnight(); }
      }, millisecondsUntilNextDay(new Date()));
    }
    void reader.refresh();
    armMidnight();
    // Refresh time labels locally; do not poll or write the repositories.
    function armMinute() {
      stopMinute();
      minuteTimer = setTimeout(() => {
        if (focused && AppState.currentState === 'active') {
          setState(state => ({ ...state, now: new Date() })); armMinute();
        }
      }, millisecondsUntilNextMinute(new Date()));
    }
    armMinute();
    const listener = AppState.addEventListener('change', status => {
      if (!focused) return;
      if (status === 'active') { void reader.refresh(); armMidnight(); armMinute(); }
      else { stopTimer(); stopMinute(); reader.cancel(); }
    });
    return () => { focused = false; stopTimer(); stopMinute(); listener.remove(); reader.cancel(); };
  }, [reader]));

  return { ...state, refresh: reader.refresh };
}
