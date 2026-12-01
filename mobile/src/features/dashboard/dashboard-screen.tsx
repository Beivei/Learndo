import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AcademicScreen } from '../../components/academic-screen';
import { Button, Copy, DeviceNote, HighPriority, IconButton, StatePanel, StatusLabel, Surface, useUiColors } from '../../components/ui';
import { DEMO_TIME_ZONE } from '../../lib/calendar-time';
import { space, uiMetrics } from '../../theme/ui-tokens';
import { dayForDate, timeLabel } from '../schedule/model';
import { dueLabel, subjectLabel } from '../tasks/model';
import type { TaskRecord } from '../tasks/model';
import { taskStatusLabel } from '../tasks/presentation';
import { nextClassMeeting, nextTaskSuggestion, partitionHomeTasks, todayClassRows } from './insights';
import { useDashboard } from './use-dashboard';

function DeadlineRow({ task, now, first, onOpen }: { task: TaskRecord; now: Date; first: boolean; onOpen(): void }) {
  const colors = useUiColors();
  return <Pressable accessibilityRole="button"
    accessibilityLabel={`Open task: ${task.title}, ${dueLabel(task, now)}${task.priority === 'high' ? ', High priority' : ''}`}
    onPress={onOpen} style={({ pressed }) => [styles.deadlineRow, { opacity: pressed ? 0.7 : 1, borderColor: colors.border, borderTopWidth: first ? 0 : 1 }]}>
    <View style={styles.labels}><Copy style={styles.taskTitle}>{task.title}</Copy>{task.priority === 'high' && <HighPriority />}</View>
    <Copy variant="caption" tone="muted">{subjectLabel(task)}</Copy>
    <View style={styles.labels}><StatusLabel {...taskStatusLabel(task, now)} /><Copy variant="caption">{dueLabel(task, now)}</Copy></View>
  </Pressable>;
}

