import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, findNodeHandle, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, SectionList, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Copy, Feedback, StatePanel, useUiColors } from '../../components/ui';
import { AuthError } from '../auth/contracts';
import { useAuth } from '../auth/provider';
import { useCompletionAudio } from '../shop/audio-player-provider';
import { createPersonalScheduleApi } from '../schedule/personal-api';
import { authBaseUrl } from '../auth/config';
import { emptyTaskInput, needsLateWeekDeleteWarning, subjectLabel, taskToInput, validateTaskInput } from '../tasks/model';
import type { TaskFilter, TaskInput, TaskRecord } from '../tasks/model';
import { useStudentWorkspace } from './provider';
import { useMinute } from './use-minute';
import { TaskFields } from './v22-fields';
import { deadlinePresentation, taskDraftChanged, taskSections } from './v22-model';
import { completionMessage, confirmsTaskChange, isTaskRefusal, matchesTask, operationKey, taskOperations } from './v22-operations';
import type { TaskOperation } from './v22-operations';
import { TaskNotice, TasksButton, TasksConfirm, TasksFooter, TasksHeader, TasksPage, TasksSheet } from './v22-ui';
import type { TaskPrompt } from './v22-ui';

type Page = { kind: 'detail' | 'edit'; task: TaskRecord } | { kind: 'add' };
const filters = [{ value: 'all', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'completed', label: 'Completed' }] as const;
const statuses = { pending: 'Pending', inProgress: 'In progress', completed: 'Completed' } as const;

export function StudentTasksScreen() {
  const { state, session } = useAuth();
  const owner = state.user?.id ?? 0;
  return state.stage === 'ready' && owner ? <TasksWorkspace key={owner} owner={owner} zone={state.user!.timeZoneId} session={session} authBusy={state.busy} /> : null;
}

