import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Copy, Feedback, Field, Input, useUiColors } from '../../components/ui';
import { classLimits, timeLabel, validateClassInput, weekdays } from './model';
import type { ClassInput } from './model';
import type { MeetingFields, OperationResult, PersonalMeeting, PersonalSubject, ScheduleOperation } from './personal-api';
import { ScheduleConflictError } from './conflict';
import { ScheduleConfirmation } from './confirmation';
import { WheelTimePicker } from './wheel-time-picker';
import { ScheduleAction, ScheduleDaySheet, ScheduleFooter, ScheduleHeader, ScheduleSelectField, scheduleVisual } from './visual-ui';
import { useAccessibleMotion } from '../student-profile/motion';
import { newScheduleId } from './schedule-id';
type Mode='createSubject'|'addMeeting'|'editSubject'|'editMeeting';
export function PersonalClassForm({mode,subject,meeting,day,busy,onClose,onSave}:{mode:Mode;subject?:PersonalSubject;meeting?:PersonalMeeting;day:number;busy:boolean;onClose():void;onSave(input:ScheduleOperation):Promise<OperationResult|null>}){
 const colors=useUiColors(), { reduced }=useAccessibleMotion();
 const {width,fontScale}=useWindowDimensions();
 const stackTimes=width<366 || fontScale>1.3;const fresh=(selectedDay:number):MeetingFields=>({clientRowId:newScheduleId(),dayOfWeek:selectedDay,startTime:'',endTime:'',room:null});
 const [common,setCommon]=useState(()=>({code:subject?.code??'',name:subject?.name??'',professor:subject?.professor??''}));
 const [rows,setRows]=useState<MeetingFields[]>(()=>[meeting?{clientRowId:newScheduleId(),dayOfWeek:meeting.dayOfWeek,startTime:meeting.startTime,endTime:meeting.endTime,room:meeting.room}:fresh(day)]);
 const initial=useRef(JSON.stringify({common,rows})),guard=useRef(false),live=useRef(true);
 const [expanded,setExpanded]=useState<string[]>(()=>rows.map(r=>r.clientRowId)),[errors,setErrors]=useState<Record<string,string>>({}),[message,setMessage]=useState(''),[discard,setDiscard]=useState(false),[review,setReview]=useState<{input:ScheduleOperation;token:string;message:string}|null>(null),[picker,setPicker]=useState<{id:string;field:'startTime'|'endTime'}|null>(null),[chooseDay,setChooseDay]=useState<string|null>(null);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 const editingCommon=mode==='createSubject'||mode==='editSubject',title=mode==='createSubject'?'Add class':mode==='addMeeting'?'Add another meeting':mode==='editSubject'?'Edit subject information':'Edit meeting';
 const close=()=>{if(busy||guard.current)return;if(initial.current!==JSON.stringify({common,rows}))setDiscard(true);else onClose();};
 const update=(id:string,change:Partial<MeetingFields>)=>{setRows(old=>old.map(r=>r.clientRowId===id?{...r,...change}:r));setReview(null);setErrors({});};
 function validate(){const found:Record<string,string>={};for(const r of rows){const e=validateClassInput({courseCode:common.code,courseName:common.name,professorName:common.professor,dayOfWeek:r.dayOfWeek,startTime:r.startTime,endTime:r.endTime,room:r.room??''} as ClassInput);for(const [key,value]of Object.entries(e)){if(['courseCode','courseName','professorName'].includes(key))found[key]=value;else if(mode!=='editSubject')found[r.clientRowId+key]=value;}}return found;}
 async function save(ack?:typeof review){if(guard.current||busy)return;const found=validate();setErrors(found);if(Object.keys(found).length&&!ack){
    setExpanded(old=>[...new Set([...old,...rows.filter(r=>Object.keys(found).some(key=>key.startsWith(r.clientRowId))).map(r=>r.clientRowId)])]);
    return;
  }guard.current=true;setMessage('');
  const input:ScheduleOperation=ack?{...ack.input,acceptedConflicts:ack.token}:{operationId:newScheduleId(),kind:mode,subjectId:subject?.id??null,meetingId:meeting?Number(meeting.id):null,expectedSubjectVersion:subject?.version??null,expectedMeetingVersion:meeting?.version??null,subject:editingCommon?{...common,professor:common.professor||null}:null,meetings:mode==='editSubject'?null:rows.map(r=>({...r}))};
  try{const result=await onSave(input);if(result&&live.current){onClose();}}catch(e){if(e instanceof ScheduleConflictError){setReview({input,token:e.reviewToken,message:e.conflicts.map(c=>`${c.courseCode} ${timeLabel(c.startTime)}–${timeLabel(c.endTime)}`).join('\n')});}else setMessage(e instanceof Error?e.message:'Your change could not be confirmed.');}finally{guard.current=false;}
 }
 const titleSection = mode === 'createSubject' ? 'Weekly meetings (' + rows.length + ')' : 'Meeting';
 const formButton = mode === 'createSubject' ? 'Save class' : 'Save changes';
 return <Modal visible animationType={reduced ? 'none' : 'slide'} onRequestClose={close}>
  <SafeAreaView style={[scheduleVisual.page, { backgroundColor: colors.background }]}>
   <KeyboardAvoidingView style={scheduleVisual.page} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScheduleHeader title={title} onBack={close} disabled={busy} divided />
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={scheduleVisual.formBody}>
     {editingCommon ? <>
      <Copy accessibilityRole="header" style={scheduleVisual.sectionTitle}>Subject information</Copy>
      {mode === 'editSubject' && <Copy tone="muted" style={scheduleVisual.secondary}>
       Changes apply to {subject?.meetings.length} linked {subject?.meetings.length === 1 ? 'meeting' : 'meetings'}. Days, times and locations are not changed.
      </Copy>}
      {(['code', 'name', 'professor'] as const).map(k => {
       const key = ({ code: 'courseCode', name: 'courseName', professor: 'professorName' } as const)[k];
       const label = ({ code: 'Subject code', name: 'Subject name', professor: 'Professor' })[k];
       return <Field key={k} label={label + (k === 'professor' ? ' (optional)' : ' *')} error={errors[key]}
         counter={[...common[k]].length + '/' + classLimits[key]}>
        <Input accessibilityLabel={label} editable={!busy} value={common[k]} invalid={!!errors[key]} style={scheduleVisual.input}
          onChangeText={v => { setCommon(c => ({ ...c, [k]: v })); setReview(null); }} />
       </Field>;
      })}
     </> : <View><Copy tone="action" variant="label">{common.code}</Copy><Copy style={styles.subjectContext}>{common.name}</Copy></View>}
     {mode !== 'editSubject' && <>
      <Copy accessibilityRole="header" style={[scheduleVisual.sectionTitle, styles.meetingsTitle]}>{titleSection}</Copy>
      {rows.map((r, i) => {
       const open = expanded.includes(r.clientRowId), label = 'Meeting ' + (i + 1);
       const dayLabel = weekdays.find(d => d.value === r.dayOfWeek)?.name;
       const start = timeLabel(r.startTime), end = timeLabel(r.endTime);
       const summary = dayLabel && start && end && r.endTime > r.startTime
         ? [dayLabel, start + '–' + end, r.room?.trim()].filter(Boolean).join(' · ')
         : 'Incomplete: needs day and times';
       const dayError = errors[r.clientRowId + 'dayOfWeek'];
       const roomError = errors[r.clientRowId + 'room'];
       return <View key={r.clientRowId} style={[scheduleVisual.meetingPanel, { borderColor: open ? colors.action : colors.border }]}>
        <View style={styles.meetingHeader}>
         <Pressable accessibilityRole="button" accessibilityLabel={open ? label : label + ', ' + summary} accessibilityState={{ expanded: open }}
           onPress={() => setExpanded(v => open ? v.filter(id => id !== r.clientRowId) : [...v, r.clientRowId])} style={styles.meetingToggle}>
          <View style={styles.meetingLabel}><Copy style={styles.meetingName}>{label}</Copy>
           {!open && <Copy tone="muted" style={scheduleVisual.secondary}>{summary}</Copy>}
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
         </Pressable>
         {rows.length > 1 && <ScheduleAction label="Remove" accessibilityLabel={'Remove meeting ' + (i + 1)} destructive disabled={busy}
           onPress={() => { setRows(old => old.filter(x => x.clientRowId !== r.clientRowId)); setReview(null); }} />}
        </View>
        {open && <View style={styles.meetingFields}>
         <Field label="Day *" error={dayError}>
          <ScheduleSelectField value={dayLabel ?? 'Choose a day'} label={'Day, ' + label} invalid={!!dayError} disabled={busy} onPress={() => setChooseDay(r.clientRowId)} />
         </Field>
         <View style={stackTimes ? styles.stackedTimes : scheduleVisual.times}>
          {(['startTime', 'endTime'] as const).map(field => {
           const timeTitle = field === 'startTime' ? 'Start time' : 'End time';
           const timeError = errors[r.clientRowId + field] ??
             (field === 'endTime' && start && end && r.endTime <= r.startTime ? 'End time must be later than start time.' : undefined);
           return <View key={field} style={!stackTimes && scheduleVisual.timeField}>
            <Field label={timeTitle + ' *'} error={timeError}><ScheduleSelectField value={timeLabel(r[field]) || 'Choose time'}
              label={timeTitle + ', ' + label} invalid={!!timeError} disabled={busy} onPress={() => setPicker({ id: r.clientRowId, field })} /></Field>
           </View>;
          })}
         </View>
         <Field label="Room / location (optional)" error={roomError} counter={[...(r.room ?? '')].length + '/50'}>
          <Input accessibilityLabel={'Room or location, ' + label} editable={!busy} value={r.room ?? ''} invalid={!!roomError}
            style={scheduleVisual.input} onChangeText={v => update(r.clientRowId, { room: v })} />
         </Field>
        </View>}
       </View>;
      })}
      {mode === 'createSubject' && rows.length < 60 && <Button label="+ Add another meeting" variant="secondary" disabled={busy}
        style={[scheduleVisual.primary, { backgroundColor: 'transparent', borderColor: colors.action }]}
        onPress={() => {
         const found = validate();
         const invalid = rows.filter(r => Object.keys(found).some(k => k.startsWith(r.clientRowId))).map(r => r.clientRowId);
         const next = fresh(0);
         setExpanded([...invalid, next.clientRowId]); setRows(v => [...v, next]); setErrors(found);
        }} />}
      <Copy variant="caption" tone="muted">Weekly times follow your account timezone. Monday–Saturday.</Copy>
     </>}
     {!!message && <Feedback error message={message} />}
    </ScrollView>
    <ScheduleFooter><Button label={formButton} busy={busy} disabled={busy} onPress={() => void save()} style={scheduleVisual.primary} /></ScheduleFooter>
   </KeyboardAvoidingView>
  </SafeAreaView>
  {chooseDay && <ScheduleDaySheet value={rows.find(r => r.clientRowId === chooseDay)?.dayOfWeek ?? 0}
    onChoose={value => { update(chooseDay, { dayOfWeek: value }); setChooseDay(null); }} onClose={() => setChooseDay(null)} />}
 {picker&&<WheelTimePicker key={picker.id+picker.field} title={picker.field==='startTime'?'Start time':'End time'} value={rows.find(r=>r.clientRowId===picker.id)?.[picker.field]??''} onCancel={()=>setPicker(null)} onConfirm={time=>{update(picker.id,{[picker.field]:time});setPicker(null);}}/>}
  {discard && <ScheduleConfirmation title="Discard changes?" message="Your unsaved changes will be lost."
    no="No, keep editing" yes="Yes, discard changes" destructive onNo={() => setDiscard(false)} onYes={onClose} />}
 {review&&<ScheduleConfirmation title="Overlapping meetings" message={`These meetings overlap. Saving keeps both meetings.\n${review.message}`} yes="Save anyway" onNo={()=>setReview(null)} onYes={()=>{const accepted=review;setReview(null);void save(accepted);}}/>}
 </Modal>;
}

const styles = StyleSheet.create({
 subjectContext: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
 meetingsTitle: { marginTop: 8 },
 meetingHeader: { flexDirection: 'row', alignItems: 'center', gap: 4 },
 meetingToggle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 6 },
 meetingLabel: { flex: 1, minWidth: 0 },
 meetingName: { fontSize: 16, lineHeight: 20, fontWeight: '700' },
 meetingFields: { gap: 10, paddingBottom: 6 },
 stackedTimes: { gap: 10 },
});
