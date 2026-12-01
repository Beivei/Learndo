import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { AccessibilityInfo, Clipboard, findNodeHandle, Keyboard, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button, Copy, Feedback, Field, HighPriority, IconButton, Input, StatePanel, Surface, useUiColors } from '../../components/ui';
import { AuthError } from '../auth/contracts';
import { useAuth } from '../auth/provider';
import { authBaseUrl } from '../auth/config';
import { createCustomGroupsApi } from './custom-api';
import type { CustomGroup, GroupMember, GroupSummary, GroupTask } from './custom-api';
import { newScheduleId } from '../schedule/schedule-id';
import type { EditableTask } from '../tasks/model';
import { deadlineUtc, emptyTaskInput, taskToInput } from '../tasks/model';
import { useStudentWorkspace } from '../student-tasks/provider';
import { DecoratedName, ProfileAvatar, ProfileBanner } from '../student-profile/appearance';
import { useAccessibleMotion } from '../student-profile/motion';
import { canRemoveMember, groupDeadlineLabel, groupTasks, operationConflicts, readPending, uncertainGroupChange } from './group-model';
import type { PendingGroupChange } from './group-model';
import { TaskAttachments } from './task-attachments';
import { GroupAction, GroupActionRow, GroupForm, GroupMemberOption, GroupSheet, groupFormStyles } from './group-ui';
import { GroupTaskForm } from './group-task-form';

type Panel = 'create' | 'join' | 'actions' | 'edit' | 'invite' | 'member' | 'task-actions' | 'assign' | null;
type Confirmation = { title: string; text: string; confirmLabel: string; cancelLabel: string; apply(): void };
type Member = Pick<GroupMember, 'userId' | 'name' | 'role' | 'appearance'>;

