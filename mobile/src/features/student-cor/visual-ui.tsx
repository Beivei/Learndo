import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Copy, Field, Input, useUiColors } from '../../components/ui';
import { classLimits, timeLabel, weekdays } from '../schedule/model';
import type { ClassInput } from '../schedule/model';
import { ScheduleAction, ScheduleDaySheet, ScheduleFooter, ScheduleHeader, ScheduleSelectField, scheduleVisual } from '../schedule/visual-ui';
import { WheelTimePicker } from '../schedule/wheel-time-picker';
import { useAccessibleMotion } from '../student-profile/motion';
import type { CorReview } from './contracts';
import { draftErrors, validDraft } from './parser';
import type { CorDraft, CorDraftInput } from './parser';

export function DraftEditor({ draft, onClose, onSave }: { draft: CorDraft; onClose(): void; onSave(value: ClassInput): void }) {
  const colors = useUiColors(), { reduced } = useAccessibleMotion(), { width, fontScale } = useWindowDimensions();
  const [input, setInput] = useState(draft.input);
  const [timeField, setTimeField] = useState<'startTime' | 'endTime' | null>(null);
  const [chooseDay, setChooseDay] = useState(false), [expanded, setExpanded] = useState(true);
  const errors = draftErrors(input), stackTimes = width < 366 || fontScale > 1.3;
  const set = <K extends keyof CorDraftInput>(key: K, value: CorDraftInput[K]) => setInput(v => ({ ...v, [key]: value }));
  const errorFor = (key: keyof CorDraftInput) =>
    key !== 'dayOfWeek' && input[key].trim() ? errors[key] : undefined;
  const field = (key: 'courseCode' | 'courseName' | 'room' | 'professorName', label: string) => <Field label={label} error={errorFor(key)}>
    <Input value={input[key]} onChangeText={value => set(key, value)} accessibilityLabel={label} maxLength={classLimits[key] * 2}
      invalid={!!errorFor(key)} style={scheduleVisual.input} />
  </Field>;
  return <Modal visible animationType={reduced ? 'none' : 'slide'} onRequestClose={onClose}>
    <SafeAreaView style={[scheduleVisual.page, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView style={scheduleVisual.page} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScheduleHeader title="Correct meeting" onBack={onClose} divided />
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={scheduleVisual.formBody}>
          <Copy accessibilityRole="header" style={scheduleVisual.sectionTitle}>Subject information</Copy>
          {field('courseCode', 'Subject code *')}
          {field('courseName', 'Subject name *')}
          <Copy accessibilityRole="header" style={scheduleVisual.sectionTitle}>Meeting</Copy>
          <View style={[scheduleVisual.meetingPanel, { borderColor: expanded ? colors.action : colors.border }]}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }} style={styles.meetingHeading} onPress={() => setExpanded(v => !v)}>
              <View style={styles.grow}><Copy style={styles.meetingTitle}>Meeting 1</Copy>
                {!expanded && <Copy tone="muted" style={scheduleVisual.secondary}>{meetingTime(input)}</Copy>}
              </View>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
            </Pressable>
            {expanded && <View style={styles.meetingFields}>
              <Field label="Day *" error={errorFor('dayOfWeek')}>
                <ScheduleSelectField label="Day" value={weekdays.find(d => d.value === input.dayOfWeek)?.name ?? 'Choose a day'}
                  invalid={!!errorFor('dayOfWeek')} onPress={() => setChooseDay(true)} />
              </Field>
              <View style={stackTimes ? styles.meetingFields : scheduleVisual.times}>
                {(['startTime', 'endTime'] as const).map(key => {
                  const label = key === 'startTime' ? 'Start time' : 'End time';
                  const error = errorFor(key) ?? (key === 'endTime' && timeLabel(input.startTime) && timeLabel(input.endTime) && input.endTime <= input.startTime
                    ? 'End time must be later than start time.' : undefined);
                  return <View key={key} style={!stackTimes && scheduleVisual.timeField}>
                    <Field label={label + ' *'} error={error}>
                      <ScheduleSelectField label={label} value={timeLabel(input[key]) || 'Choose time'} invalid={!!error} onPress={() => setTimeField(key)} />
                    </Field>
                  </View>;
                })}
              </View>
              {field('room', 'Room / location (optional)')}
              {field('professorName', 'Professor (optional)')}
            </View>}
          </View>
        </ScrollView>
        <ScheduleFooter><Button label="Save correction" style={scheduleVisual.primary} disabled={!validDraft(input)}
          onPress={() => { if (validDraft(input)) onSave(input); }} /></ScheduleFooter>
      </KeyboardAvoidingView>
    </SafeAreaView>
    {chooseDay && <ScheduleDaySheet value={input.dayOfWeek} onClose={() => setChooseDay(false)}
      onChoose={value => { set('dayOfWeek', value); setChooseDay(false); }} />}
    {timeField && <WheelTimePicker value={input[timeField]} title={timeField === 'startTime' ? 'Start time' : 'End time'}
      onCancel={() => setTimeField(null)} onConfirm={value => { set(timeField, value); setTimeField(null); }} />}
  </Modal>;
}

