import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Copy, Feedback, StatePanel, useUiColors } from '../../components/ui';
import { useAuth } from '../auth/provider';
import { PersonalClassForm } from '../schedule/personal-form';
import { usePersonalSchedule } from '../schedule/use-personal-schedule';
import { ScheduleConfirmation } from '../schedule/confirmation';
import { newScheduleId } from '../schedule/schedule-id';
import type { PersonalSubject, PersonalMeeting, ScheduleOperation } from '../schedule/personal-api';
import { classesForDay, dayForDate, timeLabel, weekdays } from '../schedule/model';
import type { ScheduleDay } from '../schedule/model';
import { scheduleFingerprint } from '../schedule/foundation';
import { ScheduleDetails, ScheduleList, ScheduleTimetable, WeekdaySelector } from '../schedule/foundation-ui';
import { useStudentFeatures } from './provider';
import { ScheduleAction, ScheduleActionRow, ScheduleOverlay, scheduleVisual } from '../schedule/visual-ui';

export function StudentScheduleScreen() {
  const { schedule: { data, busy, error, notice, refresh, change } } = useStudentFeatures(), { state } = useAuth(), router = useRouter(), colors = useUiColors();
  const [day, setDay] = useState<ScheduleDay>(() => (dayForDate(new Date(), state.user?.timeZoneId) || 1) as ScheduleDay);
  const [details, setDetails] = useState<string | null>(null), [adding, setAdding] = useState(false), [list, setList] = useState(false);
  const offsets = useRef<Record<string, number>>({});
  const [scrollReset, resetScroll] = useState(0);
  const personal = usePersonalSchedule(String(state.user?.id ?? 'unavailable'));
  const [form,setForm]=useState<{mode:'createSubject'|'addMeeting'|'editSubject'|'editMeeting';subject?:PersonalSubject;meeting?:PersonalMeeting}|null>(null);
  const [actions,setActions]=useState<'edit'|'manage'|null>(null),[deletion,setDeletion]=useState<ScheduleOperation|null>(null),[reconcileError,setReconcileError]=useState('');

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  const shown = classesForDay(data?.classes ?? [], day), dayName = weekdays.find(d => d.value === day)?.name ?? 'Monday';
  const disabled = !data || busy || !!error || personal.blocked, selected = data?.classes.find(m => m.id === details);
  const key = [scrollReset, day, scheduleFingerprint(data?.classes ?? [])].join(':');
  const subject=selected?.source!=='section'?personal.subjects.find(s=>s.meetings.some(m=>m.id===selected?.id)):undefined;
  const meeting=subject?.meetings.find(m=>m.id===selected?.id);
  async function save(input:ScheduleOperation){const result=await personal.submit(input);if(result)void refresh();return result;}
  function requestDelete(whole:boolean){if(!subject||!meeting)return;setActions(null);setDeletion({operationId:newScheduleId(),kind:whole?'deleteSubject':'deleteMeeting',subjectId:subject.id,meetingId:whole?null:Number(meeting.id),expectedSubjectVersion:subject.version,expectedMeetingVersion:whole?null:meeting.version,subject:null,meetings:null});}
  const others = (subject?.meetings ?? []).flatMap(m => {
    const linked = data?.classes.find(entry => entry.id === m.id && entry.source !== 'section');
    return linked && linked.id !== selected?.id ? [linked] : [];
  });
  const linkedCount = subject?.meetings.length ?? 0;
  const count = linkedCount + (linkedCount === 1 ? ' linked meeting' : ' linked meetings');
  const blocked = disabled || !subject || !meeting;
  const closeDetails = () => { setActions(null); setDetails(null); };
  const openForm = (mode: 'editMeeting' | 'editSubject' | 'addMeeting') => {
    if (blocked) return;
    setActions(null);
    setForm({ mode, subject, meeting: mode === 'editMeeting' ? meeting : undefined });
  };
  const formView = form && <PersonalClassForm key={form.mode + ':' + (form.subject?.id ?? 'new') + ':' + (form.meeting?.id ?? '')}
    {...form} day={day} busy={personal.pending?.state === 'saving' || personal.blocked} onClose={() => setForm(null)} onSave={save} />;
  return <SafeAreaView edges={['top', 'left', 'right']} style={[styles.page, { backgroundColor: colors.background }]}>
    <View style={styles.heading}>
      <Copy accessibilityRole="header" style={[scheduleVisual.heading, styles.headingText]}>Schedule</Copy>
    </View>
    <WeekdaySelector day={day} onChange={next => { if (next === day) return; offsets.current = {}; setDay(next); }} />
    <View style={styles.toolbar}>
      <View style={styles.dayTitle}><Copy style={scheduleVisual.sectionTitle}>{dayName}</Copy>
        {data && !error && <Copy style={scheduleVisual.secondary} tone="muted">{shown.length ? shown.length + (shown.length === 1 ? ' meeting' : ' meetings') : 'Nothing scheduled'}</Copy>}
      </View>
      <ScheduleAction label={list ? 'Timetable' : 'List view'} onPress={() => setList(v => !v)} style={styles.viewToggle} />
    </View>
    <View style={styles.feedback}>
    {notice && <Feedback message={notice} />}
    {personal.pending?.state==='unconfirmed'&&<View><Feedback error message="We couldn't confirm whether your changes were saved. Check your latest schedule before continuing."/><Button label="Check latest schedule" variant="secondary" onPress={()=>{void personal.reconcile().then(()=>refresh()).catch(()=>setReconcileError('Could not confirm the operation. Reconnect and check again.'));}}/><Copy variant="caption">No automatic retry will occur. Your unresolved operation is kept in memory.</Copy></View>}
    {personal.pending?.state==='refused'&&<Feedback error message={personal.pending.error?.message??'Your change was not accepted.'}/>}
    {personal.pending?.state==='committed'&&<Feedback message="Your changes were saved. Refreshing Schedule does not change that confirmation."/>}
    {!!reconcileError&&<Feedback error message={reconcileError}/>}
    {personal.error&&<Button label="Refresh subject information" variant="quiet" onPress={()=>void personal.refresh()}/>}

    {error && data && <Feedback error message={error} />}
    </View>
    {!data || error ? <StatePanel loading={busy} title={error ? 'Schedule couldn’t load' : 'Loading classes'} message={error ?? 'Connecting to your account…'} action={error ? 'Retry' : undefined} onAction={() => void refresh()} />
      : !shown.length ? <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.empty}>
        <Copy style={scheduleVisual.sectionTitle}>{data.classes.length ? 'No classes on ' + dayName : 'No classes yet'}</Copy>
        <Copy tone="muted" style={scheduleVisual.secondary}>{data.classes.length ? 'Add a class or choose another day.' : 'Add a class manually or scan your COR to get started.'}</Copy>
        <Button label="Add class" variant="secondary" disabled={disabled} onPress={() => setAdding(true)} style={styles.emptyAction} />
      </ScrollView>
      : list ? <ScheduleList key={key} meetings={shown} onOpen={m => setDetails(m.id)} /> : <ScheduleTimetable key={key} meetings={shown}
        initialOffset={offsets.current[key]} onOffset={value => { offsets.current = { [key]: value }; }} onOpen={m => setDetails(m.id)} />}
    <Pressable accessibilityRole="button" accessibilityLabel="Add class" disabled={disabled} onPress={() => setAdding(true)}
      style={[styles.fab, { backgroundColor: colors.primary, opacity: disabled ? 0.45 : 1 }]}>
      <Ionicons name="add" size={26} color={colors.onPrimary} />
    </Pressable>
    {adding && <ScheduleOverlay title="Add class" onClose={() => setAdding(false)}>
      <ScheduleActionRow label="Scan COR" icon="scan-outline" description="Import from your Certificate of Registration." disabled={disabled}
        onPress={() => { offsets.current = {}; resetScroll(value => value + 1); setAdding(false); router.push('/student-cor'); }} />
      <ScheduleActionRow label="Add manually" icon="pencil-outline" description="Enter your class information." disabled={disabled}
        onPress={() => { setAdding(false); setForm({ mode: 'createSubject' }); }} />
    </ScheduleOverlay>}
    {selected ? <ScheduleDetails meeting={selected} others={others} disabled={blocked} onClose={closeDetails} onOpen={m => setDetails(m.id)}
      onEdit={() => setActions('edit')} onManage={() => setActions('manage')}>
      {actions && <ScheduleOverlay title={actions === 'edit' ? 'Edit class' : 'Manage class'} onClose={() => setActions(null)}>
        {actions === 'edit' ? <>
          <ScheduleActionRow label="Edit this meeting" description="Change its day, time or location." disabled={blocked} onPress={() => openForm('editMeeting')} />
          <ScheduleActionRow label="Edit subject information" description={'Update shared details for ' + count + '.'} disabled={blocked} onPress={() => openForm('editSubject')} />
          <ScheduleActionRow label="Add another meeting" disabled={blocked} onPress={() => openForm('addMeeting')} />
        </> : <>
          <ScheduleActionRow label="Delete this meeting" description="Remove only the selected meeting." destructive disabled={blocked} onPress={() => requestDelete(false)} />
          {linkedCount > 1 && <ScheduleActionRow label="Delete entire subject" description={'Remove all ' + count + '.'} destructive disabled={blocked} onPress={() => requestDelete(true)} />}
        </>}
      </ScheduleOverlay>}
      {deletion && <ScheduleConfirmation title={deletion.kind === 'deleteSubject' ? 'Delete entire subject?' : 'Delete this meeting?'}
        message={deletion.kind === 'deleteSubject'
          ? 'This deletes ' + selected.courseCode + ' · ' + selected.courseName + ' and its ' + count + ' from your schedule.'
          : 'This deletes ' + selected.courseCode + ' on ' + weekdays.find(d => d.value === selected.dayOfWeek)?.name + ', ' + timeLabel(selected.startTime) + ' to ' + timeLabel(selected.endTime) + '. Other meetings will remain.'}
        no={deletion.kind === 'deleteSubject' ? 'No, keep subject' : 'No, keep meeting'}
        yes={deletion.kind === 'deleteSubject' ? 'Yes, delete subject' : 'Yes, delete meeting'} destructive busy={personal.pending?.state === 'saving'}
        onNo={() => setDeletion(null)}
        onYes={() => { const input = deletion; setDeletion(null); void save(input).then(result => { if (result) closeDetails(); }).catch(() => {}); }} />}
      {formView}
    </ScheduleDetails> : formView}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  heading: { flexShrink: 0, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16 },
  headingText: { flexShrink: 0, lineHeight: 34, includeFontPadding: true },
  toolbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6, gap: 8 },
  dayTitle: { flex: 1, minWidth: 0 },
  viewToggle: { maxWidth: '48%', paddingHorizontal: 4 },
  feedback: { paddingHorizontal: 20 },
  empty: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 96, gap: 6 },
  emptyAction: { alignSelf: 'flex-start', marginTop: 10 },
  fab: { position: 'absolute', right: 20, bottom: 20, width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
});