type Session = ReturnType<typeof useAuth>['session'];
function TasksWorkspace({ owner, zone, session, authBusy }: { owner: number; zone: string; session: Session; authBusy: boolean }) {
  const { data, busy, error, refresh, change } = useStudentWorkspace();
  const router = useRouter(), params = useLocalSearchParams<{ create?: string }>(), now = useMinute(), audio = useCompletionAudio();
  const [filter, setFilter] = useState<TaskFilter>('all'), [high, setHigh] = useState(false);
  const [page, setPage] = useState<Page | null>(null), [prompt, setPrompt] = useState<TaskPrompt | null>(null), [menu, setMenu] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);
  const [checked, setChecked] = useState(false);
  const focused = useRef(false), currentPage = useRef<Page | null>(null), scene = useRef(0);
  const entries = useSyncExternalStore(taskOperations.subscribe, () => taskOperations.snapshot(owner), taskOperations.serverSnapshot);

  const canAccess = useCallback(() => {
    const active = session.getState();
    return active.stage === 'ready' && !active.busy && active.user?.id === owner;
  }, [session, owner]);
  const loadSubjects = useCallback(() => createPersonalScheduleApi(authBaseUrl, send => session.request(token => {
    if (!canAccess()) throw new AuthError('stale_account', 'Your account changed. Please refresh.');
    return send(token);
  })).subjects(), [session, canAccess]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    if (canAccess()) void refresh();
    return () => { focused.current = false; scene.current++; };
  }, [refresh, canAccess]));
  function open(next: Page | null) {
    currentPage.current = next; scene.current++;
    setPage(next); setPrompt(null); setMenu(false); setFeedback(null); setChecked(false);
  }
  useEffect(() => {
    if (params.create !== 'yes' || !data || busy || error || !focused.current || !canAccess()) return;
    if (!currentPage.current) open({ kind: 'add' });
    router.setParams({ create: '' });
  }, [params.create, data, busy, error, canAccess, authBusy, router]);

  function pendingFor(task: TaskRecord) {
    return entries.find(entry => entry.operation.kind !== 'create' && matchesTask(entry.operation.task, task));
  }
  const create = entries.find(entry => entry.operation.kind === 'create');
  const current = page && page.kind !== 'add' ? data?.tasks.find(task => matchesTask(page.task, task)) : undefined;
  const pending = page?.kind === 'add' ? create : page ? pendingFor(page.task) : undefined;
  const unknown = pending?.state === 'uncertain';
  const blocked = busy || authBusy || !data || !!error;

  async function run(operation: TaskOperation, task?: TaskRecord) {
    if (!canAccess() || !focused.current || blocked || !data) return;
    if (task && !data.tasks.some(candidate => matchesTask(task, candidate))) return;
    const origin = currentPage.current, originScene = scene.current;
    const entry = taskOperations.begin(owner, operation);
    if (!entry) return;
    setFeedback(null); setChecked(false);
    try {
      let message: string | null = null;
      const saved = await change(async api => {
        if (!canAccess() || !taskOperations.snapshot(owner).includes(entry)) throw new AuthError('session_busy', 'Reconnect before changing tasks.');
        const op = entry.operation;
        const result = op.kind === 'create' ? await api.create(op.draft)
          : op.kind === 'edit' ? await api.update(op.task.id, op.draft)
          : op.kind === 'delete' ? await api.remove(op.task.id)
          : await api.complete(op.task.id, op.kind === 'complete', task?.sharedSource);
        if (!canAccess() || !taskOperations.snapshot(owner).includes(entry)
          || !confirmsTaskChange(op, result, data.tasks))
          throw new AuthError('invalid_tasks', 'This change could not be confirmed.');
        message = op.kind === 'complete' && task ? completionMessage(task, result.notice) : result.notice;
        return result;
      });
      const confirmed = saved && canAccess();
      if (!taskOperations.settle(owner, entry, saved && !confirmed) || !confirmed || !focused.current || scene.current !== originScene || currentPage.current !== origin) return;
      if (operation.kind === 'create' || operation.kind === 'edit' || operation.kind === 'delete') {
        open(origin?.kind === 'edit' ? { kind: 'detail', task: origin.task } : null);
      }
      if (operation.kind === 'complete') audio.completed();
      setFeedback({ message: message ?? 'Task updated.' });
    } catch (e) {
      const refused = isTaskRefusal(e);
      if (taskOperations.settle(owner, entry, !refused) && refused && canAccess() && focused.current && scene.current === originScene && currentPage.current === origin)
        setFeedback({ message: e instanceof Error ? e.message : 'This change was refused.', error: true });
    }
  }

  function checkLatest() {
    if (!canAccess() || busy) return;
    const origin = currentPage.current;
    void refresh(() => { if (canAccess() && focused.current && currentPage.current === origin) setChecked(true); });
  }
  function toggle(task: TaskRecord) {
    if (blocked || pendingFor(task)) return;
    const reopen = task.status === 'completed';
    setPrompt(reopen ? {
      title: 'Mark as pending?', message: '“' + task.title + '” will move back to Pending. Earned points stay.',
      safe: 'No, keep completed', accept: 'Yes, mark pending', proceed: () => void run({ kind: 'reopen', task }, task),
    } : {
      title: 'Mark as completed?', message: 'Mark “' + task.title + '” as completed?',
      safe: 'No, not yet', accept: 'Yes, mark completed', proceed: () => void run({ kind: 'complete', task }, task),
    });
  }
  function remove(task: TaskRecord) {
    if (blocked || pendingFor(task) || task.sharedSource) return;
    const warning = needsLateWeekDeleteWarning(task, now) ? '\n\nThis unfinished task remains in the history for its original week.' : '';
    setPrompt({ title: 'Delete task?', message: '“' + task.title + '” will be removed from your tasks. Earned points stay.' + warning,
      safe: 'No, keep task', accept: 'Yes, delete task', danger: true, proceed: () => void run({ kind: 'delete', task }, task) });
  }
  function openGroup(task: TaskRecord) {
    const group = task.sharedSource;
    if (group?.kind !== 'custom' || !canAccess()) return;
    open(null);
    router.push({ pathname: '/student-groups', params: { custom: String(group.groupId) } });
  }
  const notice = unknown && pending ? <TaskNotice text={unconfirmedText(pending.operation)}
    detail={checked ? 'An updated list cannot confirm this specific request. The change is still unconfirmed.'
      : 'This change is locked to prevent accidental repeats.'}
    busy={busy || authBusy} onCheck={checkLatest} /> : null;
  const message = feedback && (feedback.error
    ? <Feedback error message={feedback.message} onDismiss={() => setFeedback(null)} />
    : <TaskToast message={feedback.message} dismiss={() => setFeedback(null)} />);

  return <>
    <TaskList dataLoaded={!!data} tasks={data?.tasks ?? []} now={now} filter={filter} high={high} setFilter={setFilter} setHigh={setHigh}
      busy={busy || authBusy} error={error} refresh={() => { if (canAccess()) void refresh(); }} message={page ? null : message}
      open={task => open({ kind: 'detail', task })} toggle={toggle} locked={task => !!pendingFor(task)}
      add={() => open({ kind: 'add' })} draftUnknown={create?.state === 'uncertain'}
      missingUnknown={entries.some(entry => entry.state === 'uncertain' && entry.operation.kind !== 'create'
        && data && !data.tasks.some(task => operationKey({ kind: 'complete', task }) === operationKey(entry.operation)))} />
    {page?.kind === 'detail' && <TasksPage onClose={() => open(null)}>
      <TasksHeader title="Task details" icon="arrow-back" close={() => open(null)} action={current && !current.sharedSource
        ? <TasksButton label="Manage task" icon="ellipsis-vertical" onlyIcon tone="quiet" disabled={blocked || !!pending} onPress={() => setMenu(true)} />
        : undefined} />
      <ScrollView contentContainerStyle={styles.detailContent}>
        {notice}{message}
        {current ? <TaskDetails task={current} now={now} /> : <Copy tone="muted">This task is unavailable. Refresh Tasks to check again.</Copy>}
      </ScrollView>
      {current && <TasksFooter>
        {current.status !== 'completed' && <TasksButton label="Mark as completed" disabled={blocked || !!pending} onPress={() => toggle(current)} />}
        {current.sharedSource && <TasksButton label="Open group" tone="outline" onPress={() => openGroup(current)} disabled={authBusy || !!pending} />}
      </TasksFooter>}
      {menu && current && <TasksSheet title="Manage task" menu onClose={() => setMenu(false)}>
        <TasksButton label="Edit task" icon="create-outline" tone="quiet" style={styles.menuAction} disabled={blocked || !!pending}
          onPress={() => open({ kind: 'edit', task: current })} />
        <Pressable accessibilityRole="button" disabled={blocked || !!pending}
          style={styles.deleteAction} onPress={() => { setMenu(false); remove(current); }}>
          <Ionicons name="trash-outline" size={20} color={colorsForDelete} accessible={false} />
          <Copy variant="label" tone="error">Delete task</Copy>
        </Pressable>
      </TasksSheet>}
      {prompt && <TasksConfirm prompt={prompt} onDismiss={() => setPrompt(null)} />}
    </TasksPage>}
    {(page?.kind === 'add' || page?.kind === 'edit') && <TaskEditor key={page.kind === 'edit' ? page.task.id : 'new'}
      task={page.kind === 'edit' ? current ?? page.task : undefined} unavailable={page.kind === 'edit' && !current}
      notice={notice} message={message} frozen={pending && 'draft' in pending.operation ? pending.operation.draft : undefined}
      disabled={blocked || !!pending} now={now} zone={zone} loadSubjects={loadSubjects}
      close={() => open(page.kind === 'edit' ? { kind: 'detail', task: page.task } : null)}
      save={draft => page.kind === 'edit' ? current && void run({ kind: 'edit', task: current, draft }, current) : void run({ kind: 'create', draft })} />}
    {!page && prompt && <TasksConfirm prompt={prompt} onDismiss={() => setPrompt(null)} />}
  </>;
}

