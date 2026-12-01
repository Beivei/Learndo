import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, AppState, FlatList, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AcademicScreen } from '../../components/academic-screen';
import { Button, Copy, DeviceNote, IconButton, StatePanel, useUiColors } from '../../components/ui';
import { space, uiMetrics } from '../../theme/ui-tokens';
import { needsLateWeekDeleteWarning, subjectKey, subjectLabel, visibleTasks } from './model';
import type { TaskFilter, TaskInput, TaskRecord } from './model';
import { TaskCard } from './task-card';
import { TaskForm } from './task-form';
import { taskEntry } from './entry';
import { createTaskFeedback, SUCCESS_FEEDBACK_MS } from './feedback';
import type { TaskNotice } from './feedback';
import { TaskListArea } from './task-list-area';
import { createMinuteClock } from './minute-clock';
import { useTasks } from './use-tasks';
import { useCompletionAudio } from '../shop/completion-audio';

export function TasksDemoScreen() {
  const audio = useCompletionAudio(), colors = useUiColors(), router = useRouter();
  const params = useLocalSearchParams<{ taskId?: string; create?: string; review?: string }>();
  const { tasks, loading, refreshing, busy, error, refresh, change } = useTasks();
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [subject, setSubject] = useState<string | null>(null);
  const [subjectPicker, setSubjectPicker] = useState(false);
  const [editing, setEditing] = useState<TaskRecord | null | undefined>(undefined);
  const [notice, setNotice] = useState<TaskNotice | null>(null);
  const feedback = useMemo(() => createTaskFeedback(setNotice), []);
  const list = useRef<FlatList<TaskRecord>>(null);
  const [focused, setFocused] = useState(false);
  const [now, setNow] = useState(new Date());
  const minuteClock = useMemo(() => createMinuteClock(setNow), []);
  const subjects = useMemo(() => [...new Map(tasks.map(t => [subjectKey(t), { key: subjectKey(t), label: subjectLabel(t) }])).values()]
    .sort((a, b) => a.label.localeCompare(b.label)), [tasks]);
  const shown = useMemo(() => visibleTasks(tasks, filter, subject), [tasks, filter, subject]);
  const counts = { all: tasks.length, pending: tasks.filter(t => t.status !== 'completed').length, completed: tasks.filter(t => t.status === 'completed').length };
  const disabled = busy || loading || refreshing || !!error;

  useEffect(() => { feedback.activate(); return () => feedback.dispose(); }, [feedback]);

  function showSuccess(message: string) {
    const id = feedback.success(message);
    if (Platform.OS === 'android' && id !== null) {
      // Honor Android's Time to take action preference; failed lookup keeps the six-second fallback.
      void Promise.resolve().then(() => AccessibilityInfo.getRecommendedTimeoutMillis(SUCCESS_FEEDBACK_MS))
        .then(milliseconds => feedback.extendSuccessTimeout(id, milliseconds)).catch(() => {});
    }
  }

  function beginEdit(task: TaskRecord | null) { feedback.clear(); setEditing(task); }

  useFocusEffect(useCallback(() => {
    let listening = true;
    minuteClock.update(true, AppState.currentState === 'active');
    setFocused(true); void refresh();
    const listener = AppState.addEventListener('change', state => {
      if (!listening) return;
      minuteClock.update(true, state === 'active');
      if (state !== 'active') feedback.clear();
    });
    return () => { listening = false; listener.remove(); minuteClock.stop(); setFocused(false); feedback.clear(); };
  }, [refresh, feedback, minuteClock]));

  useEffect(() => { if (subject !== null && !subjects.some(s => s.key === subject)) setSubject(null); }, [subjects, subject]);

  // Home passes only an ID. Open the current saved record, never a copied or invented task.
  useEffect(() => {
    if (!focused || loading || refreshing || busy || error) return;
    const entry = taskEntry(tasks, params);
    if (!entry) return;
    feedback.clear();
    router.setParams({ create: '', taskId: '', review: '' });
    if (entry.kind === 'create') setEditing(null);
    else if (entry.kind === 'edit') { setFilter('all'); setSubject(null); setEditing(entry.task); }
    else if (entry.kind === 'review-overdue') {
      setFilter('pending'); setSubject(null); setEditing(undefined);
      list.current?.scrollToOffset({ offset: 0, animated: false });
    } else feedback.error('This task is no longer available. Your saved list is up to date.');
  }, [focused, loading, refreshing, busy, error, params.create, params.taskId, params.review, tasks, router, feedback]);

  function saveFailure() {
    Alert.alert('Could not save', 'Your change was not saved. Please try again. Your previous saved tasks have been kept.');
  }

  async function toggle(task: TaskRecord) {
    feedback.clear();
    try {
      const completing = task.status !== 'completed';
      const saved = await change(repo => repo.setCompleted(task.id, completing));
      if (saved) {
        showSuccess(completing ? 'Task marked as completed.' : 'Task marked as pending.');
        if (completing) audio.completed();
      }
    } catch { saveFailure(); }
  }

  function remove(task: TaskRecord) {
    feedback.clear();
    const warning = needsLateWeekDeleteWarning(task, new Date())
      ? '\n\nIn the full app, an unfinished task deleted Friday–Sunday of its original week still counts as unfinished for that week. This demo does not calculate bonuses.' : '';
    Alert.alert('Delete task?', `“${task.title}” will be removed from your task list.${warning}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        void change(repo => repo.remove(task.id)).then(saved => { if (saved) showSuccess('Task deleted.'); }).catch(saveFailure);
      } },
    ]);
  }

  async function save(input: TaskInput) {
    feedback.clear();
    const saved = await change(repo => editing ? repo.update(editing.id, input) : repo.create(input));
    if (saved) {
      showSuccess(editing ? 'Task changes saved successfully.' : 'Task added successfully.');
      if (!editing) { setFilter('all'); setSubject(null); }
      setEditing(undefined);
    }
    return saved;
  }

  const listHeader = <View>
      <View style={styles.summary}>
        <Copy variant="label">{loading || error ? 'Your task list' : `${counts.pending} pending · ${counts.completed} completed`}</Copy>
        {(busy || refreshing) && <ActivityIndicator accessibilityLabel={busy ? 'Saving tasks' : 'Refreshing tasks'} color={colors.action} />}
      </View>
      <View style={[styles.tabs, { backgroundColor: colors.subtle }]}>
        {([['all', 'All'], ['pending', 'Pending'], ['completed', 'Completed']] as [TaskFilter, string][]).map(([value, label]) => <Pressable
          key={value} accessibilityRole="tab" accessibilityLabel={`${label} tasks`} accessibilityState={{ selected: filter === value }}
          onPress={() => { if (filter !== value) feedback.clear(); setFilter(value); }} style={({ pressed }) => [styles.tab, { backgroundColor: filter === value ? colors.primary : 'transparent', opacity: pressed ? 0.8 : 1 }]}>
          <Copy variant="label" style={{ color: filter === value ? colors.onPrimary : colors.text, textAlign: 'center' }}>{label}</Copy>
        </Pressable>)}
      </View>
      <View style={styles.filterRow}>
        <Button label={subjects.find(s => s.key === subject)?.label ?? 'All subjects'} variant="secondary" icon="filter-outline"
          accessibilityLabel="Filter tasks by subject" disabled={disabled} onPress={() => { feedback.clear(); setSubjectPicker(true); }} style={styles.filter} />
        <Copy variant="caption" tone="muted">Earlier deadlines first. Equal deadlines: High first.</Copy>
      </View>
    </View>;

  return <AcademicScreen title="Tasks" subtitle="A clear view of what needs doing." scroll={false}
    action={<Button label="Add task" icon="add" disabled={disabled} onPress={() => beginEdit(null)} />}>
    <TaskListArea notice={notice} onDismiss={feedback.clear}>
      {loading || error ? <ScrollView contentContainerStyle={styles.list}>
        {listHeader}
        {loading ? <StatePanel loading title="Loading your tasks" message="Reading your saved work…" />
          : <StatePanel title="Your tasks couldn't load" message={error!} icon="alert-circle-outline" action="Try again" onAction={() => void refresh()} />}
      </ScrollView> : <FlatList ref={list} testID="task-scroll-region" style={styles.fill} data={shown} keyExtractor={t => t.id} contentContainerStyle={shown.length ? styles.list : styles.emptyList}
            ListHeaderComponent={listHeader}
            keyboardShouldPersistTaps="handled" renderItem={({ item }) => <TaskCard task={item} now={now} disabled={disabled}
              onToggle={() => void toggle(item)} onEdit={() => beginEdit(item)} onDelete={() => remove(item)} />}
            ListEmptyComponent={<StatePanel title={tasks.length ? 'No tasks in this view' : 'Your tasks start here'}
              message={tasks.length ? 'Try another subject or status to find your saved work.' : 'Save an assignment and its deadline. Optional details can help you recognize it later.'}
              action={tasks.length ? 'Show all tasks' : 'Add your first task'} onAction={() => { feedback.clear(); if (tasks.length) { setFilter('all'); setSubject(null); } else beginEdit(null); }} />} />}
      <View style={styles.device}><DeviceNote>Saved on this device · No points or streak rewards.</DeviceNote></View>
    </TaskListArea>
    {editing !== undefined && <TaskForm key={editing?.id ?? 'new'} task={editing} busy={busy || loading || refreshing} onClose={() => setEditing(undefined)} onSave={save} />}
    <Modal transparent visible={subjectPicker} animationType="fade" onRequestClose={() => setSubjectPicker(false)}>
      <SafeAreaView style={styles.shade}>
        <View accessibilityViewIsModal style={[styles.subjectModal, { backgroundColor: colors.surface }]}>
          <View style={styles.subjectHeader}><Copy variant="heading" accessibilityRole="header">Filter by subject</Copy>
            <IconButton icon="close" label="Close subject filter" onPress={() => setSubjectPicker(false)} /></View>
          <ScrollView>
            {[{ key: null, label: 'All subjects' }, ...subjects].map(option => <Pressable key={option.key ?? 'all'} accessibilityRole="radio"
              accessibilityLabel={option.label} accessibilityState={{ checked: subject === option.key }}
              onPress={() => { feedback.clear(); setSubject(option.key); setSubjectPicker(false); }} style={[styles.subjectRow, { borderColor: colors.border }]}>
              <Copy style={styles.fill}>{option.label}</Copy>
              {subject === option.key && <Ionicons name="checkmark" size={22} color={colors.action} />}
            </Pressable>)}
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  </AcademicScreen>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 }, summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, marginBottom: space.md },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, padding: space.xs, borderRadius: uiMetrics.radius, marginBottom: space.md },
  tab: { flex: 1, minWidth: 80, minHeight: uiMetrics.touch, paddingHorizontal: space.sm, paddingVertical: space.md, justifyContent: 'center', borderRadius: 8 },
  filterRow: { gap: space.sm, marginBottom: space.lg }, filter: { alignSelf: 'flex-start', maxWidth: '100%' },
  list: { paddingBottom: space.xs }, emptyList: { flexGrow: 1 }, device: { paddingTop: space.md },
  shade: { flex: 1, backgroundColor: '#00162D88', justifyContent: 'center', padding: 20 },
  subjectModal: { maxHeight: '80%', borderRadius: uiMetrics.cardRadius, padding: space.md, flexShrink: 1 },
  subjectHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  subjectRow: { minHeight: uiMetrics.touch, padding: space.md, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
