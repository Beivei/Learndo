import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Switch, TextInput, View, useWindowDimensions } from 'react-native';
import { Copy, useUiColors } from '../../components/ui';
import { calendarTimestamp } from '../../lib/calendar-time';
import type { PersonalSubject } from '../schedule/personal-api';
import { WheelTimePicker } from '../schedule/wheel-time-picker';
import { dateKey, subjectLabel, taskLimits, validateTaskInput } from '../tasks/model';
import type { TaskInput } from '../tasks/model';
import { calendarDays, calendarMonth, subjectChoices, taskTime } from './v22-model';
import { TaskSelect, TasksButton, TasksSheet } from './v22-ui';

const calendarFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
const announcedDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const monthFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });

export function dueDateText(value: string) {
  const time = calendarTimestamp(value);
  return time === null ? 'Select date' : shortDate.format(time);
}

function DateSheet({ value, today, onCancel, onConfirm }: {
  value: string; today: string; onCancel(): void; onConfirm(value: string): void;
}) {
  const colors = useUiColors();
  const { width, fontScale } = useWindowDimensions();
  const [month, setMonth] = useState(() => calendarMonth(value || today, 0));
  const [selected, setSelected] = useState(value);
  const list = useRef<ScrollView>(null), initialDay = useRef(value || today), aligned = useRef(false);
  const cell = Math.floor((Math.min(width, 760) - 32) / 7);
  const grid = cell >= 48 && cell >= 24 * fontScale + 6;
  const days = calendarDays(month);
  const buttons = <View style={fontScale > 1.55 ? styles.stacked : styles.buttonRow}>
    <TasksButton style={styles.control} label="Cancel" tone="outline" onPress={onCancel} />
    <TasksButton style={styles.control} label="Confirm" disabled={!selected} onPress={() => onConfirm(selected)} />
  </View>;
  return <TasksSheet title="Due date" onClose={onCancel} footer={buttons} scrollRef={list}>
    <Copy tone="muted" variant="caption">{selected ? dueDateText(selected) : 'Select a date'}</Copy>
    <View style={styles.monthHeader}>
      <TasksButton label="Previous month" icon="chevron-back" tone="quiet" onlyIcon
        disabled={month <= '1000-01-01'} onPress={() => setMonth(calendarMonth(month, -1))} />
      <Copy variant="label" style={styles.center} accessibilityLiveRegion="polite">{monthFormat.format(calendarTimestamp(month)!)}</Copy>
      <TasksButton label="Next month" icon="chevron-forward" tone="quiet" onlyIcon
        disabled={month >= '9999-12-01'} onPress={() => setMonth(calendarMonth(month, 1))} />
    </View>
    {grid && <View style={styles.grid}>
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => <Copy key={i} importantForAccessibility="no" variant="caption" tone="muted" style={{ width: cell, textAlign: 'center' }}>{day}</Copy>)}
    </View>}
    <View style={grid ? styles.grid : undefined}>
      {days.map((day, i) => day ? <Pressable key={day} accessibilityRole="button"
        accessibilityLabel={announcedDate.format(calendarTimestamp(day)!) + (day === today ? ', today' : '')}
        accessibilityState={{ selected: day === selected }} onPress={() => setSelected(day)}
        onLayout={!grid && day === initialDay.current ? event => {
          if (aligned.current) return;
          aligned.current = true;
          list.current?.scrollTo({ y: Math.max(0, event.nativeEvent.layout.y - 48), animated: false });
        } : undefined}
        style={[styles.day, grid ? { width: cell, alignItems: 'center', borderRadius: cell / 2 } : styles.dayRow,
          { backgroundColor: day === selected ? colors.primary : 'transparent', borderColor: day === today ? colors.action : 'transparent' }]}>
        <Copy variant="label" style={day === selected ? { color: colors.onPrimary } : undefined}>
          {grid ? Number(day.slice(-2)) : calendarFormat.format(calendarTimestamp(day)!)}
        </Copy>
        {!grid && day === today && <Copy variant="caption" style={day === selected ? { color: colors.onPrimary } : undefined}>Today</Copy>}
      </Pressable> : grid && <View key={'blank-' + i} style={{ width: cell }} />)}
    </View>
  </TasksSheet>;
}