function unconfirmedText(operation: TaskOperation) {
  switch (operation.kind) {
    case 'create': return 'We couldn’t confirm whether your task was created. Your draft is kept.';
    case 'edit': return 'We couldn’t confirm whether your changes were saved. Your draft is kept.';
    case 'delete': return 'We couldn’t confirm whether this task was removed.';
    case 'complete': return 'We couldn’t confirm whether this task was completed.';
    case 'reopen': return 'We couldn’t confirm whether this task was marked pending.';
  }
}

type ListProps = {
  dataLoaded: boolean; tasks: TaskRecord[]; now: Date; filter: TaskFilter; high: boolean;
  setFilter(value: TaskFilter): void; setHigh(value: boolean): void; busy: boolean; error: string | null;
  refresh(): void; message: React.ReactNode; open(task: TaskRecord): void; toggle(task: TaskRecord): void;
  locked(task: TaskRecord): boolean; add(): void; draftUnknown: boolean; missingUnknown: boolean;
};
function TaskList(p: ListProps) {
  const colors = useUiColors(), { width, fontScale } = useWindowDimensions();
  const [labelWidth, setLabelWidth] = useState(0), [listHeight, setListHeight] = useState(0), [fabHeight, setFabHeight] = useState(56);
  const compact = !labelWidth || labelWidth + 52 > width * 0.46 || listHeight < 235;
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const splitFilters = width < 340 || fontScale > 1.55;
  const sections = taskSections(p.tasks, p.filter, p.high, p.now);
  const empty = p.high ? ['No high-priority tasks', 'Tasks marked high priority will appear here.']
    : p.filter === 'pending' ? ['You’re all caught up', 'You have no pending tasks.']
    : p.filter === 'completed' ? ['No completed tasks yet', 'Completed tasks will appear here.']
    : ['No tasks yet', 'Add a task to get started.'];
  return <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: colors.background }]}>
    {focused && <StatusBar style={colors.dark ? 'light' : 'dark'} />}
    <View style={styles.listHeading}>
      <Copy accessibilityRole="header" style={styles.listHeadingText}>Tasks</Copy>
    </View>
    <View style={styles.listHeader}>
      <View style={[styles.segments, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {filters.map(({ label, value }) => {
          const selected = value === p.filter;
          return <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => p.setFilter(value)}
            style={[styles.segment, splitFilters && value === 'completed' && styles.wideSegment, selected && { backgroundColor: colors.primary }]}>
            <Copy variant="label" style={{ textAlign: 'center', color: selected ? colors.onPrimary : colors.muted }}>{label}</Copy>
          </Pressable>;
        })}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="High priority" accessibilityState={{ selected: p.high }}
        onPress={() => p.setHigh(!p.high)} style={[styles.filter, { borderColor: p.high ? colors.action : colors.outline, backgroundColor: p.high ? colors.subtle : 'transparent' }]}>
        <Ionicons name={p.high ? 'star' : 'star-outline'} color={p.high ? colors.action : colors.muted} size={16} accessible={false} />
        <Copy variant="label" tone={p.high ? 'action' : 'muted'}>High priority</Copy>
      </Pressable>
    </View>
    <View style={styles.fill} onLayout={event => setListHeight(event.nativeEvent.layout.height)}>
      {p.dataLoaded ? <SectionList sections={sections} keyExtractor={task => task.id} extraData={p}
        stickySectionHeadersEnabled={false} contentContainerStyle={[styles.listContent, !sections.length && styles.emptyList, { paddingBottom: fabHeight + 24 }]}
        refreshing={p.busy} onRefresh={p.refresh} keyboardShouldPersistTaps="handled"
        ListHeaderComponent={p.missingUnknown ? <TaskNotice text="A task change is still unconfirmed." detail="A missing task does not confirm deletion." onCheck={p.refresh} busy={p.busy} /> : null}
        ListEmptyComponent={<View style={styles.empty}>
          <Ionicons name="clipboard-outline" size={24} color={colors.muted} accessible={false} />
          <Copy variant="heading" style={styles.center}>{empty[0]}</Copy>
          <Copy tone="muted" style={styles.center}>{empty[1]}</Copy>
        </View>}
        renderSectionHeader={({ section }) => <Copy variant="label" accessibilityRole="header" tone={section.title === 'Overdue' ? 'error' : 'muted'} style={styles.section}>{section.title}</Copy>}
        renderItem={({ item }) => <TaskListCard task={item} now={p.now} busy={p.busy} locked={p.locked(item)}
          open={() => p.open(item)} toggle={() => p.toggle(item)} />} />
        : <ScrollView contentContainerStyle={styles.detailContent}><StatePanel loading={p.busy} title={p.error ? 'Tasks couldn’t load' : 'Loading your tasks'}
          message={p.error ?? 'Connecting securely…'} action={p.error ? 'Retry' : undefined} onAction={p.refresh} /></ScrollView>}
      {p.message && <View style={[styles.listToast, { bottom: fabHeight + 20 }]}>{p.message}</View>}
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={styles.measure}>
        <Text onLayout={event => setLabelWidth(event.nativeEvent.layout.width)} style={styles.measureText}>Add task</Text>
      </View>
      <View style={styles.fab} onLayout={event => setFabHeight(event.nativeEvent.layout.height)}>
        {p.draftUnknown && !compact
          ? <TasksButton label="Review draft" tone="outline" onPress={p.add} style={{ backgroundColor: colors.surface }} />
          : <TasksButton label={p.draftUnknown ? 'Review draft' : 'Add task'} icon={p.draftUnknown ? 'document-text-outline' : 'add'}
            onlyIcon={compact} style={[styles.addButton, compact && styles.compactFab]} onPress={p.add} disabled={!p.dataLoaded && !p.draftUnknown} />}
      </View>
    </View>
  </SafeAreaView>;
}

