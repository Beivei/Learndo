import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Button, Feedback, StatePanel, useUiColors } from '../../components/ui';
import { DashboardShortcut } from '../../components/dashboard-shortcut';
import { ProgressRing } from '../../components/progress-ring';
import { taskRingArcs } from '../../components/progress-ring-model';
import { MotionViewport, useMotionViewport } from '../student-profile/motion';
import type { ProfileWorkspace } from '../student-profile/api';
import type { ScheduleWorkspace } from '../student-features/api';
import type { ClassRecord } from '../schedule/model';
import { timeLabel } from '../schedule/model';
import type { TaskRecord } from '../tasks/model';
import type { Workspace } from './api';
import { clampHomeScroll, exactTaskDeadline, homeProgressColors, homeDeadlineLabel, homeSchedule, homeTaskLabel, homeTasks } from './home-model';

interface ReadState<T> { data: T | null; busy: boolean; error: string | null; refresh(): unknown }
export interface StudentHomeViewProps {
  name: string | null; workspace: ReadState<Workspace>; schedule: ReadState<ScheduleWorkspace>; profile: ReadState<ProfileWorkspace>;
  now: Date; zone: string; focusEntry: ReactNode; moodPanel: ReactNode;
  onProfile(): void; onTasks(): void; onSchedule(): void; onTask(task: TaskRecord): void; onClass(item: ClassRecord): void; onGroups(): void; onRefresh(): void;
}
function TaskProgress({ completed, pending, total }: { completed: number; pending: number; total: number }) {
  const colors = useUiColors(), ink = homeProgressColors(colors.primary, colors.onPrimary, colors.urgency.green.dot);
  const label = total ? `${completed} of ${total} tasks completed, ${pending} pending` : 'No tasks';
  return <View testID="home-task-progress" style={[styles.progress, { backgroundColor: colors.primary }]}>
    <View testID="home-progress-ring" accessible accessibilityRole={total ? 'progressbar' : 'image'} accessibilityLabel={label}
      accessibilityValue={total ? { min: 0, max: total, now: completed, text: label } : undefined} style={styles.ring}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.ring}>
        <ProgressRing size={80} stroke={5} arcs={taskRingArcs(completed, total, ink.completed, ink.pending)} track={total ? undefined : ink.pending} dotted={!total}>
        <View style={styles.ringCenter}>
          <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit minimumFontScale={0.6} numberOfLines={1} style={[styles.ringCount, { color: colors.onPrimary }]}>{total ? `${completed}/${total}` : '0'}</Text>
          <Text maxFontSizeMultiplier={1.3} style={[styles.ringCaption, { color: colors.onPrimary }]}>{total ? 'done' : 'tasks'}</Text>
        </View>
        </ProgressRing>
      </View>
    </View>
    <View style={styles.legend}>
      <Text style={[styles.progressTitle, { color: colors.onPrimary }]}>Your tasks</Text>
      {[[completed, 'Completed', ink.completed], [pending, 'Pending', ink.pending]].map(([n, label, dot]) => <View key={String(label)} style={styles.legendRow}>
        <View accessible={false} style={[styles.legendDot, { backgroundColor: String(dot) }]} /><Text style={[styles.legendText, { color: colors.onPrimary }]}><Text style={styles.bold}>{Number(n).toLocaleString('en-US')}</Text> {label}</Text>
      </View>)}
    </View>
  </View>;
}
function More({ open, count, noun, onPress, id }: { open: boolean; count: number; noun: 'task' | 'class'; onPress(): void; id: string }) {
  const colors = useUiColors();if (count <= 0) return null;
  const label = open ? 'Show less' : `Show ${count} more ${count === 1 ? noun : noun === 'class' ? 'classes' : 'tasks'}`;
  return <Pressable testID={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={onPress} style={styles.more}>
    <Text style={[styles.moreText, { color: colors.action }]}>{label}</Text><Ionicons accessible={false} name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.action} />
  </Pressable>;
}
export function StudentHomeView(p: StudentHomeViewProps) {
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const { fontScale } = useWindowDimensions();
  const colors = useUiColors(), [tasksOpen, setTasksOpen] = useState(false), [classesOpen, setClassesOpen] = useState(false);
  const scroll = useRef<ScrollView>(null), position = useRef(0), extent = useRef({ height: 0, viewport: 0 }), viewport = useMotionViewport();
  const tasks = useMemo(() => p.workspace.data ? homeTasks(p.workspace.data.tasks, p.now) : null, [p.workspace.data?.tasks, p.now.getTime()]);
  const schedule = useMemo(() => p.schedule.data ? homeSchedule(p.schedule.data.classes, p.now, p.zone) : null, [p.schedule.data?.classes, p.now.getTime(), p.zone]);
  const date = new Intl.DateTimeFormat('en-US', { timeZone: p.zone, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(p.now);
  const shownTasks = tasksOpen ? tasks?.selected ?? [] : tasks?.selected.slice(0, 3) ?? [], shownClasses = classesOpen ? schedule?.remaining ?? [] : schedule?.remaining.slice(0, 3) ?? [];
  const points = p.workspace.data?.pointsBalance, streak = p.profile.data?.streak.current;
  function clamp() {
    const next = clampHomeScroll(position.current, extent.current.height, extent.current.viewport);
    if (next !== position.current) { position.current = next; scroll.current?.scrollTo({ y: next, animated: false }); }
  }
  return <SafeAreaView testID="home-v9-screen" edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: colors.background }]}>
    {focused && <StatusBar style={colors.dark ? 'light' : 'dark'} />}
    <MotionViewport revision={viewport.revision}>
      <ScrollView testID="home-v9-scroll" ref={scroll} style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }} scrollEventThrottle={200}
        onScroll={e => { position.current = e.nativeEvent.contentOffset.y; viewport.onScroll(); }}
        onLayout={e => { extent.current.viewport = e.nativeEvent.layout.height; clamp(); }}
        onContentSizeChange={(_w, height) => { extent.current.height = height; clamp(); }}
        refreshControl={<RefreshControl refreshing={!!p.workspace.data && (p.workspace.busy || p.schedule.busy || p.profile.busy)} onRefresh={p.onRefresh} tintColor={colors.primary} />}>
        <View testID="home-v9-header" style={styles.header}>
          <View style={styles.top}>
            <View style={styles.brand}><View style={[styles.logo, { backgroundColor: colors.primary }]}><Ionicons accessible={false} name="book-outline" size={22} color={colors.onPrimary} /></View><Text style={[styles.wordmark, { color: colors.action }]}>LearnDO</Text></View>
            <View style={styles.headerStats}>
              <Text testID="home-points" accessibilityLabel={points === undefined ? 'Points loading or unavailable' : `${points} points`} style={[styles.stat, { color: colors.text }]}>{points === undefined ? '…' : points.toLocaleString('en-US')} <Text style={styles.pointsLabel}>Pts</Text></Text>
              <Pressable testID="home-streak" accessibilityRole="button" accessibilityLabel={streak === undefined ? 'Streak loading or unavailable; open Profile' : `${streak} ${streak === 1 ? 'day' : 'days'} streak; open Profile for streak and restore options`} onPress={p.onProfile} style={styles.streak}>
                <Ionicons accessible={false} name="flame-outline" size={18} color={colors.urgency.yellow.text} /><Text style={[styles.stat, { color: colors.text }]}>{streak === undefined ? '…' : streak.toLocaleString('en-US')}</Text>
              </Pressable>
              <Pressable testID="home-profile" accessibilityRole="button" accessibilityLabel="Open your profile" onPress={p.onProfile} style={[styles.profile, { backgroundColor: colors.subtle }]}><Ionicons accessible={false} name="person-circle-outline" size={27} color={colors.action} /></Pressable>
            </View>
          </View>
          <Text accessibilityRole="header" style={[styles.greeting, { color: colors.text }]}>{p.name ? `Welcome back, ${p.name}!` : 'Welcome back!'}</Text>
          {p.profile.error && <View testID="home-streak-error"><Feedback error message="Streak couldn’t load. Your Profile still has the restore controls." /><Button label="Retry streak" variant="quiet" disabled={p.profile.busy} onPress={() => void p.profile.refresh()} /></View>}
          {tasks ? <TaskProgress completed={tasks.completed} pending={tasks.pending} total={tasks.total} /> : <StatePanel loading={p.workspace.busy} title={p.workspace.error ? 'Home couldn’t load' : 'Loading your tasks'} message={p.workspace.error ?? 'Connecting to your account…'} action={p.workspace.error ? 'Retry' : undefined} onAction={() => void p.workspace.refresh()} />}
        </View>
        {tasks && <View testID="home-upcoming" style={styles.section}>
          <View style={styles.sectionHeading}><Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Upcoming tasks</Text>
            <Pressable testID="home-all-tasks" accessibilityRole="button" accessibilityLabel={tasks.overdue ? `View all tasks, ${tasks.overdue} overdue ${tasks.overdue === 1 ? 'task' : 'tasks'}` : 'View all tasks'} onPress={p.onTasks} style={styles.viewAll}>
              {!!tasks.overdue && <Ionicons accessible={false} name="alert-circle-outline" size={18} color={colors.error} />}<Text style={[styles.link, { color: colors.action }]}>View all</Text><Ionicons accessible={false} name="chevron-forward" size={16} color={colors.action} />
            </Pressable>
          </View>
          {shownTasks.length ? <View style={styles.taskList}>{shownTasks.map(task => {
            const urgency = homeTaskLabel(task, p.now), tone = colors.urgency[urgency.tone];
            return <Pressable key={task.id} testID={'home-task-' + task.id} accessibilityRole="button" accessibilityLabel={`${task.priority === 'high' ? 'High priority. ' : ''}${task.title}. ${exactTaskDeadline(task)}. ${urgency.label}. Open ${task.sharedSource ? 'linked group' : 'Tasks'}.`} onPress={() => p.onTask(task)} style={[styles.task, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.taskText}><Text style={[styles.taskTitle, { color: colors.text }]}>{task.priority === 'high' && <Ionicons accessible={false} name="star" size={17} color={colors.star} />} {task.title}</Text><Text style={[styles.secondary, { color: colors.muted }]}>{homeDeadlineLabel(task, p.now)}</Text></View>
              <Text style={[styles.urgency, { color: tone.text, backgroundColor: tone.background }]}>{urgency.label}</Text>
            </Pressable>;
          })}</View> : <View style={[styles.empty, { backgroundColor: colors.subtle }]}><Text style={[styles.secondary, { color: colors.muted }]}>No upcoming tasks</Text>{tasks.overdue > 0 && <Text style={[styles.secondary, { color: colors.error }]}>{tasks.overdue} overdue {tasks.overdue === 1 ? 'task' : 'tasks'}</Text>}</View>}
          <View style={styles.taskMore}><More id="home-more-tasks" open={tasksOpen} count={tasks.selected.length - 3} noun="task" onPress={() => setTasksOpen(v => !v)} /></View>
        </View>}
        <View testID="home-schedule" style={styles.section}>
          <View testID="home-schedule-heading" style={[styles.sectionHeading, styles.scheduleHeading]}><View style={styles.scheduleHeadingText}><Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Today’s Schedule</Text><Text testID="home-full-date" style={[styles.scheduleDate, { color: colors.muted }]}>{date}</Text></View>
            <Pressable testID="home-all-schedule" accessibilityRole="button" accessibilityLabel="View all Schedule" onPress={p.onSchedule} style={[styles.viewAll, styles.scheduleViewAll]}><Text style={[styles.scheduleLink, { color: colors.action }]}>View all</Text><Ionicons accessible={false} name="chevron-forward" size={16} color={colors.action} /></Pressable>
          </View>
          {!schedule ? <StatePanel loading={p.schedule.busy} title={p.schedule.error ? 'Schedule couldn’t load' : 'Loading classes'} message={p.schedule.error ?? 'Connecting to your account…'} action={p.schedule.error ? 'Retry Schedule' : undefined} onAction={() => void p.schedule.refresh()} /> : shownClasses.length ? <View testID="home-timeline" style={styles.timeline}>{shownClasses.map((item, i) => <Pressable key={item.id} testID={'home-class-' + item.id} accessibilityRole="button" accessibilityLabel={`${item.courseCode}, ${item.courseName}, ${timeLabel(item.startTime)} to ${timeLabel(item.endTime)}. ${item.room ?? 'Location not provided'}. Open Schedule.`} onPress={() => p.onClass(item)} style={[styles.classRow, i === shownClasses.length - 1 && styles.lastClassRow]}>
            <View testID={'home-class-times-' + item.id} style={[styles.times, { width: 78 * Math.max(1, fontScale) }]}><Text testID={'home-class-start-' + item.id} style={[styles.timeStart, { color: colors.text }]}>{timeLabel(item.startTime)}</Text><Text testID={'home-class-end-' + item.id} style={[styles.timeEnd, { color: colors.muted }]}>{timeLabel(item.endTime)}</Text></View>
            <View accessible={false} style={styles.rail}>{i < shownClasses.length - 1 && <View testID={'home-class-line-' + item.id} style={[styles.railLine, { backgroundColor: colors.border }]} />}<View testID={'home-class-dot-' + item.id} style={[styles.railDot, { backgroundColor: colors.primary }]} /></View>
            <View testID={'home-class-text-' + item.id} style={[styles.classText, i === shownClasses.length - 1 && styles.lastClassText]}><Text style={[styles.classTitle, { color: colors.text }]}>{item.courseCode} · {item.courseName}</Text><Text style={[styles.classRoom, { color: colors.muted }]}>{item.room ?? 'Location not provided'}</Text></View>
          </Pressable>)}</View> : <View style={[styles.empty, { backgroundColor: colors.subtle }]}><Text style={[styles.secondary, { color: colors.muted }]}>{schedule.todayCount ? 'No remaining classes today' : 'No classes today'}</Text></View>}
          {(schedule?.remaining.length ?? 0) > 3 && <View style={styles.classMore}><More id="home-more-classes" open={classesOpen} count={(schedule?.remaining.length ?? 0) - 3} noun="class" onPress={() => setClassesOpen(v => !v)} /></View>}
        </View>
        {p.workspace.data && <>
          <View testID="home-shortcuts" style={styles.shortcuts}>{p.focusEntry}<DashboardShortcut label="My Groups" icon="users" id="home-groups-shortcut" style={styles.groupButton} onPress={p.onGroups} /></View>
          <View testID="home-current-mood" style={styles.mood}>{p.moodPanel}</View>
        </>}
      </ScrollView>
    </MotionViewport>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  fill: { flex: 1 }, flex: { flex: 1, minWidth: 0 }, content: { flexGrow: 1, padding: 20, paddingTop: 8, paddingBottom: 24, width: '100%', maxWidth: 760, alignSelf: 'center' },
  header: { gap: 18 }, top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, flexGrow: 1 }, logo: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, wordmark: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  headerStats: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 10, flexShrink: 1 }, stat: { fontSize: 14, lineHeight: 20, fontWeight: '700', flexShrink: 1 }, pointsLabel: { fontSize: 11, fontWeight: '500' },
  streak: { minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }, profile: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  greeting: { fontSize: 28, lineHeight: 36, fontWeight: '800', letterSpacing: -0.5 },
  progress: { minHeight: 100, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 14 }, ring: { width: 80, height: 80 },
  ringStroke: { position: 'absolute', width: 3.4, height: 5.5, borderRadius: 2 }, emptyRing: { position: 'absolute', top: 1, bottom: 1, left: 1, right: 1, borderWidth: 3, borderRadius: 40, borderStyle: 'dotted' },
  ringCenter: { position: 'absolute', top: 0, bottom: 0, left: 7, right: 7, justifyContent: 'center', alignItems: 'center' }, ringCount: { fontSize: 20, lineHeight: 25, fontWeight: '600' }, ringCaption: { fontSize: 12, lineHeight: 16, fontWeight: '400', textAlign: 'center' },
  legend: { flex: 1, minWidth: 0, gap: 6 }, progressTitle: { fontSize: 12, lineHeight: 16, fontWeight: '500', textAlign: 'right' }, legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }, legendDot: { width: 9, height: 9, borderRadius: 5 }, legendText: { fontSize: 16, lineHeight: 22, fontWeight: '400', flexShrink: 1 }, bold: { fontSize: 17, fontWeight: '600' },
  section: { marginTop: 28 }, sectionHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 8, marginBottom: 12 }, sectionTitle: { fontSize: 22, lineHeight: 28, fontWeight: '800', flexShrink: 1 },
  viewAll: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 3 }, link: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  taskList: { gap: 12 }, task: { paddingVertical: 14, paddingHorizontal: 16, borderWidth: 1, borderRadius: 14, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }, taskText: { flex: 1, minWidth: 130, gap: 6 }, taskTitle: { fontSize: 17, lineHeight: 24, fontWeight: '700', flexShrink: 1 }, secondary: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  urgency: { fontSize: 13, lineHeight: 19, fontWeight: '700', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8 }, empty: { padding: 20, borderRadius: 14, alignItems: 'center', gap: 6 },
  more: { minHeight: 48, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4 }, moreText: { fontSize: 15, lineHeight: 22, fontWeight: '600' }, taskMore: { marginTop: 4 }, classMore: { marginTop: 10 },
  scheduleViewAll: { marginTop: -6 }, scheduleLink: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  scheduleHeading: { alignItems: 'flex-start', marginBottom: 16 }, scheduleHeadingText: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 0, gap: 2 }, scheduleDate: { fontSize: 15, lineHeight: 22, fontWeight: '500' },
  timeline: { gap: 0 }, classRow: { minHeight: 76, flexDirection: 'row', alignItems: 'stretch' }, lastClassRow: { minHeight: 48 }, times: { flexShrink: 0, paddingTop: 1, alignItems: 'stretch' }, timeStart: { fontSize: 15, lineHeight: 22, fontWeight: '700', textAlign: 'right', fontVariant: ['tabular-nums'] }, timeEnd: { fontSize: 13, lineHeight: 20, fontWeight: '400', textAlign: 'right', fontVariant: ['tabular-nums'] }, rail: { width: 24, flexShrink: 0, alignItems: 'center' }, railDot: { width: 12, height: 12, borderRadius: 6, marginTop: 5 }, railLine: { position: 'absolute', width: 2, top: 17, bottom: -5 }, classText: { flex: 1, minWidth: 0, paddingBottom: 20, gap: 2 }, lastClassText: { paddingBottom: 0 }, classTitle: { fontSize: 17, lineHeight: 22, fontWeight: '700', flexShrink: 1 }, classRoom: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  shortcuts: { marginTop: 24, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: 12 }, groupButton: { flexGrow: 1, flexBasis: 150 }, mood: { marginTop: 24 },
});