function meetingTime(input: CorDraftInput) {
  const day = weekdays.find(d => d.value === input.dayOfWeek)?.name ?? 'Day missing';
  const start = timeLabel(input.startTime), end = timeLabel(input.endTime);
  const time = start && end ? start + '–' + end : start ? start + ' · End time missing' : end ? 'Start time missing · ' + end : 'Time missing';
  return day + ' · ' + time;
}

export function CorStepIndicator({ stage }: { stage: 1 | 2 | 3 }) {
  const colors = useUiColors(), steps = ['Choose file', 'Review', 'Confirm'];
  return <View style={styles.steps} accessible accessibilityLabel={'Step ' + stage + ' of 3, ' + steps[stage - 1]}>
    {steps.map((label, i) => {
      const complete = i + 1 < stage, active = i + 1 === stage, reached = complete || active;
      return <View key={label} style={styles.step}>
        <View style={[styles.stepCircle, { backgroundColor: reached ? colors.primary : 'transparent', borderColor: reached ? colors.primary : colors.outline }]}>
          {complete ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> :
            <Copy maxFontSizeMultiplier={1.25} style={[styles.stepNumber, { color: active ? colors.onPrimary : colors.muted }]}>{i + 1}</Copy>}
        </View>
        <Copy tone={active ? 'action' : 'muted'} style={[styles.stepLabel, active && { fontWeight: '700' }]}>{label}</Copy>
      </View>;
    })}
  </View>;
}

function CorMeetingText({ input }: { input: CorDraftInput }) {
  return <>
    <Copy tone="action" style={styles.code}>{input.courseCode || 'Subject code unclear'}</Copy>
    <Copy style={styles.meetingTitle}>{input.courseName || 'Subject name unclear'}</Copy>
    <Copy style={scheduleVisual.secondary}>{meetingTime(input)}</Copy>
    <Copy tone="muted" style={scheduleVisual.secondary}>{input.room || 'No location'}</Copy>
  </>;
}

function CorWarning({ message }: { message: string }) {
  const colors = useUiColors();
  return <Copy style={[styles.warning, { color: colors.urgency.yellow.text }]}>{message}</Copy>;
}

function draftWarning(input: CorDraftInput) {
  const errors = draftErrors(input);
  const items = [
    errors.dayOfWeek ? 'a day' : '',
    errors.startTime && errors.endTime ? 'start and end times' : errors.startTime ? 'a start time' :
      errors.endTime ? (timeLabel(input.endTime) ? 'an end time after the start' : 'an end time') : '',
    errors.courseCode ? 'a valid subject code' : '',
    errors.courseName ? 'a valid subject name' : '',
  ].filter(Boolean);
  return items.length ? 'Needs ' + items.join(' and ') + ' before it can be selected.' : 'Check meeting details before selecting.';
}

export function CorDraftRow({ draft, blocked, onToggle, onEdit, onRemove }: {
  draft: CorDraft; blocked: boolean; onToggle(): void; onEdit(): void; onRemove(): void;
}) {
  const colors = useUiColors(), complete = validDraft(draft.input), disabled = !complete || blocked;
  const name = draft.input.courseCode || 'meeting';
  return <View style={[styles.reviewRow, { borderColor: colors.border }]}>
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: draft.selected, disabled }}
      accessibilityLabel={['Select ' + name, draft.input.courseName, meetingTime(draft.input), draft.input.room || 'No location', !complete && draftWarning(draft.input)].filter(Boolean).join(', ')}
      disabled={disabled} onPress={onToggle} style={styles.draftRow}>
      <View style={[styles.checkbox, { borderColor: draft.selected ? colors.primary : colors.outline,
        backgroundColor: draft.selected ? colors.primary : colors.surface, opacity: complete ? 1 : 0.45 }]}>
        {draft.selected && <Ionicons name="checkmark" size={18} color={colors.onPrimary} />}
      </View>
      <View style={styles.grow}><CorMeetingText input={draft.input} />{!complete && <CorWarning message={draftWarning(draft.input)} />}</View>
    </Pressable>
    <View style={styles.draftActions}>
      <ScheduleAction label="Edit" accessibilityLabel={'Edit ' + name} disabled={blocked} onPress={onEdit} />
      <ScheduleAction label="Remove" accessibilityLabel={'Remove ' + name} destructive disabled={blocked} onPress={onRemove} />
    </View>
  </View>;
}

