import { useState } from 'react';
import { Alert, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useRouter } from 'expo-router';
import { dateKey, deadlineUtc, timeKey, DEMO_TIME_ZONE } from '../../lib/calendar-time';
import { timeLabel, weekdays } from '../schedule/model';
import { Button, Card, Check, Copy, Field, GroupsPage, GroupsStatus } from './groups-ui';
import { useGroups } from './groups-provider';
import { demoGroupsRepository as repository } from './demo-storage';
import type { CreateInput, SubjectDraft } from './model';
import { SubjectConflictError, validateCreate } from './model';

let draftSequence = 0;
const draftKey = () => `draft-${++draftSequence}`;
const blankSubject = (): SubjectDraft => ({ key: draftKey(), code: '', name: '', selected: true, meetings: [] });
export function CreateSectionScreen() {
  const { state, busy, act } = useGroups(), router = useRouter();
  const [input, setInput] = useState<CreateInput>(() => ({ name: '', year: dateKey(new Date()).slice(0, 4), capacity: '40', subjects: [blankSubject()] }));
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ subject: string; meeting: string; field: 'start' | 'end' } | null>(null);
  const changeSubject = (key: string, update: (subject: SubjectDraft) => SubjectDraft) => { setError(null); setInput(old => ({ ...old, subjects: old.subjects.map(s => s.key === key ? update(s) : s) })); };
  const meeting = input.subjects.find(s => s.key === picker?.subject)?.meetings.find(m => m.key === picker?.meeting);
  async function create() {
    try { validateCreate(input); const saved = await act(() => repository.create(input)); if (saved) router.replace('/groups'); }
    catch (e) {
      if (e instanceof SubjectConflictError) Alert.alert('Keep your existing subjects?', e.conflicts.map(c => `${c.code} is already selected in ${c.sectionName}.`).join('\n') + '\nKeep Existing unselects these subjects for you in this form; they remain offered by the new section. Review again before creating.', [
        { text: 'Cancel creation', style: 'cancel', onPress: () => router.back() }, { text: 'Keep Existing', onPress: () => { setInput(old => ({ ...old, subjects: old.subjects.map(s => e.conflicts.some(c => c.subjectId === s.key) ? { ...s, selected: false } : s) })); setError('Review your selections again. You must still choose at least one nonconflicting subject.'); } },
      ]);
      else setError(e instanceof Error ? e.message : 'Your section could not be saved.');
    }
  }
  return <GroupsPage title="Create Section" form><GroupsStatus /><Card title="Section details">
    <Field label="Section name (up to 100 characters)" value={input.name} disabled={busy} onChange={name => setInput(old => ({ ...old, name }))} />
    <Field label="School year starts (e.g. 2026)" numeric value={input.year} disabled={busy} onChange={year => setInput(old => ({ ...old, year }))} />
    <Copy>{/^\d{4}$/.test(input.year) ? `${input.year}–${Number(input.year) + 1}` : 'Enter the starting year.'} · First Semester only for this milestone.</Copy>
    <Field label="Expected capacity, including you" numeric value={input.capacity} disabled={busy} onChange={capacity => setInput(old => ({ ...old, capacity }))} />
    <Copy>You become President and use one place. Choose which offered subjects you personally take.</Copy>
  </Card>
    {input.subjects.map((s, index) => <Card key={s.key} title={`First Semester · Subject ${index + 1}`}>
      <Field label={`Subject ${index + 1} code (up to 20 characters)`} value={s.code} disabled={busy} onChange={code => changeSubject(s.key, old => ({ ...old, code }))} />
      <Field label={`Subject ${index + 1} name (up to 150 characters)`} value={s.name} disabled={busy} onChange={name => changeSubject(s.key, old => ({ ...old, name }))} />
      <Check label={`I take subject ${index + 1}`} checked={s.selected} disabled={busy} onChange={selected => changeSubject(s.key, old => ({ ...old, selected }))} />
      <Copy>Weekly meetings are optional in this demo. Multiple occurrences are kept separately. Overlap handling and post-setup editing are not implemented.</Copy>
      {s.meetings.map((m, mi) => <Card key={m.key} title={`Meeting ${mi + 1}`}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{weekdays.map(day => <Check key={day.value} label={day.short} checked={m.day === day.value} disabled={busy} onChange={() => changeSubject(s.key, old => ({ ...old, meetings: old.meetings.map(item => item.key === m.key ? { ...item, day: day.value } : item) }))} />)}</View>
        <Button label={`Start: ${timeLabel(m.start)}`} disabled={busy} onPress={() => setPicker({ subject: s.key, meeting: m.key, field: 'start' })} />
        <Button label={`End: ${timeLabel(m.end)}`} disabled={busy} onPress={() => setPicker({ subject: s.key, meeting: m.key, field: 'end' })} />
        <Field label={`Subject ${index + 1}, meeting ${mi + 1} building (optional)`} value={m.building} disabled={busy} onChange={building => changeSubject(s.key, old => ({ ...old, meetings: old.meetings.map(item => item.key === m.key ? { ...item, building } : item) }))} />
        <Field label={`Subject ${index + 1}, meeting ${mi + 1} room (optional)`} value={m.room} disabled={busy} onChange={room => changeSubject(s.key, old => ({ ...old, meetings: old.meetings.map(item => item.key === m.key ? { ...item, room } : item) }))} />
        <Button label={`Remove meeting ${mi + 1}`} disabled={busy} onPress={() => changeSubject(s.key, old => ({ ...old, meetings: old.meetings.filter(item => item.key !== m.key) }))} />
      </Card>)}
      <Button label={`Add Another Schedule for subject ${index + 1}`} disabled={busy} onPress={() => changeSubject(s.key, old => ({ ...old, meetings: [...old.meetings, { key: draftKey(), day: 1, start: '09:00', end: '10:00', building: '', room: '' }] }))} />
      {input.subjects.length > 1 && <Button label={`Remove subject ${index + 1}`} disabled={busy} onPress={() => setInput(old => ({ ...old, subjects: old.subjects.filter(item => item.key !== s.key) }))} />}
    </Card>)}
    <Button label="Add Another Subject" disabled={busy} onPress={() => setInput(old => ({ ...old, subjects: [...old.subjects, blankSubject()] }))} />
    {error && <Copy alert>{error}</Copy>}
    <Button label={busy ? 'Saving section…' : 'Create local section'} disabled={!state || busy} onPress={() => { void create(); }} />
    <Copy>New sections start without assignments or resource links. Adding content and advanced management come later.</Copy>
    {picker && meeting && <DateTimePicker value={new Date(deadlineUtc(dateKey(new Date()), meeting[picker.field])!)} mode="time" timeZoneName={DEMO_TIME_ZONE} display="default" onChange={(event, date) => {
      const selected = picker; setPicker(null); if (event.type === 'set' && date) changeSubject(selected.subject, old => ({ ...old, meetings: old.meetings.map(m => m.key === selected.meeting ? { ...m, [selected.field]: timeKey(date) } : m) }));
    }} />}
  </GroupsPage>;
}