function TaskListCard({ task, now, busy, locked, open, toggle }: { task: TaskRecord; now: Date; busy: boolean; locked: boolean; open(): void; toggle(): void }) {
  const colors = useUiColors(), { fontScale } = useWindowDimensions();
  const done = task.status === 'completed', deadline = deadlinePresentation(task, now);
  const subject = task.subjectCode || task.subjectName ? subjectLabel(task) : null;
  const label = [task.title, task.priority === 'high' ? 'High priority.' : null, subject, deadline.full, deadline.urgency,
    task.status === 'inProgress' ? 'In progress' : done ? 'Completed' : null, locked ? 'Change not confirmed' : null].filter(Boolean).join('. ');
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
    <Pressable accessibilityRole="checkbox" accessibilityLabel={(done ? 'Mark as pending: ' : 'Mark as completed: ') + task.title}
      accessibilityState={{ checked: done, disabled: busy || locked }} disabled={busy || locked} onPress={toggle} style={styles.check}>
      <Ionicons name={done ? 'checkbox' : 'square-outline'} size={23} color={done ? colors.action : colors.outline} accessible={false} />
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={open} style={styles.cardBody}>
      <View style={[styles.cardTop, fontScale > 1.3 && styles.cardTopStack]}>
        {task.status === 'inProgress' && <Copy variant="caption" tone="action" style={[styles.inProgress, { backgroundColor: colors.subtle }]}>In progress</Copy>}
        <View style={styles.cardTitleRow}>
          {task.priority === 'high' && <Ionicons name="star" size={15} color={colors.action} accessible={false} />}
          <Copy variant="label" numberOfLines={2} style={[styles.cardTitle, done && { color: colors.muted, textDecorationLine: 'line-through' }]}>{task.title}</Copy>
        </View>
      </View>
      {subject && <Copy variant="caption" tone="muted" numberOfLines={2}>{subject}</Copy>}
      <Copy variant="caption" style={[styles.deadline, { color: colors.urgency[deadline.tone].text }]}>{deadline.label}</Copy>
      {locked && <Copy variant="caption" tone="muted">Change not confirmed</Copy>}
    </Pressable>
  </View>;
}