export function CorConfirmRows({ plan, details, open, onToggle }: { plan: ClassInput[]; details: CorReview; open: boolean; onToggle(): void }) {
  const colors = useUiColors(), { newMeetings, duplicates } = details;
  const summary = duplicates ? newMeetings + ' new, ' + duplicates + (duplicates === 1 ? ' duplicate skipped.' : ' duplicates skipped.')
    : newMeetings === 1 ? 'The selected meeting is new.' : 'All ' + newMeetings + ' are new.';
  return <>
    <Copy accessibilityRole="header" style={scheduleVisual.heading}>{newMeetings ? 'Confirm import' : 'No new meetings'}</Copy>
    <Copy tone="muted" style={styles.intro}>{newMeetings ? 'Review what will be added to your schedule. ' + summary : 'All selected meetings are already in your schedule.'}</Copy>
    {newMeetings > 0 && <Copy style={styles.groupTitle}>Ready to import ({newMeetings})</Copy>}
    {details.rows.filter(r => !r.duplicate).map(row => <View key={row.index} style={[styles.confirmRow, { borderColor: colors.border }]}>
      <CorMeetingText input={plan[row.index]!} />
      {row.conflicts.length > 0 && <CorWarning message="Overlapping meetings are kept. Saving does not replace them." />}
    </View>)}
    {duplicates > 0 && <View style={[styles.duplicates, { borderColor: colors.border }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.duplicateToggle}>
        <Copy tone="muted" style={[styles.groupTitle, styles.grow]}>Duplicates to skip ({duplicates})</Copy>
        <Copy tone="muted" style={scheduleVisual.secondary}>{open ? 'Hide' : 'Show'}</Copy>
      </Pressable>
      {open && <>
        <Copy tone="muted" style={scheduleVisual.secondary}>Duplicates are skipped. Existing meetings are not overwritten.</Copy>
        {details.rows.filter(r => r.duplicate).map(row => {
          const input = plan[row.index]!;
          const reason = row.duplicateReason === 'already_saved' ? 'already in your schedule' :
            row.duplicateReason === 'repeated_in_import' ? 'repeated in this import' : 'duplicate, skip';
          return <View key={row.index} style={styles.duplicateRow}>
            <Copy tone="muted" style={styles.groupTitle}>{input.courseCode} · {input.courseName}</Copy>
            <Copy tone="muted" style={scheduleVisual.secondary}>{meetingTime(input)} · {reason}</Copy>
          </View>;
        })}
      </>}
    </View>}
  </>;
}

export function CorImportFooter({ count, busy, blocked, onImport, onBack, onChange }: {
  count: number; busy: boolean; blocked: boolean; onImport(): void; onBack(): void; onChange(): void;
}) {
  return <ScheduleFooter>
    {count > 0
      ? <Button label={busy ? 'Importing…' : 'Import ' + count + (count === 1 ? ' meeting' : ' meetings')} disabled={busy || blocked}
        onPress={onImport} style={scheduleVisual.primary} />
      : <Button label="Back to schedule" disabled={busy} onPress={onBack} style={scheduleVisual.primary} />}
    <ScheduleAction label="Change selected meetings" disabled={busy} onPress={onChange} />
  </ScheduleFooter>;
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  steps: { flexDirection: 'row', paddingHorizontal: 20, paddingTop: 4, paddingBottom: 20 },
  step: { flex: 1, alignItems: 'center', gap: 4, minWidth: 0 },
  stepCircle: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stepNumber: { fontSize: 13, lineHeight: 17, fontWeight: '700' },
  stepLabel: { fontSize: 12, lineHeight: 16, textAlign: 'center' },
  intro: { fontSize: 15, lineHeight: 21, marginTop: 8, marginBottom: 12 },
  reviewRow: { borderTopWidth: 1, paddingVertical: 12 },
  draftRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: 44 },
  checkbox: { marginTop: 2, width: 24, height: 24, borderRadius: 3, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  draftActions: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 2, marginLeft: 28 },
  code: { fontSize: 14, lineHeight: 18, fontWeight: '800' },
  meetingTitle: { fontSize: 16, lineHeight: 20, fontWeight: '600' },
  warning: { fontSize: 13, lineHeight: 18, fontWeight: '600', marginTop: 4 },
  groupTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  confirmRow: { borderTopWidth: 1, paddingVertical: 10 },
  duplicates: { borderTopWidth: 1, marginTop: 8 },
  duplicateToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, minHeight: 44 },
  duplicateRow: { paddingVertical: 8 },
  meetingHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 8 },
  meetingFields: { gap: 10, paddingBottom: 6 },
});
