import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { dateKey, DEMO_TIME_ZONE } from '../../lib/calendar-time';
import { timeLabel, weekdays } from '../schedule/model';
import { useAppTheme } from '../../theme/presentation';
import { Button, Card, Check, Copy, GroupsPage, GroupsStatus, Line, Progress } from './groups-ui';
import { useGroups, useRefreshGroups } from './groups-provider';
import { demoGroupsRepository as repository } from './demo-storage';
import { publicSubject, safeLink } from './model';

export function SubjectScreen() {
  const { state, busy, act, now } = useGroups(), params = useLocalSearchParams<{ sectionId: string; subjectId: string }>(), theme = useAppTheme(); useRefreshGroups();
  const [tab, setTab] = useState<'Tasks' | 'Class Schedule' | 'Meet' | 'Materials'>('Tasks'), [linkError, setLinkError] = useState<string | null>(null);
  let subject: ReturnType<typeof publicSubject> | null = null;
  if (state) { try { subject = publicSubject(state, params.sectionId, params.subjectId); } catch {} }
  async function open(url: string | null) {
    const safe = safeLink(url); setLinkError(null);
    if (!safe) { setLinkError('This link is unavailable or invalid.'); return; }
    try { await Linking.openURL(safe); } catch { setLinkError('This link could not be opened. Please try again later.'); }
  }
  return <GroupsPage title={subject?.code ?? 'Subject'}><GroupsStatus />
    {state && !subject && <Copy alert>This subject is not available in your selections.</Copy>}
    {subject && <>
      <Card title={subject.name}><Copy>Selected subject · Self-reported class progress, not official submissions or grades.</Copy><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{(['Tasks', 'Class Schedule', 'Meet', 'Materials'] as const).map(name => <Pressable key={name} accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: tab === name }} onPress={() => setTab(name)} style={{ padding: 12, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: tab === name ? theme.primary : theme.surface }}><Text style={{ color: tab === name ? theme.onPrimary : theme.text, fontWeight: '700' }}>{name}</Text></Pressable>)}</View></Card>
      {tab === 'Tasks' && <>
        <Copy>Only your checkmarks can change. Other students’ completion identities are private. No points, streak credit, sync or sounds are awarded here.</Copy>
        {subject.tasks.length === 0 && <Card title="No assignments yet"><Copy>This section has no posted assignments. Content management is deferred.</Copy></Card>}
        {subject.tasks.map(task => {
          const due = dateKey(new Date(task.dueAt)), today = dateKey(now);
          const tomorrow = dateKey(new Date(now.getTime() + 86400000));
          const dot = task.checked ? '#63748B' : due <= today ? '#C51E30' : due === tomorrow ? '#FFD43B' : '#008A3B';
          return <Card key={task.id} title={task.title}><Copy>{task.description}</Copy><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot }} /><Copy>Due {new Intl.DateTimeFormat('en-US', { timeZone: DEMO_TIME_ZONE, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(task.dueAt))}</Copy></View>
            <Check label={`My completion: ${task.title}`} checked={task.checked} disabled={busy} onChange={checked => { void act(() => repository.setCompleted(params.sectionId, params.subjectId, task.id, checked)).catch(() => {}); }} />
            <Progress fraction={task.eligibleCount ? task.completedCount / task.eligibleCount : 0} label={`${task.completedCount} of ${task.eligibleCount} selected-subject members completed (aggregate)`} />
          </Card>;
        })}
      </>}
      {tab === 'Class Schedule' && <>{subject.meetings.length === 0 && <Card title="No weekly meetings"><Copy>No weekly meetings were added for this subject.</Copy></Card>}{subject.meetings.map(m => <Card key={m.id} title={weekdays.find(d => d.value === m.day)?.name ?? 'Meeting'}><Line label="Time" value={`${timeLabel(m.start)} – ${timeLabel(m.end)}`} /><Line label="Building" value={m.building || 'Not specified'} /><Line label="Room" value={m.room || 'Not specified'} /><Copy>Read-only section meeting. Not added to your personal Schedule.</Copy></Card>)}</>}
      {tab === 'Meet' && <Card title="Meet"><Copy>{subject.meetUrl ? 'Sample link opens Google Meet’s home page, not a scheduled class or a real meeting invitation.' : 'No Meet link is available.'}</Copy>{subject.meetUrl && <Button label="Open sample Meet link" disabled={!safeLink(subject.meetUrl)} onPress={() => { void open(subject.meetUrl); }} />}{subject.meetUrl && !safeLink(subject.meetUrl) && <Copy alert>This link is invalid and cannot be opened.</Copy>}</Card>}
      {tab === 'Materials' && <>{!subject.materials.length && <Card title="No materials yet"><Copy>No resource links are available. File uploads are not part of this demo.</Copy></Card>}{subject.materials.map(resource => <Card key={resource.id} title={resource.title}><Copy>Opens an external sample reference. No files are uploaded to LearnDO.</Copy><Button label="Open resource link" disabled={!safeLink(resource.url)} onPress={() => { void open(resource.url); }} />{!safeLink(resource.url) && <Copy alert>This resource link is invalid and cannot be opened.</Copy>}</Card>)}</>}
      {linkError && <Copy alert>{linkError}</Copy>}
    </>}
  </GroupsPage>;
}