function TaskDetails({ task, now }: { task: TaskRecord; now: Date }) {
  const colors = useUiColors(), deadline = deadlinePresentation(task, now);
  return <>
    <View style={styles.detailHeader}>
      <Copy accessibilityRole="header" variant="title" style={styles.listTitle}>{task.title}</Copy>
      {(task.subjectCode || task.subjectName) && <Copy tone="muted">{subjectLabel(task)}</Copy>}
      {task.priority === 'high' && <View style={styles.priorityLabel} accessible accessibilityLabel="High priority.">
        <Ionicons name="star" size={17} color={colors.action} accessible={false} /><Copy variant="label" tone="action">High priority</Copy>
      </View>}
    </View>
    <View style={[styles.infoCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.infoRow}>
        <Copy variant="caption" tone="muted">Deadline</Copy>
        <Copy variant="label">{deadline.full}</Copy>
        {!!deadline.urgency && <Copy variant="caption" style={{ color: colors.urgency[deadline.tone].text }}>{deadline.urgency}</Copy>}
      </View>
      <View style={[styles.infoRow, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border }]}>
        <Copy variant="caption" tone="muted">Status</Copy>
        <Copy variant="label">{statuses[task.status]}</Copy>
      </View>
    </View>
    <View style={styles.detailHeader}>
      <Copy variant="label" accessibilityRole="header">Description</Copy>
      <Copy tone={task.description ? 'text' : 'muted'}>{task.description || 'No description added.'}</Copy>
    </View>
  </>;
}