type Subject = Pick<TaskInput, 'subjectCode' | 'subjectName'>;
function SubjectSheet({ value, load, save, close }: {
  value: Subject; load(): Promise<PersonalSubject[]>; save(value: Subject): void; close(): void;
}) {
  const { fontScale } = useWindowDimensions();
  const [manual, setManual] = useState(false), [fields, setFields] = useState(value);
  const [subjects, setSubjects] = useState<PersonalSubject[] | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    void load().then(next => { if (current) setSubjects(next); }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [load]);
  const options = subjectChoices(subjects ?? []);
  const back = () => { if (manual) { setFields(value); setManual(false); } else close(); };
  const footer = manual ? <View style={fontScale > 1.55 ? styles.stacked : styles.buttonRow}>
    <TasksButton style={styles.control} label="Back" tone="outline" onPress={back} />
    <TasksButton style={styles.control} label="Use this subject" disabled={!fields.subjectCode.trim() && !fields.subjectName.trim()} onPress={() => save(fields)} />
  </View> : <TasksButton label="Cancel" tone="outline" onPress={close} />;
  return <TasksSheet title="Subject" onClose={back} footer={footer}>
    {manual ? <View style={styles.field}>
      <TaskText label="Subject code" optional value={fields.subjectCode} max={taskLimits.subjectCode} placeholder="e.g. OOPRGR"
        onChange={subjectCode => setFields(old => ({ ...old, subjectCode }))} />
      <TaskText label="Subject name" optional value={fields.subjectName} max={taskLimits.subjectName} placeholder="e.g. Object Oriented Programming"
        onChange={subjectName => setFields(old => ({ ...old, subjectName }))} />
      <SubjectHint />
    </View> : <>
      <SubjectRow title="No subject" onPress={() => save({ subjectCode: '', subjectName: '' })} />
      {(options.length > 0 || !subjects) && <Copy variant="label" tone="muted" style={styles.groupLabel}>From your schedule</Copy>}
      {failed && <Copy tone="muted" variant="caption">Schedule subjects couldn’t load. You can enter a subject manually.</Copy>}
      {!failed && !subjects && <Copy tone="muted" variant="caption">Loading schedule subjects…</Copy>}
      {options.map(subject => <SubjectRow key={subject.id} title={subjectLabel({ subjectCode: subject.code, subjectName: subject.name })} detail={subject.detail}
        onPress={() => save({ subjectCode: subject.code, subjectName: subject.name })} />)}
      <SubjectRow title="Enter a different subject" detail="Type a code or name" customEntry onPress={() => setManual(true)} />
    </>}
  </TasksSheet>;
}

function SubjectRow({ title, detail, customEntry = false, onPress }: { title: string; detail?: string; customEntry?: boolean; onPress(): void }) {
  const colors = useUiColors();
  return <Pressable accessibilityRole="button" onPress={onPress} style={[styles.subjectRow, { borderColor: colors.border },
    customEntry && [styles.customSubjectRow, { borderColor: colors.outline, backgroundColor: colors.subtle }]]}>
    {customEntry && <Ionicons accessible={false} name="create-outline" size={20} color={colors.action} />}
    <View style={styles.control}>
      <Copy variant="label">{title}</Copy>
      {detail ? <Copy variant="caption" tone="muted">{detail}</Copy> : null}
    </View>
    {customEntry && <Ionicons accessible={false} name="arrow-forward" size={18} color={colors.action} />}
  </Pressable>;
}

function SubjectHint() {
  return <Copy variant="caption" tone="muted">Labels this task only. It doesn’t add a class to your schedule.</Copy>;
}

