import { useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Keyboard, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Copy, Field, IconButton, Input, useUiColors } from '../../components/ui';
import { calendarTimestamp, dateKey, DEMO_TIME_ZONE } from '../../lib/calendar-time';
import { calendarDays, calendarMonth, taskDraftChanged, taskTime } from '../student-tasks/v22-model';
import { WheelTimePicker } from '../schedule/wheel-time-picker';
import { emptyTaskInput, taskLimits, taskToInput, validateTaskInput } from '../tasks/model';
import type { EditableTask, TaskErrors, TaskInput } from '../tasks/model';
import { GroupAction, GroupForm, GroupSheet, groupFormStyles } from './group-ui';

function displayDate(value: string, long = false) {
  return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', dateStyle: long ? 'full' : 'medium' })
    .format(new Date(calendarTimestamp(value) ?? 0));
}

function GroupCalendar({ value, today, onConfirm, onCancel, reduced }: {
  value: string; today: string; onConfirm(date: string): void; onCancel(): void; reduced: boolean;
}) {
  const c = useUiColors(), { fontScale } = useWindowDimensions();
  const [selected, choose] = useState(value), [month, setMonth] = useState(() => calendarMonth(value || today, 0));
  const cells = [...Array<null>(new Date(calendarTimestamp(month) ?? 0).getUTCDay()).fill(null), ...calendarDays(month).filter(Boolean)];
  const move = (step: number) => setMonth(old => calendarMonth(old, step));
  return <GroupSheet title="Choose date" onClose={onCancel} reduced={reduced}>
    <View style={s.row}>
      <IconButton icon="chevron-back" label="Previous month" disabled={month <= '1000-01-01'} onPress={() => move(-1)} />
      <Copy accessibilityLiveRegion="polite" style={s.month}>{new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(calendarTimestamp(month) ?? 0))}</Copy>
      <IconButton icon="chevron-forward" label="Next month" disabled={month >= '9999-12-01'} onPress={() => move(1)} />
    </View>
    <View style={s.grid}>
      {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, i) => <View key={i} style={s.cell} importantForAccessibility="no"><Copy tone="muted" variant="caption">{day}</Copy></View>)}
    </View>
    <View style={s.grid}>
      {cells.map((day, i) => day ? <Pressable key={day} accessibilityRole="button" accessibilityLabel={displayDate(day, true)}
        accessibilityState={{ selected: selected === day }} onPress={() => choose(day)}
        style={[s.cell, s.day, { backgroundColor: selected === day ? c.primary : 'transparent',
          borderColor: day === today ? c.action : 'transparent' }]}>
        <Copy style={{ color: selected === day ? c.onPrimary : c.text, fontVariant: ['tabular-nums'] }}>{Number(day.slice(-2))}</Copy>
      </Pressable> : <View key={i} style={s.cell} />)}
    </View>
    <View style={[s.buttons, fontScale > 1.6 && s.stacked]}>
      <Button label="Cancel" variant="secondary" onPress={onCancel} style={fontScale <= 1.6 ? s.grow : undefined} />
      <Button label="Confirm" disabled={!selected} onPress={() => onConfirm(selected)} style={fontScale <= 1.6 ? s.grow : undefined} />
    </View>
  </GroupSheet>;
}

function DeadlineRow({ label, value, icon, disabled, onPress }: {
  label: string; value?: string; icon: 'calendar-outline' | 'time-outline'; disabled: boolean; onPress(): void;
}) {
  const c = useUiColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + (value ?? 'Not set')}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={[s.deadline, { borderColor: c.border }]}>
    <Ionicons name={icon} size={22} color={disabled ? c.muted : c.action} />
    <View style={s.grow}><Copy variant="caption" tone="muted">{label}</Copy>
      <Copy variant="label" tone={value ? undefined : 'muted'}>{value ?? 'Not set'}</Copy></View>
    <Ionicons name="chevron-forward" size={18} color={c.muted} />
  </Pressable>;
}

