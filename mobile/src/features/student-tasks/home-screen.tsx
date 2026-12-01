import { useCallback } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '../auth/provider';
import { useStudentWorkspace } from './provider';
import { useStudentFeatures } from '../student-features/provider';
import { useMinute } from './use-minute';
import { StudentFocusEntry } from '../student-focus/home-entry';
import { StudentMoodPanel } from '../student-mood/mood-panel';
import type { TaskRecord } from '../tasks/model';
import { calendarDay } from './home-model';
import { useHomeProfile } from './use-home-profile';
import { StudentHomeView } from './home-view';

export function StudentHomeScreen() {
  const { state } = useAuth(), workspace = useStudentWorkspace(), { schedule } = useStudentFeatures(), router = useRouter(), now = useMinute();
  const zone = schedule.data?.timeZone ?? state.user?.timeZoneId ?? 'Asia/Manila';
  const profile = useHomeProfile(calendarDay(now, state.user?.timeZoneId ?? 'Asia/Manila'));
  useFocusEffect(useCallback(() => { void workspace.refresh(); void schedule.refresh(); }, [workspace.refresh, schedule.refresh]));
  const openTasks = () => router.navigate('/(student)/tasks'), openSchedule = () => router.navigate('/(student)/schedule');
  function openTask(task: TaskRecord) {
    if (task.sharedSource?.kind === 'custom') {
      router.push({ pathname: '/student-groups', params: { custom: String(task.sharedSource.groupId) } });
    } else openTasks();
  }
  const refresh = () => { void Promise.allSettled([workspace.refresh(), schedule.refresh(), profile.refresh()]); };
  return <StudentHomeView name={state.user?.fullName ?? null} workspace={workspace} schedule={schedule} profile={profile} now={now} zone={zone}
    onProfile={() => router.push('/student-profile')} onTasks={openTasks} onSchedule={openSchedule} onTask={openTask} onClass={openSchedule}
    onGroups={() => router.push('/student-groups')} onRefresh={refresh}
    focusEntry={<StudentFocusEntry />} moodPanel={<StudentMoodPanel now={now} />} />;
}