export function TaskText({ label, optional, value, max, placeholder, onChange, onBlur, error, multiline, autoGrow, disabled, inputRef }: {
  label: string; optional?: boolean; value: string; max: number; placeholder: string; onChange(v: string): void; onBlur?(): void;
  error?: string; multiline?: boolean; autoGrow?: boolean; disabled?: boolean; inputRef?: React.Ref<TextInput>;
}) {
  const colors = useUiColors(), { fontScale, height } = useWindowDimensions();
  const [focused, setFocused] = useState(false), [contentHeight, setContentHeight] = useState(48);
  const titleHeight = autoGrow ? { height: Math.max(48, Math.min(height * 0.28, contentHeight + 4)) } : undefined;
  return <View style={styles.field}>
    <View style={styles.labelRow}>
      <FieldLabel label={label} optional={optional} />
      <Copy variant="caption" tone="muted">{[...value].length}/{max}</Copy>
    </View>
    <TextInput ref={inputRef} accessibilityLabel={label} placeholder={placeholder} placeholderTextColor={colors.muted}
      editable={!disabled} value={value} onChangeText={text => onChange([...(autoGrow ? text.replace(/[\r\n]+/g, ' ') : text)].slice(0, max).join(''))}
      onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); onBlur?.(); }} multiline={multiline || autoGrow}
      onContentSizeChange={autoGrow ? event => setContentHeight(event.nativeEvent.contentSize.height) : undefined}
      style={[styles.input, multiline && { minHeight: Math.max(90, 60 * fontScale), textAlignVertical: 'top' }, titleHeight,
        { color: colors.text, backgroundColor: colors.surface, borderColor: error ? colors.error : focused ? colors.action : colors.outline }]} />
    {error && <Copy variant="caption" tone="error" accessibilityRole="alert">{error}</Copy>}
  </View>;
}

function FieldLabel({ label, optional }: { label: string; optional?: boolean }) {
  return <Copy variant="label">{label}{optional && <Copy variant="caption" tone="muted"> Optional</Copy>}</Copy>;
}

