import { useState } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Card, Check, Copy, Field, GroupsPage, GroupsStatus, Line } from './groups-ui';
import { useGroups, useRefreshGroups } from './groups-provider';
import { demoGroupsRepository as repository } from './demo-storage';
import { LOCAL_USER, normalizeCode, SubjectConflictError } from './model';

export function JoinSectionScreen() {
  const { state, busy, act } = useGroups(), router = useRouter(); useRefreshGroups();
  const [code, setCode] = useState(''), [openedCode, setOpenedCode] = useState<string | null>(null), [selected, setSelected] = useState<string[]>([]), [error, setError] = useState<string | null>(null);
  const section = state?.sections.find(s => normalizeCode(s.code) === openedCode);
  const member = section?.members.some(m => m.userId === LOCAL_USER);
  const full = section ? section.members.length >= section.capacity : false;
  function inspect() {
    if (!state?.sections.some(s => normalizeCode(s.code) === normalizeCode(code))) { setError('This local demo code is not available.'); setOpenedCode(null); return; }
    setOpenedCode(normalizeCode(code)); setSelected([]); setError(null);
  }
  async function join() {
    if (!section) return;
    try { const saved = await act(() => repository.join(section.code, selected)); if (saved) router.replace({ pathname: '/groups/[sectionId]', params: { sectionId: section.id } }); }
    catch (e) {
      if (e instanceof SubjectConflictError) Alert.alert('Keep your existing subjects?', e.conflicts.map(c => `${c.code} is already selected in ${c.sectionName}.`).join('\n') + '\nKeep Existing removes these subjects from this join form. It does not move or change the source selection. Review the remaining choices before joining.', [
        { text: 'Cancel join', style: 'cancel', onPress: () => router.back() }, { text: 'Keep Existing', onPress: () => { setSelected(list => list.filter(id => !e.conflicts.some(c => c.subjectId === id))); setError('Conflicting choices removed from this form only. Select at least one remaining subject, then review again.'); } },
      ]);
      else setError(e instanceof Error ? e.message : 'Joining could not be saved.');
    }
  }
  return <GroupsPage title="Join Section" form><GroupsStatus /><Card title="Enter a local code"><Field label="Local demo join code" value={code} disabled={busy} onChange={value => { setCode(value); setOpenedCode(null); setSelected([]); setError(null); }} /><Button label="Find Section" disabled={!state || busy} onPress={inspect} /><Copy>Only codes already saved on this phone work. Sample Member section: LRNEC02.</Copy></Card>
    {error && <Copy alert>{error}</Copy>}
    {section && <Card title={section.name}><Line label="School year / semester" value={`${section.year}–${section.year + 1} · Semester ${section.semester}`} /><Line label="Members / capacity" value={`${section.members.length} / ${section.capacity}`} />
      {member ? <Copy>You already belong to this section. Open it from My Sections.</Copy> : full ? <Copy>This section is full. Overflow requests are deferred to 62-B. No request is sent and nobody is joined.</Copy> : <>
        <Copy>Select at least one subject you actually take. Content becomes available only after joining.</Copy>
        {section.subjects.map(subject => <Check key={subject.id} label={`${subject.code} · ${subject.name}`} checked={selected.includes(subject.id)} disabled={busy} onChange={checked => setSelected(list => checked ? [...list, subject.id] : list.filter(id => id !== subject.id))} />)}
        <Button label="Review and Join" disabled={busy || !selected.length} onPress={() => Alert.alert('Confirm your subject choices', 'You will join immediately if a place remains and the choices are valid. Selected subjects:\n' + section.subjects.filter(s => selected.includes(s.id)).map(s => `${s.code} · ${s.name}`).join('\n') + '\nExisting selections in other sections will not be replaced.', [{ text: 'Keep reviewing', style: 'cancel' }, { text: 'Join locally', onPress: () => { void join(); } }])} />
      </>}
    </Card>}
  </GroupsPage>;
}
