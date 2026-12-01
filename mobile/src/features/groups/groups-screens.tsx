import { Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePreferences } from '../profile/preferences-provider';
import { Button, Card, Copy, GroupsPage, GroupsStatus, Line, Progress } from './groups-ui';
import { useGroups, useRefreshGroups } from './groups-provider';
import { demoGroupsRepository as repository } from './demo-storage';
import { LOCAL_USER, roster, publicSubject, sectionForMember, selectedSubjects, weeklyProgress } from './model';
import { DEMO_TIME_ZONE } from '../../lib/calendar-time';
import type { Section } from './model';

export function MySectionsScreen() {
  const { state, busy, act } = useGroups(), router = useRouter(); useRefreshGroups();
  const sections = state?.sections.filter(s => s.members.some(m => m.userId === LOCAL_USER)) ?? [];
  function restore() {
    Alert.alert('Restore Sample Groups Data?', 'This replaces ALL local Groups changes, including sections you created, joins and checkmarks, with the two sample sections. Tasks, Schedule, Focus, Shop, Demo Points, purchases, Profile and Settings stay unchanged.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Replace Groups only', style: 'destructive', onPress: () => { void act(() => repository.restoreSamples(true)).catch(() => {}); } },
    ]);
  }
  return <GroupsPage title="My Sections"><GroupsStatus />
    <Button label="Create Section" disabled={!state || busy} onPress={() => router.push('/groups/create')} /><Button label="Join Section" disabled={!state || busy} onPress={() => router.push('/groups/join')} />
    {state && sections.length === 0 && <Card title="No joined sections"><Copy>Create a section or enter one of this phone’s local codes to join.</Copy></Card>}
    {sections.map(s => <Card key={s.id} title={s.name}><Line label="School year" value={`${s.year}–${s.year + 1}`} /><Line label="Your role" value={s.members.find(m => m.userId === LOCAL_USER)!.role} /><Line label="Members / capacity" value={`${s.members.length} / ${s.capacity}`} /><Button label={`Open ${s.name}`} onPress={() => router.push({ pathname: '/groups/[sectionId]', params: { sectionId: s.id } })} /></Card>)}
    <Card title="Try the two sample roles"><Copy>You are President in I-ACSAD and Member in I-ECSAD initially. There is no global role switch. After leaving the sample Member section, you can join it again with LRNEC02. Local codes work only on this phone.</Copy><Copy>Sample codes: I-ACSAD — LRNAC01 · I-ECSAD — LRNEC02. Other phones will not see these changes.</Copy><Copy>Advanced management, overflow requests and personal Tasks/Schedule sync are deferred to 62-B or later. Local demo restrictions are not real account security.</Copy></Card>
    <Button label="Restore Sample Groups Data" disabled={busy} onPress={restore} />
  </GroupsPage>;
}
export function SectionScreen() {
  const { state, busy, act, now } = useGroups(), router = useRouter(), params = useLocalSearchParams<{ sectionId: string }>(); useRefreshGroups();
  let section: Section | null = null;
  if (state) { try { section = sectionForMember(state, params.sectionId); } catch {} }
  const me = section?.members.find(m => m.userId === LOCAL_USER);
  const week = section ? weeklyProgress(section, now) : null;
  function leave() {
    if (!section) return;
    const id = section.id;
    Alert.alert('Leave this local section?', 'You lose access to its subjects and your current checkmarks are cleared. Other sections and personal data stay unchanged. This is a local demo action; nobody is notified.', [
      { text: 'Stay', style: 'cancel' }, { text: 'Leave Section', style: 'destructive', onPress: () => { void act(() => repository.leave(id)).then(saved => { if (saved) router.replace('/groups'); }).catch(() => {}); } },
    ]);
  }
  return <GroupsPage title={section?.name ?? 'Section'}><GroupsStatus />
    {state && !section && <Copy alert>This section is not available. Join it first.</Copy>}
    {section && me && <>
      <Card title="Section hub"><Line label="School year" value={`${section.year}–${section.year + 1}`} /><Line label="Semester" value={section.semester === 1 ? 'First Semester' : 'Second Semester'} /><Line label="Your role" value={me.role} /><Line label="Members / capacity" value={`${section.members.length} / ${section.capacity}`} />{me.role === 'President' && <Line label="Local demo join code" value={section.code} />}<Button label="View Members" onPress={() => router.push({ pathname: '/groups/[sectionId]/members', params: { sectionId: section.id } })} /></Card>
      {week && <Card title="This week · Provisional"><Copy>{week.paused ? `Paused: ${week.reason}.` : week.reason + '.'}</Copy><Line label="Eligible members" value={week.eligible} /><Line label="50% rounded-up target" value={week.target} />{!week.paused && <Progress fraction={week.fraction} label={`${week.participants} of ${week.target} target participants so far`} />}<Copy>Aggregate sample progress only. One member counts once. Nothing here finalizes a streak, awards rewards or changes Demo Points.</Copy></Card>}
      <Card title="My Subjects"><Copy>Only the subjects you selected appear here. Group checkmarks do not change personal Tasks, Schedule, rewards or sounds.</Copy>{selectedSubjects(section).map(subject => <Card key={subject.id} title={`${subject.code} · ${subject.name}`}><Copy>{section!.tasks.filter(t => t.subjectId === subject.id && !t.deletedAt).length} assignments · {subject.meetings.length} weekly meetings</Copy>{publicSubject(state!, section!.id, subject.id).tasks.slice(0, 2).map(task => <Copy key={task.id}>{task.title} · Due {new Intl.DateTimeFormat('en-US', { timeZone: DEMO_TIME_ZONE, month: 'short', day: 'numeric' }).format(new Date(task.dueAt))}</Copy>)}<Button label={`Open ${subject.code}`} onPress={() => router.push({ pathname: '/groups/[sectionId]/subject/[subjectId]', params: { sectionId: section!.id, subjectId: subject.id } })} /></Card>)}</Card>
      {me.role === 'President' ? <Card title="President’s section"><Copy>You cannot leave through a Member leave action. Ownership transfer, deletion and advanced management are deferred.</Copy></Card> : <Button label="Leave Section" disabled={busy} onPress={leave} />}
    </>}
  </GroupsPage>;
}
export function MembersScreen() {
  const { state } = useGroups(), params = useLocalSearchParams<{ sectionId: string }>(), prefs = usePreferences(); useRefreshGroups();
  let members: ReturnType<typeof roster> | null = null;
  if (state) { try { members = roster(state, params.sectionId, prefs.state?.profile.fullName ?? 'You (local demo)'); } catch {} }
  return <GroupsPage title="Members"><GroupsStatus /><Card title="Names and roles only"><Copy>No classmates’ subject selections, checkmarks, tasks, points, emails or student IDs are shown. Other students here are samples.</Copy>{members ? members.map((m, i) => <Line key={i} label={m.name} value={m.role} />) : state && <Copy alert>This member list is not available.</Copy>}</Card></GroupsPage>;
}