function TaskEditor({ task, frozen, unavailable, notice, message, disabled, now, zone, loadSubjects, close, save }: {
  task?: TaskRecord; frozen?: Readonly<TaskInput>; unavailable: boolean; notice: React.ReactNode; message: React.ReactNode;
  disabled: boolean; now: Date; zone: string; loadSubjects: React.ComponentProps<typeof TaskFields>['loadSubjects'];
  close(): void; save(draft: TaskInput): void;
}) {
  const [baseline] = useState(() => task ? taskToInput(task) : emptyTaskInput());
  const [input, setInput] = useState(() => frozen ? { ...frozen } : baseline);
  const [checkedTitle, setCheckedTitle] = useState(false), [checkedDate, setCheckedDate] = useState(false);
  const [submitted, setSubmitted] = useState(false), [discard, setDiscard] = useState(false);
  const scroll = useRef<ScrollView>(null), title = useRef<TextInput>(null), date = useRef<View>(null);
  const values = frozen ?? input;
  const dirty = taskDraftChanged(baseline, input), errors = validateTaskInput(values);
  if (!values.title.trim()) errors.title = 'Enter a task title.';
  if (!values.dueDate) errors.dueDate = 'Choose a due date.';
  const requestClose = () => { if (dirty && !frozen && !unavailable) setDiscard(true); else close(); };
  function submit() {
    if (disabled || (task && !dirty)) return;
    setSubmitted(true);
    if (errors.title) { scroll.current?.scrollTo({ y: 0, animated: false }); title.current?.focus(); return; }
    if (errors.dueDate) {
      const node = findNodeHandle(date.current);
      if (node) {
        scroll.current?.scrollResponderScrollNativeHandleToKeyboard(node, 30, true);
        AccessibilityInfo.setAccessibilityFocus(node);
      }
      return;
    }
    if (!Object.keys(errors).length) { Keyboard.dismiss(); save(input); }
  }
  return <TasksPage onClose={requestClose}>
    <TasksHeader title={task ? 'Edit task' : 'Add task'} icon="close" close={requestClose} />
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.editor}>
        {notice}{message}
        {unavailable ? <Copy tone="muted">This task is unavailable. Return to Tasks to check again.</Copy> : <TaskFields
          input={values} change={patch => { if (!disabled) setInput(old => ({ ...old, ...patch })); }}
          errors={{ ...(submitted ? errors : {}), title: submitted || checkedTitle ? errors.title : undefined, dueDate: submitted || checkedDate ? errors.dueDate : undefined }}
          now={now} zone={zone} editing={!!task} disabled={disabled} loadSubjects={loadSubjects}
          onTitleBlur={() => setCheckedTitle(true)} onDateBlur={() => setCheckedDate(true)} titleRef={title} dateRef={date} />}
      </ScrollView>
      <TasksFooter><TasksButton label={task ? 'Save changes' : 'Add task'} disabled={disabled || unavailable || (!!task && !dirty)} onPress={submit} /></TasksFooter>
    </KeyboardAvoidingView>
    {discard && <TasksConfirm prompt={{ title: 'Discard changes?', message: 'Your unsaved changes will be lost.',
      safe: 'No, keep editing', accept: 'Yes, discard changes', danger: true, proceed: close }} onDismiss={() => setDiscard(false)} />}
  </TasksPage>;
}