export function DashboardScreen() {
  const colors = useUiColors(), router = useRouter();
  const { tasks, classes, now, refresh } = useDashboard();
  const sections = tasks.status === 'ready' ? partitionHomeTasks(tasks.data, now) : { overdue: [], upcoming: [] };
  const suggestion = tasks.status === 'ready' ? nextTaskSuggestion(tasks.data, now) : null;
  const nextClass = classes.status === 'ready' ? nextClassMeeting(classes.data, now) : null;
  const todayRows = classes.status === 'ready' ? todayClassRows(classes.data, now) : [];
  const openTasks = () => router.navigate({ pathname: '/tasks', params: { create: '', taskId: '', review: '' } });
  const openTask = (taskId: string) => router.navigate({ pathname: '/tasks', params: { taskId, create: '', review: '' } });
  const addTask = () => router.navigate({ pathname: '/tasks', params: { create: 'yes', taskId: '', review: '' } });
  const reviewOverdue = () => router.navigate({ pathname: '/tasks', params: { review: 'overdue', taskId: '', create: '' } });
  const openSchedule = () => router.navigate('/schedule');
  const today = new Intl.DateTimeFormat('en-US', { timeZone: DEMO_TIME_ZONE, weekday: 'long', month: 'long', day: 'numeric' }).format(now);

  return <AcademicScreen title="Your day, in focus." subtitle={today}
    action={<IconButton icon="person-circle-outline" label="Open My Profile" onPress={() => router.push('/profile')} />}>
    {tasks.status === 'ready' && sections.overdue.length > 0 && <View style={styles.section}>
      <View style={styles.sectionHeading}>
        <Copy variant="heading" accessibilityRole="header">Overdue tasks</Copy>
        <Copy variant="label" tone="error">{sections.overdue.length} unfinished</Copy>
      </View>
      <Surface style={styles.deadlines}>
        {sections.overdue.slice(0, 3).map((task, index) => <DeadlineRow key={task.id} task={task} now={now} first={index === 0} onOpen={() => openTask(task.id)} />)}
      </Surface>
      {sections.overdue.length > 3 && <Copy variant="caption" tone="muted">{sections.overdue.length - 3} more overdue {sections.overdue.length - 3 === 1 ? 'task' : 'tasks'} in Pending.</Copy>}
      <Button label="Review overdue tasks" variant="secondary" accessibilityLabel={`Review overdue tasks, ${sections.overdue.length} unfinished`} onPress={reviewOverdue} />
      <Copy variant="caption" tone="muted">Opens Pending with overdue work first. Your deadlines stay unchanged.</Copy>
    </View>}

    <View style={styles.section}>
      <Copy variant="heading" accessibilityRole="header">Next upcoming deadline</Copy>
      {tasks.status === 'loading' ? <StatePanel loading title="Finding your next deadline" message="Reading your saved tasks…" />
        : tasks.status === 'error' ? <StatePanel title="Tasks couldn't load" message={tasks.message} icon="alert-circle-outline" action="Try again" onAction={() => void refresh()} />
          : suggestion ? <Surface style={{ borderColor: colors.outline, borderLeftWidth: 4, borderLeftColor: colors.primary }}>
            <View style={styles.labels}>
              <StatusLabel {...taskStatusLabel(suggestion.task, now)} />
              {suggestion.task.priority === 'high' && <HighPriority />}
            </View>
            <Copy variant="heading">{suggestion.task.title}</Copy>
            <Copy variant="label" tone="muted">{subjectLabel(suggestion.task)}</Copy>
            <Copy variant="label">{dueLabel(suggestion.task, now)}</Copy>
            <Copy tone="muted">{suggestion.reason}</Copy>
            <Button label="Open task" icon="arrow-forward-outline" onPress={() => openTask(suggestion.task.id)}
              accessibilityLabel={`Open task: ${suggestion.task.title}`} />
          </Surface>
            : sections.overdue.length > 0 ? <StatePanel title="No upcoming unfinished deadlines" icon="time-outline"
              message="Your unfinished deadlines have already passed. Review your overdue work above."
              action="Review overdue tasks" onAction={reviewOverdue} />
              : <StatePanel title="No unfinished tasks" icon="checkmark-circle-outline"
                message={tasks.data.length ? 'Your completed work is saved in Tasks. Add a task when something new comes up.' : 'Add your first assignment or deadline. LearnDO will help you see what needs attention.'}
                action="Add a task" onAction={addTask} />}
    </View>

    <View style={styles.section}>
      <View style={styles.sectionHeading}>
        <Copy variant="heading" accessibilityRole="header">Today's Classes</Copy>
        <Button label="Schedule" variant="quiet" icon="arrow-forward-outline" onPress={openSchedule} />
      </View>
      {classes.status === 'loading' ? <StatePanel loading title="Loading today's classes" message="Reading your saved meetings…" />
        : classes.status === 'error' ? <StatePanel title="Classes couldn't load" message={classes.message} icon="alert-circle-outline" action="Try again" onAction={() => void refresh()} />
          : todayRows.length ? <>
            <Surface style={styles.classList}>
              {todayRows.map(({ meeting, highlight }, index) => <Pressable key={meeting.id} testID={`today-class-${meeting.id}`} accessibilityRole="button" onPress={openSchedule}
                accessibilityLabel={`Open Schedule: ${meeting.courseName}, ${timeLabel(meeting.startTime)} to ${timeLabel(meeting.endTime)}${meeting.room ? ', ' + meeting.room : ''}${highlight === 'current' ? ', Happening now' : highlight === 'next' ? ', Up next' : ''}`}
                style={({ pressed }) => [styles.classRow, { borderColor: colors.border, borderTopWidth: index ? 1 : 0,
                  backgroundColor: highlight ? colors.subtle : 'transparent', opacity: pressed ? 0.7 : 1 }]}>
                <View style={styles.labels}>
                  <Copy style={styles.taskTitle}>{meeting.courseName}</Copy>
                  {highlight && <Copy variant="label" tone="action">{highlight === 'current' ? 'Happening now' : 'Up next'}</Copy>}
                </View>
                <Copy variant="caption" tone="muted">{meeting.courseCode} · {timeLabel(meeting.startTime)} – {timeLabel(meeting.endTime)}</Copy>
                {meeting.room && <Copy variant="caption" tone="muted">{meeting.room}</Copy>}
              </Pressable>)}
            </Surface>
            {todayRows.every(row => row.highlight === null) && <Copy variant="caption" tone="muted">All of today's classes have ended.</Copy>}
          </> : <StatePanel title="No classes today" icon="calendar-outline"
            message={dayForDate(now) === 0 ? 'Sunday is not part of your weekly class schedule.' : 'There are no saved meetings for today.'}
            action="Open Schedule" onAction={openSchedule} />}
      {classes.status === 'ready' && nextClass && nextClass.dayOffset > 0 && <Pressable accessibilityRole="button" onPress={openSchedule}
        accessibilityLabel={`Next meeting: ${nextClass.meeting.courseName}, ${nextClass.dayLabel}, ${timeLabel(nextClass.meeting.startTime)}. Open Schedule.`}
        style={[styles.nextMeeting, { borderColor: colors.border }]}>
        <View style={styles.labels}><Ionicons name="calendar-outline" size={18} color={colors.action} /><Copy variant="label" tone="action">Next meeting · {nextClass.dayLabel}</Copy></View>
        <Copy>{nextClass.meeting.courseName}</Copy>
        <Copy variant="caption" tone="muted">{nextClass.meeting.courseCode} · {timeLabel(nextClass.meeting.startTime)} – {timeLabel(nextClass.meeting.endTime)}</Copy>
        {nextClass.meeting.room && <Copy variant="caption" tone="muted">{nextClass.meeting.room}</Copy>}
      </Pressable>}
    </View>

    {tasks.status === 'ready' && sections.upcoming.length > 1 && <View style={styles.section}>
      <View style={styles.sectionHeading}><Copy variant="heading" accessibilityRole="header">Other upcoming deadlines</Copy>
        <Button label="All tasks" variant="quiet" icon="arrow-forward-outline" onPress={openTasks} /></View>
      <Surface style={styles.deadlines}>
        {sections.upcoming.slice(1, 4).map((task, index) => <DeadlineRow key={task.id} task={task} now={now} first={index === 0} onOpen={() => openTask(task.id)} />)}
      </Surface>
      {sections.upcoming.length > 4 && <Copy variant="caption" tone="muted">{sections.upcoming.length - 4} more upcoming {sections.upcoming.length - 4 === 1 ? 'task' : 'tasks'} in Tasks.</Copy>}
    </View>}

    <View style={styles.section}>
      <Copy variant="heading" accessibilityRole="header">Make room for progress</Copy>
      <View style={styles.shortcuts}>
        <Pressable accessibilityRole="button" accessibilityLabel="Open Focus Timer" onPress={() => router.push('/focus')}
          style={({ pressed }) => [styles.shortcut, { backgroundColor: colors.subtle, opacity: pressed ? 0.7 : 1 }]}>
          <Ionicons name="timer-outline" size={24} color={colors.action} /><Copy variant="label">Focus</Copy><Copy variant="caption" tone="muted">25-minute timer</Copy>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Open Groups" onPress={() => router.push('/groups')}
          style={({ pressed }) => [styles.shortcut, { backgroundColor: colors.subtle, opacity: pressed ? 0.7 : 1 }]}>
          <Ionicons name="people-outline" size={24} color={colors.action} /><Copy variant="label">Groups</Copy><Copy variant="caption" tone="muted">My Sections</Copy>
        </Pressable>
      </View>
    </View>
    <DeviceNote>Local demo · Your saved tasks and classes. No server sync.</DeviceNote>
  </AcademicScreen>;
}

const styles = StyleSheet.create({
  section: { gap: space.md }, sectionHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  labels: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm }, taskTitle: { flexGrow: 1, fontWeight: '600' },
  deadlines: { padding: 0, gap: 0 }, deadlineRow: { minHeight: uiMetrics.touch, padding: space.lg, gap: space.sm },
  classRow: { minHeight: uiMetrics.touch, paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.xs },
  classList: { padding: 0, gap: 0, overflow: 'hidden' },
  nextMeeting: { minHeight: uiMetrics.touch, borderTopWidth: 1, paddingTop: space.md, gap: space.xs },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  shortcut: { flex: 1, minWidth: 130, minHeight: uiMetrics.touch, borderRadius: uiMetrics.cardRadius, padding: space.lg, gap: space.sm },
});