export function GroupTaskForm({ task, busy, submissionBlocked, timeZone, reduced, feedback, members, selectionCount, selectionDirty, onClose, onSave }: {
  task: EditableTask | null; busy: boolean; submissionBlocked: boolean; timeZone?: string; reduced: boolean;
  feedback: React.ReactNode; members: React.ReactNode; selectionCount: number; selectionDirty: boolean;
  onClose(input: TaskInput): void; onSave(input: TaskInput): Promise<boolean>;
}) {
  const c = useUiColors();
  const [original] = useState(() => task ? taskToInput(task) : emptyTaskInput());
  const [input, setInput] = useState(original), [errors, setErrors] = useState<TaskErrors>({});
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const [dateRequired, setDateRequired] = useState(false);
  const saving = useRef(false), scroll = useRef<ScrollView>(null);
  const today = dateKey(new Date(), timeZone ?? DEMO_TIME_ZONE);
  const dirty = taskDraftChanged(input, original) || selectionDirty;
  function update(patch: Partial<TaskInput>) {
    setInput(current => ({ ...current, ...patch }));
    setErrors({});
  }
  function pick(kind: 'date' | 'time') {
    Keyboard.dismiss();
    if (kind === 'time' && !input.dueDate) {
      setDateRequired(true);
      return;
    }
    setPicker(kind);
  }
  async function save() {
    if (busy || saving.current || submissionBlocked) return;
    const validation = validateTaskInput(input, true);
    setErrors(validation);
    if (Object.keys(validation).length) {
      scroll.current?.scrollTo({ y: 0, animated: false });
      return;
    }
    Keyboard.dismiss();
    saving.current = true;
    try { await onSave(input); } finally { saving.current = false; }
  }
  const closePicker = () => setPicker(null);
  return <>
    <GroupForm title={task ? 'Edit task' : 'New task'} reduced={reduced} disabled={busy} scrollRef={scroll}
      onClose={() => { if (!busy && !saving.current) onClose(input); }}
      footer={<Button label={task ? 'Save changes' : 'Create task'} busy={busy}
        disabled={submissionBlocked || !!task && !dirty || !input.title.trim() || !selectionCount} onPress={() => void save()} />}>
      {feedback}
      <Field label="Task title" error={errors.title}>
        <Input accessibilityLabel="Task title" editable={!busy} value={input.title} maxLength={taskLimits.title}
          invalid={!!errors.title} onChangeText={title => update({ title })} />
      </Field>
      <Field label="Description or instructions (optional)" error={errors.description}>
        <Input accessibilityLabel="Description or instructions" editable={!busy} value={input.description}
          onChangeText={description => update({ description })} maxLength={taskLimits.description} multiline style={groupFormStyles.multiline} />
      </Field>
      <View style={s.section}>
        <Copy accessibilityRole="header" style={groupFormStyles.subtitle}>Deadline (optional)</Copy>
        <DeadlineRow label="Date" value={input.dueDate ? displayDate(input.dueDate) : undefined} icon="calendar-outline" disabled={busy} onPress={() => pick('date')} />
        <DeadlineRow label="Time" value={input.dueTime ? taskTime(input.dueTime) : undefined} icon="time-outline" disabled={busy}
          onPress={() => pick('time')} />
        <Copy tone={dateRequired ? 'error' : 'muted'} accessibilityRole={dateRequired ? 'alert' : undefined}
          accessibilityLiveRegion="polite" variant="caption" style={s.hint}>
          {input.dueDate ? 'Leave time unset to use 11:59 PM.' : 'Choose a date before adding a time.'}
        </Copy>
        {input.dueDate && <GroupAction label="Clear deadline" disabled={busy} onPress={() => update({ dueDate: '', dueTime: null })} />}
        {(errors.dueDate || errors.dueTime) && <Copy accessibilityRole="alert" tone="error">{errors.dueDate ?? errors.dueTime}</Copy>}
      </View>
      <View style={s.section}>
        <View style={[s.row, s.divided, { borderColor: c.border }]}>
          <Copy accessibilityRole="header" style={[s.grow, groupFormStyles.subtitle]}>Assigned members</Copy>
          <Copy variant="caption" tone="muted" accessibilityLiveRegion="polite">{selectionCount} selected</Copy>
        </View>
        {members}
      </View>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: input.priority === 'high', disabled: busy }} disabled={busy}
        style={s.priority} onPress={() => update({ priority: input.priority === 'high' ? 'normal' : 'high' })}>
        <Ionicons name={input.priority === 'high' ? 'checkbox' : 'square-outline'} color={c.action} size={22} />
        <Copy variant="label">High priority</Copy>
      </Pressable>
    </GroupForm>
    {picker === 'date' && <GroupCalendar value={input.dueDate} today={today} reduced={reduced} onCancel={closePicker}
      onConfirm={dueDate => { update({ dueDate }); setDateRequired(false); closePicker(); }} />}
    {picker === 'time' && !!input.dueDate && <WheelTimePicker title="Choose time" value={input.dueTime ?? ''} taskPresentation
      onCancel={closePicker} onConfirm={dueTime => { update({ dueTime }); closePicker(); }} />}
  </>;
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  month: { flex: 1, textAlign: 'center', fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.285%', alignItems: 'center', justifyContent: 'center', minWidth: 0 },
  day: { minHeight: 44, borderWidth: 1, borderRadius: 22, paddingVertical: 3 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 8 }, stacked: { flexDirection: 'column' },
  section: { marginTop: 8 },
  deadline: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  hint: { marginTop: 5 },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 6 },
  priority: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
});