function TaskToast({ message, dismiss }: { message: string; dismiss(): void }) {
  const colors = useUiColors();
  const latestDismiss = useRef(dismiss);
  latestDismiss.current = dismiss;
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void AccessibilityInfo.getRecommendedTimeoutMillis(5500).then(duration => {
      if (live) timer = setTimeout(() => latestDismiss.current(), duration);
    }).catch(() => {});
    return () => { live = false; clearTimeout(timer); };
  }, [message]);
  return <Pressable accessibilityRole="button" accessibilityLabel={message + ' Dismiss message'} accessibilityLiveRegion="polite" onPress={dismiss}
    style={[styles.toast, { backgroundColor: colors.text }]}>
    <Copy variant="label" style={{ color: colors.background }}>{message}</Copy>
  </Pressable>;
}

const colorsForDelete = '#AD2117';
const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: 'center' },
  listHeading: { flexShrink: 0, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 16 },
  listHeadingText: { flexShrink: 0, fontSize: 26, fontWeight: '800', lineHeight: 34, includeFontPadding: true },
  listHeader: { paddingHorizontal: 16, gap: 8 },
  listTitle: { fontWeight: '800', fontSize: 27, lineHeight: 35 },
  segments: { flexDirection: 'row', flexWrap: 'wrap', borderWidth: 1, borderRadius: 10, padding: 3, gap: 2 },
  segment: { flexGrow: 1, flexBasis: 0, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 5, paddingVertical: 5, borderRadius: 7 },
  wideSegment: { flexBasis: '100%' },
  filter: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', minHeight: 48, borderRadius: 9, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
  listContent: { paddingHorizontal: 16, paddingTop: 4 },
  emptyList: { flexGrow: 1 },
  section: { marginTop: 14, marginBottom: 6 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 6 },
  card: { borderWidth: 1, borderRadius: 12, flexDirection: 'row', marginBottom: 7 },
  check: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, minHeight: 48, minWidth: 0, paddingTop: 8, paddingBottom: 8, paddingRight: 10, gap: 1 },
  cardTop: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 4 },
  cardTopStack: { flexDirection: 'column', alignItems: 'stretch' },
  cardTitleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  cardTitle: { fontWeight: '700', fontSize: 15, lineHeight: 22, flex: 1 },
  inProgress: { alignSelf: 'flex-end', paddingHorizontal: 5, borderRadius: 5, fontWeight: '700' },
  deadline: { fontWeight: '600' },
  fab: { position: 'absolute', right: 16, bottom: 12 },
  addButton: { minHeight: 56, borderRadius: 14, elevation: 3 },
  compactFab: { width: 56 },
  measure: { position: 'absolute', left: 0, top: 0, opacity: 0 },
  measureText: { fontSize: 14, fontWeight: '600' },
  listToast: { position: 'absolute', right: 16, left: 16, maxHeight: '55%' },
  toast: { paddingHorizontal: 12, paddingVertical: 8, minHeight: 48, justifyContent: 'center', borderRadius: 9 },
  detailContent: { padding: 16, gap: 15 },
  detailHeader: { gap: 5 },
  priorityLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  infoCard: { borderRadius: 12, borderWidth: 1 },
  infoRow: { paddingHorizontal: 12, paddingVertical: 9, gap: 4 },
  editor: { paddingHorizontal: 16, paddingVertical: 14, gap: 16 },
  menuAction: { justifyContent: 'flex-start' },
  deleteAction: { flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 48, paddingHorizontal: 12, paddingVertical: 6 },
});