export function StudentGroupsScreen() {
  const { state, session } = useAuth();
  const router = useRouter(), params = useLocalSearchParams<{ custom?: string }>();
  const workspace = useStudentWorkspace(), colors = useUiColors(), { active, reduced } = useAccessibleMotion();
  const { fontScale, width } = useWindowDimensions();
  const userId = Number(state.user?.id), zone = state.user?.timeZoneId;
  const api = useMemo(() => createCustomGroupsApi(authBaseUrl, send => session.request(token => {
    if (Number(session.getState().user?.id) !== userId) throw new AuthError('session_busy', 'Reconnect to your account.');
    return send(token);
  })), [session, userId]);
  const storage = 'learndo.groups.operations.v1.' + userId;
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [group, setGroup] = useState<CustomGroup | null>(null), [target, setTarget] = useState<number | null>(null);
  const [tab, setTab] = useState<'tasks' | 'members'>('tasks'), [expanded, setExpanded] = useState(false);
  const [taskId, setTaskId] = useState<number | null>(null), [panel, setPanel] = useState<Panel>(null);
  const [member, setMember] = useState<Member | null>(null), [editing, setEditing] = useState<GroupTask | null | undefined>();
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null), [assigned, setAssigned] = useState<number[]>([]);
  const originalAssignees = useRef<number[]>([]);
  const assignmentSnapshot = useRef<GroupTask | null>(null);
  const [name, setName] = useState(''), [description, setDescription] = useState(''), [code, setCode] = useState('');
  const [pending, setPending] = useState<PendingGroupChange[] | null>(null);
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null), [notice, setNotice] = useState(''), [lost, setLost] = useState(false);
  const safeAction = useRef<View>(null), lostNotice = useRef<View>(null);
  useEffect(() => {
    if (!lost) return;
    const frame = requestAnimationFrame(() => {
      const node = findNodeHandle(lostNotice.current);
      if (node !== null) AccessibilityInfo.setAccessibilityFocus(node);
    });
    return () => cancelAnimationFrame(frame);
  }, [lost]);
  const working = useRef(false), alive = useRef(true), currentId = useRef<number | null>(null), revision = useRef(0);
  const owner = group?.ownerUserId === userId, task = group?.tasks.find(t => t.id === taskId);
  const mine = task?.assignees.find(a => a.userId === userId);
  const disable = busy || pending === null;
  const blocked = (key: string) => disable || pending.some(item => operationConflicts(item.key, key));

  useEffect(() => {
    alive.current = true;
    AsyncStorage.getItem(storage).then(value => { if (alive.current) setPending(readPending(value)); })
      .catch(() => { if (alive.current) setError('Saved group operations could not be read. Reopen My Groups before making changes.'); });
    return () => { alive.current = false; revision.current++; };
  }, [storage]);

  function switchTarget(id: number | null) {
    if (currentId.current === id) return;
    revision.current++;
    currentId.current = id;
    setTarget(id); setGroup(null); setTaskId(null); closePanels();
  }
  function closePanels() { setPanel(null); setMember(null); setEditing(undefined); setConfirmation(null); }
  function returnToList(accessLost = false) {
    switchTarget(null);
    setGroup(null); setTaskId(null); closePanels(); setError(null); setLost(accessLost);
    if (params.custom) router.setParams({ custom: '' });
  }
  function loseAccess() {
    const id = currentId.current;
    setGroups(rows => rows && rows.filter(g => g.id !== id));
    returnToList(true);
  }
  const load = useRef<(show?: boolean) => Promise<void>>(async () => {});
  load.current = async (show = true) => {
    if (working.current || !alive.current) return;
    const id = currentId.current, run = ++revision.current;
    if (show) { setLoading(true); setError(null); }
    try {
      const value = id === null ? await api.list() : await api.read(id);
      if (!alive.current || run !== revision.current) return;
      if (Array.isArray(value)) setGroups(value); else setGroup(value);
    } catch (e) {
      if (!alive.current || run !== revision.current) return;
      if (id !== null && e instanceof AuthError && e.code === 'group_unavailable') {
        loseAccess();
        try { setGroups(await api.list()); } catch { /* Retain the last safe list. */ }
      } else if (show) setError(e instanceof Error ? e.message : 'Groups could not load.');
    } finally { if (show && alive.current) setLoading(false); }
  };
  useFocusEffect(useCallback(() => {
    const id = Number(params.custom);
    if (Number.isSafeInteger(id) && id > 0) switchTarget(id);
    void load.current();
  }, [params.custom]));
  useEffect(() => {
    if (!active || target === null) return;
    void load.current(false);
    const timer = setInterval(() => void load.current(false), 15_000);
    return () => clearInterval(timer);
  }, [active, target]);

  async function persist(items: PendingGroupChange[]) {
    await AsyncStorage.setItem(storage, JSON.stringify(items));
    if (alive.current) setPending(items);
  }
  async function mutate<T>(key: string, send: (id: string) => Promise<T>, apply: (result: T) => void) {
    if (working.current || pending === null || blocked(key)) return false;
    const original = pending, origin = currentId.current;
    working.current = true; setBusy(true); setError(null); revision.current++;
    let item: PendingGroupChange | undefined;
    try {
      item = { id: newScheduleId(), key };
      // A backend without operation receipts must not run the new management flows.
      if ((await api.status(item.id)).status !== 'unknown') throw Error('Operation ID already exists.');
      await persist([...original, item]); // If persistence fails, nothing is sent.
    } catch {
      setError('Could not prepare a status check. Check the connection and try again. Nothing was sent.');
      working.current = false; setBusy(false); return false;
    }
    try {
      let result: T;
      try { result = await send(item.id); }
      catch (e) {
        if (!uncertainGroupChange(e)) await persist(original);
        if (alive.current) {
          if (origin !== null && e instanceof AuthError && e.code === 'group_unavailable') loseAccess();
          else setError(uncertainGroupChange(e) ? 'This change is not confirmed yet. Check status before trying again.' : e instanceof Error ? e.message : 'The change could not be completed.');
        }
        return false;
      }
      await persist(original);
      if (alive.current && currentId.current === origin) apply(result);
      return true;
    } catch {
      if (alive.current) setError('The local status could not be saved. Check status before trying again.');
      return false;
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function checkStatus(item: PendingGroupChange) {
    if (working.current || pending === null) return;
    working.current = true; setBusy(true); setError(null); revision.current++;
    try {
      const result = await api.status(item.id);
      if (result.status === 'unknown') { setNotice('Still not confirmed. Check again before making a conflicting change.'); return; }
      await persist(pending.filter(p => p.id !== item.id));
      if (currentId.current !== null && result.groupId === null && item.key.split(':')[1] === String(currentId.current)) {
        const expected = item.key.startsWith('gdel:') || item.key.startsWith('gleave:');
        returnToList(!expected);
      } else if (result.groupId === currentId.current || currentId.current === null) closePanels();
      setNotice(result.groupId === null ? 'The change completed. The group is no longer accessible.' : 'Change confirmed.');
      void workspace.refresh();
    } catch { setError('Status could not be checked. Your change was not sent again.'); }
    finally { working.current = false; if (alive.current) { setBusy(false); void load.current(false); } }
  }

  function openGroup(value: CustomGroup) {
    switchTarget(value.id); setGroup(value); setTab('tasks'); setExpanded(false); setTaskId(null); setLost(false); closePanels();
  }
  function openForm(mode: 'create' | 'edit' | 'join') {
    setError(null);
    setName(mode === 'edit' ? group?.name ?? '' : ''); setDescription(mode === 'edit' ? group?.description ?? '' : ''); setCode('');
    setPanel(mode);
  }
  const formDirty = panel === 'edit' ? name !== group?.name || description !== (group?.description ?? '') :
    panel === 'create' ? !!(name || description) : panel === 'join' && !!code;
  function closeSheet() {
    if (busy) return;
    if (formDirty || panel === 'assign' && assignmentDirty) setConfirmation({
      title: 'Discard changes?', text: 'Your unsaved changes will be lost.',
      cancelLabel: 'No, keep editing', confirmLabel: 'Yes, discard changes', apply: closePanels,
    });
    else closePanels();
  }
  function confirmGroup(kind: 'leave' | 'delete' | 'remove') {
    if (!group) return;
    const id = group.id, targetMember = member;
    const key = kind === 'leave' ? 'gleave:' + id : kind === 'delete' ? 'gdel:' + id : 'mrm:' + id + ':' + targetMember?.userId;
    if (blocked(key) || (kind === 'leave' ? owner : !owner) || kind === 'remove' && (!targetMember || targetMember.role === 'Former member' || targetMember.userId === userId)) return;
    setPanel(null);
    const count = (n: number, noun: string) => n + ' ' + noun + (n === 1 ? '' : 's');
    const text = kind === 'leave' ? 'You’ll lose access to “' + group.name + '” and its tasks. Unfinished assignments will be removed. Work you’ve already completed stays credited to you. You can rejoin with the group code.' :
      kind === 'delete' ? 'Deleting “' + group.name + '” removes access for all members (' + count(group.members.length, 'member') + '), including access to its ' + count(group.tasks.length, 'task') + ', their progress, and any attachments. This can’t be undone in the app.' :
      targetMember?.name + ' will lose access and won’t be able to rejoin with the code. Their unfinished assignments will be removed. Completed work stays credited to them.';
    const [title, cancelLabel, confirmLabel] = kind === 'leave' ? ['Leave this group?', 'No, stay in group', 'Yes, leave group'] as const :
      kind === 'delete' ? ['Delete this group?', 'No, keep group', 'Yes, delete group'] as const : ['Remove this member?', 'No, keep member', 'Yes, remove member'] as const;
    setConfirmation({ title, cancelLabel, confirmLabel, text, apply: () => {
      setConfirmation(null);
      if (kind === 'remove' && targetMember) void mutate(key, op => api.removeMember(id, targetMember.userId, op), value => {
        setGroup(value); setMember(null); setNotice('Member removed.'); void workspace.refresh();
      });
      else void mutate(key, op => kind === 'leave' ? api.leave(id, op) : api.remove(id, op), value => {
        returnToList(); setGroups(value); setNotice(kind === 'leave' ? 'You left the group.' : 'Group deleted.'); void workspace.refresh();
      });
    } });
  }
  function showTaskForm(value: GroupTask | null) {
    setPanel(null);
    const initial = value ? value.assignees.filter(a => group?.members.some(m => m.userId === a.userId)).map(a => a.userId) : [userId];
    originalAssignees.current = initial;
    setAssigned(initial);
    setEditing(value);
  }
  const taskRecord: EditableTask | null = editing ? {
    title: editing.title, description: editing.description, subjectCode: null, subjectName: null,
    dueAt: editing.dueAt, dueTimeIsDefault: editing.dueTimeIsDefault, priority: editing.priority, status: 'pending',
    timeZone: zone ?? 'Asia/Manila',
  } : null;
  const activeMember = member && group?.members.find(m => m.userId === member.userId);
  const groupKey = panel === 'edit' && group ? 'gedit:' + group.id : panel === 'join' ? 'join' : 'gcreate';
  const assignmentDirty = assigned.length !== originalAssignees.current.length || assigned.some(id => !originalAssignees.current.includes(id));
  function startAssignmentEdit(value: GroupTask) {
    const initial = value.assignees.filter(a => group?.members.some(m => m.userId === a.userId)).map(a => a.userId);
    originalAssignees.current = initial;
    assignmentSnapshot.current = value;
    setAssigned(initial);
    setError(null);
    setPanel('assign');
  }
  function assignmentOptions(value?: GroupTask | null) {
    const retained = value?.assignees.filter(a => a.completedAt && !assigned.includes(a.userId)) ?? [];
    return <>
      {group?.members.map(m => <GroupMemberOption key={m.userId} name={m.name + (m.userId === userId ? ' (you)' : '')}
        appearance={m.appearance} checked={assigned.includes(m.userId)} disabled={busy}
        onPress={() => setAssigned(v => v.includes(m.userId) ? v.filter(id => id !== m.userId) : [...v, m.userId])} />)}
      {!!retained.length && <Copy variant="caption" tone="muted">{retained.map(a => a.name).join(', ')} already marked this task done.</Copy>}
    </>;
  }
  function banners(operationKey?: string) {
    return <>
      {error && <Feedback error message={error} />}
      {pending?.filter(item => operationKey === undefined || item.key === operationKey).map(item => <Surface key={item.id}>
        <Copy variant="label">{lost && item.key.includes(':') ? 'Earlier change (no longer accessible)' : 'Change not confirmed yet'}</Copy>
        <Button label="Check status" variant="secondary" disabled={busy} onPress={() => void checkStatus(item)} />
      </Surface>)}
    </>;
  }
  function row(label: string, detail: string, onPress: () => void, disabled = false) {
    return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.row, { borderColor: colors.border }]}>
      <View style={styles.grow}><Copy style={styles.rowName}>{label}</Copy>{!!detail && <Copy tone="muted" variant="caption">{detail}</Copy>}</View>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} />
    </Pressable>;
  }
  function progress(value: GroupTask, detail = false) {
    const count = value.assignees.length, done = value.assignees.filter(a => a.completedAt).length;
    if (!count) return <View style={detail ? styles.detailProgress : undefined}><Copy tone="muted">No one assigned</Copy>
      {detail && <Copy tone="muted" variant="caption">Assign members to track progress.</Copy>}</View>;
    return <View accessible accessibilityRole="progressbar" accessibilityLabel="Members done"
      accessibilityValue={{ min: 0, max: count, now: done, text: done + ' of ' + count + ' members done' }}
      style={detail ? styles.detailProgress : styles.previewProgress}>
      {detail && <View style={styles.progressSummary}><Copy style={styles.progressCount}>{done} of {count}</Copy>
        <Copy variant="caption" tone="muted">members done</Copy></View>}
      <View style={[styles.progressBar, !detail && styles.grow]}>{(count <= 10 ? Array.from({ length: count }, (_, j) => j < done ? 1 : 0) : [done / count]).map((fraction, i) =>
        <View key={i} style={[styles.track, { height: detail ? 8 : 5, backgroundColor: colors.border }]}>
          <View style={{ width: `${fraction * 100}%`, height: '100%', backgroundColor: colors.primary }} />
        </View>)}</View>
      {!detail && <Copy variant="caption" tone="muted">{done}/{count}</Copy>}
    </View>;
  }
  const list = !group && target === null;
  const floating = list && !!groups?.length || !!group && !task && tab === 'tasks';
  return <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
    <View style={styles.fill}>
    <View style={styles.header}>
      <IconButton icon="arrow-back" label={task ? 'Back to group' : group ? 'Back to My Groups' : 'Back'} disabled={busy} onPress={() => {
        if (taskId !== null) setTaskId(null);
        else if (target !== null) { returnToList(); void load.current(); }
        else router.back();
      }} />
      <View style={styles.grow}>{group && <Copy variant={task ? 'caption' : 'heading'} tone={task ? 'muted' : undefined}
        style={task ? styles.taskCrumb : styles.groupTitle} accessibilityRole={task ? undefined : 'header'}>{group.name}</Copy>}
        {group && !task && <Copy tone="muted" variant="caption">{owner ? 'Owner' : 'Member'} · {group.members.length} {group.members.length === 1 ? 'member' : 'members'}</Copy>}
      </View>
      {task ? task.canManage && <IconButton icon="ellipsis-horizontal" label="Task actions" disabled={busy} onPress={() => setPanel('task-actions')} /> :
        group ? <IconButton icon="ellipsis-horizontal" label="Group actions" disabled={busy} onPress={() => setPanel('actions')} /> :
        list && <GroupAction label="Join with code" disabled={blocked('join')} onPress={() => openForm('join')} />}
    </View>
    {list && <Copy accessibilityRole="header" style={styles.myGroups}>My Groups</Copy>}
    {group && !task && <>
      {!!group.description && <Pressable accessibilityRole="button" accessibilityLabel="Group description" accessibilityState={{ expanded }}
        onPress={() => setExpanded(v => !v)} style={styles.description}><Copy style={styles.grow} tone="muted" variant="caption"
          numberOfLines={expanded ? undefined : 1}>{group.description}</Copy>
        {group.description.length > 38 && <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} color={colors.muted} size={16} />}</Pressable>}
      <View accessibilityRole="tablist" style={[styles.tabs, { borderColor: colors.border }]}>{(['tasks', 'members'] as const).map(value => {
        const selected = tab === value, label = value === 'tasks' ? 'Tasks' : 'Members';
        const count = value === 'tasks' ? group.tasks.length : group.members.length;
        return <Pressable key={value} accessibilityRole="tab" accessibilityLabel={label + ', ' + count}
          accessibilityState={{ selected }} onPress={() => setTab(value)}
          style={[styles.tab, (fontScale > 1.5 || width < 350) && styles.wrap, { borderColor: selected ? colors.action : 'transparent' }]}>
          <Copy tone={selected ? 'action' : 'muted'} variant="label">{label}</Copy>
          <Copy tone={selected ? 'action' : 'muted'} variant="caption" style={[styles.count, { backgroundColor: colors.subtle }]}>{count}</Copy>
        </Pressable>;
      })}</View>
    </>}
    <ScrollView style={styles.grow} contentContainerStyle={[styles.content, list && !!groups?.length && styles.groupListSpacing, floating && styles.floatingClearance]} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load.current()} />}>
      {lost && <View style={[styles.accessNotice, { backgroundColor: colors.subtle }]}><View ref={lostNotice} accessible accessibilityRole="alert" accessibilityLabel="You no longer have access to this group. It is no longer in My Groups.">
        <Copy variant="label">You no longer have access to this group.</Copy><Copy tone="muted" variant="caption">It is no longer in My Groups.</Copy></View>
        <Button label="OK" variant="secondary" onPress={() => setLost(false)} /></View>}
      {!!notice && <Feedback message={notice} />}
      {banners()}
      {!group && target !== null ? <StatePanel loading={loading} title="Opening group" message="Checking your group access." action="Refresh group" onAction={() => void load.current()} /> :
        !group ? groups === null ? <StatePanel loading={loading} title="Loading groups" message="Getting your groups." action="Refresh groups" onAction={() => void load.current()} /> :
          groups.length ? groups.map(g => <View key={g.id}>
            {row(g.name, [g.role, g.taskCount === undefined ? null : g.taskCount + (g.taskCount === 1 ? ' task' : ' tasks'),
              g.waitingCount === undefined ? null : g.waitingCount ? g.waitingCount + ' waiting on you' : 'nothing waiting on you'].filter(Boolean).join(' · '),
            () => { switchTarget(g.id); setTab('tasks'); setNotice(''); setLost(false); void load.current(); }, busy)}
          </View>) : <View style={styles.empty}>
            <Copy variant="heading" accessibilityRole="header">You’re not in a group yet</Copy>
            <Copy tone="muted" style={styles.emptyCopy}>Create a group for a shared project, or join with a code from a group member.</Copy>
            <View style={styles.emptyActions}>
              <Button label="Create a group" disabled={blocked('gcreate')} onPress={() => openForm('create')} />
              <Button label="Join with code" variant="secondary" disabled={blocked('join')} onPress={() => openForm('join')} />
            </View>
          </View> :
        task ? <>
          <Copy accessibilityRole="header" style={styles.taskTitle}>{task.title}</Copy><Copy tone="muted" variant="caption">{groupDeadlineLabel(task, zone)}</Copy>
          {task.priority === 'high' && <HighPriority />}
          {!!task.description && <Copy style={styles.taskDescription}>{task.description}</Copy>}
          {progress(task, true)}
          <View style={[styles.assignmentTitle, { borderColor: colors.border }]}><Copy variant="label" accessibilityRole="header" style={styles.grow}>Assigned · {task.assignees.length}</Copy>
            {task.canManage && <GroupAction label="Edit" accessibilityLabel="Edit assigned members" disabled={blocked('tedit:' + group.id + ':' + task.id)} onPress={() => startAssignmentEdit(task)} />}</View>
          {task.assignees.map(a => {
            const current = group.members.find(m => m.userId === a.userId);
            const name = a.name + (a.userId === userId ? ' (you)' : '') + (current ? '' : ' · former member');
            return <Pressable key={a.assignmentId} accessibilityRole="button" accessibilityLabel={name + ', ' + (a.completedAt ? 'Done' : 'Not done')}
              style={[styles.row, { borderColor: colors.border }]} onPress={() => { setMember(current ?? { userId: a.userId, name: a.name, role: 'Former member' }); setPanel('member'); }}>
              <ProfileAvatar ball={current?.appearance?.profileBall ?? null} size={32} />
              <Copy variant="label" style={styles.grow}>{name}</Copy>
              <Copy variant="caption" style={[styles.status, { color: a.completedAt ? colors.urgency.green.text : colors.muted }]}>{a.completedAt ? 'Done' : 'Not done'}</Copy>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>;
          })}
          <TaskAttachments key={task.id} taskName={task.title} items={task.attachments ?? []}
            enabled={task.attachments !== undefined} blocked={blocked('att:' + group.id + ':' + task.id)} busy={busy} reduced={reduced}
            add={items => mutate('att:' + group.id + ':' + task.id, op => api.addAttachments(group.id, task.id, items, op), value => {
              setGroup(value); setNotice('Attachments added.');
            })}
            fetchAttachment={async attachmentId => {
              try { return await api.attachment(group.id, task.id, attachmentId); }
              catch (e) {
                if (alive.current && currentId.current === group.id && e instanceof AuthError && e.code === 'group_unavailable') loseAccess();
                throw e;
              }
            }}
            statusNotice={banners('att:' + group.id + ':' + task.id)} />
        </> : tab === 'members' ? <>
          <GroupActionRow label="Invite members" icon="person-add-outline" disabled={busy} onPress={() => setPanel('invite')} />
          {group.members.map(m => <Pressable key={m.userId} accessibilityRole="button" accessibilityLabel={'View ' + m.name}
            style={[styles.row, { borderColor: colors.border }]} onPress={() => { setMember(m); setPanel('member'); }}>
            <ProfileAvatar ball={m.appearance?.profileBall ?? null} size={40} />
            <View style={styles.grow}><DecoratedName name={m.name + (m.userId === userId ? ' (you)' : '')} appearance={m.appearance} />
              <Copy variant="caption" tone="muted" style={styles.memberRole}>{m.role}</Copy></View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </Pressable>)}
        </> : group.tasks.length ? groupTasks(group.tasks, userId).map(section => <View key={section.label} style={styles.section}>
          <Copy variant="label" accessibilityRole="header" tone={section.label === 'Waiting on you' ? 'action' : 'muted'}>{section.label} · {section.tasks.length}</Copy>
          {section.tasks.map(t => <Pressable key={t.id} accessibilityRole="button" style={[styles.row, { borderColor: colors.border }]} onPress={() => setTaskId(t.id)}>
            <View style={styles.grow}><Copy style={styles.rowName}>{t.title}</Copy><Copy tone="muted" variant="caption">{groupDeadlineLabel(t, zone)}</Copy>
              {t.priority === 'high' && <HighPriority />}{progress(t)}</View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </Pressable>)}
        </View>) : <View style={styles.empty}><Copy variant="heading" accessibilityRole="header">No tasks yet</Copy>
          <Copy tone="muted" style={styles.emptyCopy}>Add the first task for this group.</Copy></View>}
    </ScrollView>
    {floating && (group ? <GroupAction label="New task" floating icon="add" disabled={blocked('tcreate:' + group.id)} onPress={() => showTaskForm(null)} /> :
      <GroupAction label="New group" floating icon="add" disabled={blocked('gcreate')} onPress={() => openForm('create')} />)}
    {group && task && <View style={[styles.footer, { borderColor: colors.border }]}>
          {mine ? <Button label={mine.completedAt ? 'Undo my part' : 'Mark my part done'}
            variant={mine.completedAt ? 'secondary' : 'primary'} style={mine.completedAt ? { backgroundColor: 'transparent', borderColor: colors.action } : undefined}
            disabled={blocked('tdone:' + group.id + ':' + task.id)}
            onPress={() => void mutate('tdone:' + group.id + ':' + task.id, op => api.complete(group.id, task.id, mine.assignmentId, !mine.completedAt, op),
              value => { setGroup(value); void workspace.refresh(); })} /> :
            <Copy tone="muted">{task.assignees.length ? 'You aren’t assigned to this task.' : 'No one is assigned yet.'}</Copy>}
    </View>}
    {(panel === 'create' || panel === 'join' || panel === 'edit') && <GroupForm reduced={reduced} disabled={busy}
      title={panel === 'create' ? 'New Custom Group' : panel === 'join' ? 'Join a group' : 'Edit Custom Group'} onClose={closeSheet}
      footer={<Button label={panel === 'join' ? 'Continue' : panel === 'edit' ? 'Save changes' : 'Create group'} busy={busy} disabled={blocked(groupKey) ||
        (panel === 'join' ? !code.trim() : !name.trim()) || panel === 'edit' && (!owner || !formDirty)}
        onPress={() => {
          Keyboard.dismiss();
          void mutate(groupKey, op => panel === 'join' ? api.join(code, op) : panel === 'edit' && group ? api.rename(group.id, name, description, op) : api.create(name, description, op),
            value => { if (panel === 'edit') { setGroup(value); closePanels(); setNotice('Group updated.'); } else openGroup(value); });
        }} />}>
      {banners()}
      {panel === 'join' ? <>
        <Copy>Enter the code shared with you by a group member.</Copy>
        <Field label="Group code">
          <Input accessibilityLabel="Group code" placeholder="Enter group code" editable={!busy} value={code}
            autoCapitalize="characters" autoCorrect={false} onChangeText={setCode} />
        </Field>
        <GroupAction label="Paste from clipboard" disabled={busy} onPress={() => {
          void Clipboard.getString().then(setCode).catch(() => setError('Could not read the clipboard. You can enter the code manually.'));
        }} />
      </> : <>
        <Field label="Group name"><Input accessibilityLabel="Group name" editable={!busy} value={name} maxLength={100} onChangeText={setName} /></Field>
        <Field label="Description (optional)"><Input accessibilityLabel="Description" editable={!busy} value={description} maxLength={1000}
          multiline style={groupFormStyles.multiline} onChangeText={setDescription} /></Field>
        <Copy tone="muted" variant="caption">Members join with an invitation code.</Copy>
      </>}
    </GroupForm>}
    {panel === 'actions' && group && <GroupSheet reduced={reduced} title="Group actions" onClose={closeSheet}>
      {owner ? <><GroupActionRow label="Edit group" disabled={blocked('gedit:' + group.id)} onPress={() => openForm('edit')} />
        <GroupActionRow label="Delete group" danger disabled={blocked('gdel:' + group.id)} onPress={() => confirmGroup('delete')} /></> :
        <GroupActionRow label="Leave group" danger disabled={blocked('gleave:' + group.id)} onPress={() => confirmGroup('leave')} />}
    </GroupSheet>}
    {panel === 'invite' && group && <GroupSheet reduced={reduced} title="Invite members" onClose={closeSheet}>
      <Copy tone="muted">Share this invitation code with the people you want to invite.</Copy>
      <View style={[styles.invite, { backgroundColor: colors.subtle }]}>
        <Copy variant="caption" tone="muted">Invitation code</Copy><Copy variant="title" selectable style={styles.inviteCode}>{group.joinCode}</Copy>
      </View>
      <Button label="Copy code" onPress={() => {
        Clipboard.setString(group.joinCode);
        setNotice('Invitation code copied.');
        closePanels();
      }} />
    </GroupSheet>}
    {panel === 'member' && member && group && <Modal transparent visible animationType={reduced ? 'none' : 'fade'} onRequestClose={closeSheet}>
      <SafeAreaView style={styles.scrim}>
        <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={closeSheet} />
        <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: colors.surface }]}>
          <ScrollView bounces={false}>
            <View><ProfileBanner code={activeMember?.appearance?.banner ?? null} height={124} />
              <View style={[styles.profileClose, { backgroundColor: colors.surface }]}>
                <IconButton icon="close" label="Close profile" onPress={closeSheet} />
              </View>
            </View>
            <View style={styles.profileBody}>
              <View style={[styles.profileAvatar, { backgroundColor: colors.surface }]}>
                <ProfileAvatar ball={activeMember?.appearance?.profileBall ?? null} size={66} />
              </View>
              <DecoratedName large centered name={member.name} appearance={activeMember?.appearance} />
              <Copy tone="muted">{activeMember?.role ?? 'Former member'}</Copy>
              {canRemoveMember(group.ownerUserId, userId, member.userId, !!activeMember) && <Pressable accessibilityRole="button"
                disabled={blocked('mrm:' + group.id + ':' + member.userId)} accessibilityState={{ disabled: blocked('mrm:' + group.id + ':' + member.userId) }}
                style={[styles.danger, styles.profileRemove, { borderColor: colors.error }]} onPress={() => confirmGroup('remove')}>
                <Copy tone="error" variant="label" style={styles.dialogLabel}>Remove from group</Copy>
              </Pressable>}
            </View>
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>}
    {panel === 'task-actions' && task?.canManage && group && <GroupSheet reduced={reduced} title="Task actions" onClose={closeSheet}>
      <GroupActionRow label="Edit task" disabled={blocked('tedit:' + group.id + ':' + task.id)} onPress={() => showTaskForm(task)} />
      <GroupActionRow label="Delete task" danger disabled={blocked('tdel:' + group.id + ':' + task.id)} onPress={() => {
        setPanel(null); setConfirmation({ title: 'Delete this task?', cancelLabel: 'No, keep task', confirmLabel: 'Yes, delete task',
          text: 'This removes the shared task and its progress. Private tasks are unaffected.', apply: () => {
          setConfirmation(null);
          void mutate('tdel:' + group.id + ':' + task.id, op => api.deleteTask(group.id, task, op), value => {
            setGroup(value); setTaskId(null); void workspace.refresh();
          });
        } });
      }} />
    </GroupSheet>}
    {panel === 'assign' && task?.canManage && group && assignmentSnapshot.current?.id === task.id && <GroupSheet reduced={reduced} title="Assigned members" onClose={closeSheet}>
      {banners()}
      <Copy variant="caption" tone="muted" accessibilityLiveRegion="polite">{assigned.length} selected</Copy>
      {assignmentOptions(task)}
      <Button label="Save changes" busy={busy} disabled={!assignmentDirty || !assigned.length || blocked('tedit:' + group.id + ':' + task.id)}
        onPress={() => {
          const original = assignmentSnapshot.current;
          if (!original || original.id !== task.id) return;
          void mutate('tedit:' + group.id + ':' + task.id, op => api.saveTask(group.id, task.id, {
            title: original.title, description: original.description ?? '', dueAt: original.dueAt, dueTimeIsDefault: original.dueTimeIsDefault,
            priority: original.priority, version: original.version, assigneeUserIds: [...assigned],
          }, op), value => { setGroup(value); setPanel(null); void workspace.refresh(); });
        }} />
      <Button label="Cancel" variant="secondary" disabled={busy} onPress={closeSheet} />
    </GroupSheet>}
    {editing !== undefined && group && <GroupTaskForm task={taskRecord} busy={busy} timeZone={zone} reduced={reduced}
      submissionBlocked={blocked(editing ? 'tedit:' + group.id + ':' + editing.id : 'tcreate:' + group.id)}
      selectionCount={assigned.length} selectionDirty={assignmentDirty} members={assignmentOptions(editing)}
      feedback={banners()}
      onClose={input => {
        const original = taskRecord ? taskToInput(taskRecord) : emptyTaskInput();
        if (JSON.stringify(input) !== JSON.stringify(original) || assignmentDirty) setConfirmation({
          title: 'Discard changes?', text: 'Your unsaved task changes will be lost.', cancelLabel: 'No, keep editing', confirmLabel: 'Yes, discard changes', apply: closePanels,
        });
        else setEditing(undefined);
      }}
      onSave={async input => {
        const dueAt = input.dueDate ? deadlineUtc(input.dueDate, input.dueTime, zone) : null;
        if (input.dueDate && !dueAt || !assigned.length) { setError('Check the deadline and choose at least one current member.'); return false; }
        const key = editing ? 'tedit:' + group.id + ':' + editing.id : 'tcreate:' + group.id;
        const payload = { title: input.title, description: input.description, dueAt, dueTimeIsDefault: dueAt !== null && input.dueTime === null,
          priority: input.priority, assigneeUserIds: [...assigned], version: editing?.version ?? 0 };
        return mutate(key, op => api.saveTask(group.id, editing?.id ?? null, payload, op),
          value => { setGroup(value); setEditing(undefined); void workspace.refresh(); });
      }} />}
    {confirmation && <Modal transparent animationType="none" visible onRequestClose={() => setConfirmation(null)} onShow={() => {
      const node = findNodeHandle(safeAction.current);
      if (node !== null) AccessibilityInfo.setAccessibilityFocus(node);
    }}>
      <SafeAreaView style={styles.scrim}><View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: colors.surface }]}>
        <ScrollView contentContainerStyle={styles.dialogContent}><Copy variant="heading" accessibilityRole="header">{confirmation.title}</Copy>
          <Copy tone="muted">{confirmation.text}</Copy><Pressable ref={safeAction} accessibilityRole="button" onPress={() => setConfirmation(null)}
            style={[styles.danger, { backgroundColor: colors.primary, borderColor: colors.primary }]}>
            <Copy variant="label" style={[styles.dialogLabel, { color: colors.onPrimary }]}>{confirmation.cancelLabel}</Copy></Pressable>
          <Pressable accessibilityRole="button" onPress={confirmation.apply}
            style={[styles.danger, { backgroundColor: colors.dark ? '#B91C1C' : colors.error, borderColor: 'transparent' }]}>
            <Copy variant="label" style={[styles.dialogLabel, { color: '#FFFFFF' }]}>{confirmation.confirmLabel}</Copy></Pressable>
        </ScrollView>
      </View></SafeAreaView>
    </Modal>}
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 }, grow: { flex: 1, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 12 },
  myGroups: { fontSize: 28, lineHeight: 36, fontWeight: '800', marginHorizontal: 20, marginTop: 6 },
  groupTitle: { fontSize: 22, lineHeight: 27, fontWeight: '800' },
  taskCrumb: { fontWeight: '600' },
  tabs: { flexDirection: 'row', paddingHorizontal: 20, marginTop: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minWidth: 0, minHeight: 48, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 6, borderBottomWidth: 3, paddingVertical: 4 },
  wrap: { flexWrap: 'wrap' },
  count: { borderRadius: 10, paddingHorizontal: 7, fontWeight: '600', textAlign: 'center' },
  content: { paddingHorizontal: 20, paddingTop: 8, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 24 },
  groupListSpacing: { paddingTop: 20 },
  floatingClearance: { paddingBottom: 102 },
  section: { paddingTop: 12 },
  description: { minHeight: 48, paddingStart: 68, paddingEnd: 20, paddingVertical: 8, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  empty: { alignItems: 'flex-start', gap: 6, paddingTop: 32 },
  emptyCopy: { maxWidth: 300, fontSize: 15, lineHeight: 23 },
  emptyActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  accessNotice: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 14, gap: 8, marginBottom: 8 },
  row: { minHeight: 56, paddingVertical: 8, flexDirection: 'row', gap: 8, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  rowName: { fontSize: 17, lineHeight: 23, fontWeight: '700' },
  memberRole: { marginStart: 10 },
  taskTitle: { fontSize: 26, lineHeight: 30, fontWeight: '800', marginBottom: 6 },
  taskDescription: { marginTop: 12, fontSize: 15, lineHeight: 23 },
  detailProgress: { gap: 6, marginTop: 28 },
  progressSummary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 6 },
  progressCount: { fontSize: 26, lineHeight: 31, fontWeight: '800', fontVariant: ['tabular-nums'] },
  previewProgress: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  progressBar: { flexDirection: 'row', gap: 3 },
  track: { flex: 1, borderRadius: 4, overflow: 'hidden' },
  assignmentTitle: { minHeight: 48, flexDirection: 'row', alignItems: 'center', marginTop: 20, borderBottomWidth: StyleSheet.hairlineWidth },
  status: { maxWidth: '33%', textAlign: 'right', fontWeight: '700' },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 20, paddingVertical: 12 },
  invite: { alignItems: 'center', padding: 16, borderRadius: 12, gap: 6 },
  inviteCode: { fontVariant: ['tabular-nums'], letterSpacing: 2, textAlign: 'center' },
  scrim: { flex: 1, padding: 24, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(8,12,28,.55)' },
  dialog: { borderRadius: 20, maxHeight: '90%', width: '100%', maxWidth: 400, overflow: 'hidden' },
  dialogContent: { padding: 20, gap: 10 },
  dialogLabel: { textAlign: 'center' },
  danger: { minHeight: 48, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center', padding: 10 },
  profileClose: { position: 'absolute', right: 8, top: 8, borderRadius: 24 },
  profileBody: { paddingHorizontal: 20, paddingBottom: 24, alignItems: 'center' },
  profileAvatar: { marginTop: -43, borderRadius: 44, marginBottom: 5 },
  profileRemove: { marginTop: 16, alignSelf: 'stretch' },
});

