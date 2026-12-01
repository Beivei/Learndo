import { useCallback, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { demoTaskRepository } from '../tasks/demo-storage';
import { demoScheduleRepository } from '../schedule/demo-storage';
import { millisecondsUntilNextDay } from '../dashboard/model';
import { createProfileReader, loadingActivity } from './reader';

export function useProfileActivity() {
  const [activity, setActivity] = useState(loadingActivity);
  const reader = useMemo(() => createProfileReader({ tasks: demoTaskRepository, schedule: demoScheduleRepository }, setActivity), []);
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { if (timer !== undefined) clearTimeout(timer); };
    const refresh = () => { stop(); void reader.refresh(); timer = setTimeout(refresh, millisecondsUntilNextDay(new Date())); };
    refresh();
    const listener = AppState.addEventListener('change', value => { if (value === 'active') refresh(); else { stop(); reader.cancel(); } });
    return () => { stop(); reader.cancel(); listener.remove(); };
  }, [reader]));
  return { ...activity, refresh: reader.refresh };
}