export function TaskFields({ input, change, errors, onTitleBlur, onDateBlur, loadSubjects, now, zone, editing, disabled, titleRef, dateRef }: {
  input: TaskInput; change(patch: Partial<TaskInput>): void; errors: ReturnType<typeof validateTaskInput>;
  onTitleBlur(): void; onDateBlur(): void; loadSubjects(): Promise<PersonalSubject[]>; now: Date; zone: string; editing: boolean; disabled: boolean;
  titleRef: React.Ref<TextInput>; dateRef: React.Ref<View>;
}) {
  const colors = useUiColors(), { width, fontScale } = useWindowDimensions();
  const [picker, setPicker] = useState<'subject' | 'date' | 'time' | null>(null);
  function closeDate() { setPicker(null); onDateBlur(); }
  const sideBySide = width >= 340 && fontScale <= 1.35;
  return <>
    <TaskText label="Task title" value={input.title} max={taskLimits.title} placeholder="e.g. Finish the programming lab" autoGrow
      onChange={title => change({ title })} onBlur={onTitleBlur} error={errors.title} disabled={disabled} inputRef={titleRef} />
    <View style={styles.field}>
      <FieldLabel label="Subject" optional />
      <TaskSelect label="Subject" value={subjectLabel({ subjectCode: input.subjectCode || null, subjectName: input.subjectName || null })} disabled={disabled} onPress={() => { Keyboard.dismiss(); setPicker('subject'); }} />
      <SubjectHint />
    </View>
    <View style={styles.field}>
      <View style={sideBySide ? styles.buttonRow : styles.stacked}>
        <View style={[styles.field, sideBySide && styles.control]}>
          <FieldLabel label="Due date" />
          <TaskSelect label="Due date" icon="calendar-outline" value={dueDateText(input.dueDate)} disabled={disabled}
            invalid={!!errors.dueDate} focusRef={dateRef} onPress={() => { Keyboard.dismiss(); setPicker('date'); }} />
          {errors.dueDate && <Copy variant="caption" tone="error" accessibilityRole="alert">{errors.dueDate}</Copy>}
        </View>
        <View style={[styles.field, sideBySide && styles.control]}>
          <FieldLabel label="Due time" optional />
          <TaskSelect label="Due time" icon="time-outline" value={taskTime(input.dueTime)} disabled={disabled}
            invalid={!!errors.dueTime} onPress={() => { Keyboard.dismiss(); setPicker('time'); }} />
          {errors.dueTime && <Copy variant="caption" tone="error" accessibilityRole="alert">{errors.dueTime}</Copy>}
        </View>
      </View>
      {input.dueTime === null ? <Copy variant="caption" tone="muted">Without a time, the task is due at 11:59 PM ({zone}).</Copy>
        : <TasksButton label="Use 11:59 PM instead" tone="quiet" disabled={disabled} style={styles.inline} onPress={() => change({ dueTime: null })} />}
    </View>
    <TaskText label="Description" optional value={input.description} max={taskLimits.description} placeholder="Instructions or a note to remember"
      onChange={description => change({ description })} error={errors.description} disabled={disabled} multiline />
    <Pressable accessibilityRole="switch" accessibilityLabel="High priority" accessibilityState={{ checked: input.priority === 'high', disabled }}
      disabled={disabled} onPress={() => change({ priority: input.priority === 'high' ? 'normal' : 'high' })}
      style={[styles.priority, { borderColor: colors.outline, backgroundColor: colors.surface }]}>
      <View style={styles.priorityText}>
        <View style={styles.titleWithIcon}>
          <Ionicons name={input.priority === 'high' ? 'star' : 'star-outline'} size={17} color={colors.action} accessible={false} />
          <Copy variant="label">High priority</Copy>
        </View>
        <Copy variant="caption" tone="muted">Shows a star on the task.</Copy>
      </View>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
        <Switch value={input.priority === 'high'} trackColor={{ true: colors.primary }} disabled={disabled} />
      </View>
    </Pressable>
    {editing && <View style={styles.field}>
      <FieldLabel label="Status" />
      <View style={styles.status}>
        <TasksButton label="Pending" tone={input.status === 'pending' ? 'primary' : 'outline'} disabled={disabled} onPress={() => change({ status: 'pending' })} />
        <TasksButton label="In progress" tone={input.status === 'inProgress' ? 'primary' : 'outline'} disabled={disabled} onPress={() => change({ status: 'inProgress' })} />
        {input.status === 'completed' && <Copy variant="label" tone="muted">Completed</Copy>}
      </View>
    </View>}
    {picker === 'subject' && <SubjectSheet value={{ subjectCode: input.subjectCode, subjectName: input.subjectName }} load={loadSubjects}
      save={subject => { change(subject); setPicker(null); }} close={() => setPicker(null)} />}
    {picker === 'date' && <DateSheet value={input.dueDate} today={dateKey(now, zone)} onCancel={closeDate}
      onConfirm={dueDate => { change({ dueDate }); closeDate(); }} />}
    {picker === 'time' && <WheelTimePicker title="Due time" value={input.dueTime ?? '23:59'} taskPresentation
      onCancel={() => setPicker(null)} onConfirm={dueTime => { change({ dueTime }); setPicker(null); }} />}
  </>;
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  input: { minHeight: 48, borderRadius: 9, borderWidth: 1.25, paddingHorizontal: 11, paddingVertical: 8, fontSize: 15 },
  buttonRow: { flexDirection: 'row', gap: 10 },
  stacked: { gap: 8 },
  control: { flex: 1, minWidth: 0 },
  monthHeader: { flexDirection: 'row', alignItems: 'center', marginVertical: 4 },
  center: { flex: 1, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start' },
  day: { minHeight: 48, borderWidth: 1.5, justifyContent: 'center' },
  dayRow: { marginVertical: 2, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  groupLabel: { paddingTop: 12 },
  subjectRow: { minHeight: 48, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  customSubjectRow: { marginTop: 10, paddingHorizontal: 12, gap: 10, borderWidth: 1, borderBottomWidth: 1, borderRadius: 10 },
  inline: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  priority: { borderRadius: 9, borderWidth: 1, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  priorityText: { flex: 1, minWidth: 0 },
  titleWithIcon: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  status: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});

