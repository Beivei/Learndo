import Ionicons from '@expo/vector-icons/Ionicons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Copy, DeviceNote, Feedback, Field, HighPriority, IconButton, Input, useUiColors } from '../../components/ui';
import { space, uiMetrics } from '../../theme/ui-tokens';
import { timeLabel } from '../schedule/model';
import { DEMO_TIME_ZONE, dateKey, deadlineUtc, emptyTaskInput, taskLimits, taskToInput, timeKey, validateTaskInput } from './model';
import type { EditableTask, TaskErrors, TaskInput, TaskStatus } from './model';

type Props = { task: EditableTask | null; busy: boolean; onClose(): void; onSave(input: TaskInput): Promise<boolean>; accountMode?: boolean; timeZone?: string; sharedAssignees?: ReactNode; reduceMotion?: boolean; onCloseWithDraft?(input: TaskInput): void; submissionBlocked?: boolean; optionalDeadline?: boolean };

export function TaskForm({ task, busy, onClose, onSave, accountMode = false, timeZone, sharedAssignees, reduceMotion = false, onCloseWithDraft, submissionBlocked = false, optionalDeadline = false }: Props) {
  const colors = useUiColors();
  const [input, setInput] = useState<TaskInput>(() => task ? taskToInput(task) : emptyTaskInput());
  const [errors, setErrors] = useState<TaskErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const saving = useRef(false);
  const scroll = useRef<ScrollView>(null);
  const zone = task?.timeZone ?? timeZone ?? DEMO_TIME_ZONE;
  const pickerDate = new Date(deadlineUtc(input.dueDate || dateKey(new Date(), zone), input.dueTime, zone) ?? new Date().toISOString());

  function change<K extends keyof TaskInput>(key: K, value: TaskInput[K]) {
    setInput(p => ({ ...p, [key]: value }));
    setErrors(p => ({ ...p, [key]: undefined }));
    setSaveError(null);
  }

  async function save() {
    if (busy || saving.current || submissionBlocked) return;
    const found = validateTaskInput(input, optionalDeadline);
    setErrors(found);
    if (Object.keys(found).length) { scroll.current?.scrollTo({ y: 0, animated: false }); return; }
    Keyboard.dismiss();
    saving.current = true;
    try {
      if (!await onSave(input)) setSaveError('Please wait for your task list to finish loading, then try again.');
    } catch {
      setSaveError(accountMode ? 'Your change could not be confirmed. Reconnect and refresh your task list before trying again.' : 'Your changes could not be saved. Your previous tasks are still safe. Please try again.');
    } finally { saving.current = false; }
  }

  function close() {
    if (busy || saving.current) return;
    if (onCloseWithDraft) onCloseWithDraft(input);
    else onClose();
  }

  function textField(key: 'title' | 'description' | 'subjectCode' | 'subjectName', label: string, hint: string, placeholder: string, multiline = false) {
    return <Field key={key} label={label} hint={hint} error={errors[key]}
      counter={`${[...input[key].trim()].length}/${taskLimits[key]}`}>
      <Input accessibilityLabel={label} accessibilityHint={hint} editable={!busy} value={input[key]} onChangeText={v => change(key, v)}
        placeholder={placeholder} multiline={multiline} autoCapitalize={key === 'subjectCode' ? 'none' : 'sentences'}
        invalid={!!errors[key]} style={multiline ? styles.multiline : undefined} />
    </Field>;
  }

  return <Modal visible animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={close}>
    <SafeAreaView accessibilityViewIsModal style={[styles.safe, { backgroundColor: colors.surface }]} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style={colors.dark ? 'light' : 'dark'} />
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.header, { borderColor: colors.border }]}>
          <View style={styles.fill}><Copy variant="caption" tone="action">YOUR TASK</Copy>
            <Copy variant="heading" accessibilityRole="header">{sharedAssignees ? task ? 'Edit shared task' : 'Add shared task' : task ? 'Edit task' : 'Add task'}</Copy></View>
          <IconButton icon="close" label="Cancel task changes" disabled={busy} onPress={close} />
        </View>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
          <DeviceNote>{accountMode ? 'Saved to your account. Required fields are marked *.' : 'Saved on this device. Required fields are marked *.'}</DeviceNote>
          <View style={styles.section}>
            <Copy variant="heading" accessibilityRole="header">The essentials</Copy>
            {textField('title', 'Task title *', 'Give your assignment or deadline a recognizable name.', 'e.g. Finish the programming lab')}
            <Field label={optionalDeadline ? "Due date (optional)" : "Due date *"} hint={optionalDeadline ? "Leave blank for no due date." : "Your deadline helps order your tasks and show what needs attention."} error={errors.dueDate}>
              <Pressable accessibilityRole="button" accessibilityLabel="Choose due date" accessibilityState={{ disabled: busy }} disabled={busy}
                onPress={() => { Keyboard.dismiss(); setPicker('date'); }}
                style={[styles.dateButton, { borderColor: errors.dueDate ? colors.error : colors.outline }]}>
                <Copy>{input.dueDate || (optionalDeadline ? 'No due date' : 'Choose a date')}</Copy><Ionicons name="calendar-outline" size={22} color={colors.action} />
              </Pressable>
            </Field>
            <Field label="Due time (optional)" hint="Leave the time unset to use 11:59 PM (Default)." error={errors.dueTime}>
              <Pressable accessibilityRole="button" accessibilityLabel="Choose due time" accessibilityState={{ disabled: busy }} disabled={busy || optionalDeadline && !input.dueDate}
                onPress={() => { Keyboard.dismiss(); setPicker('time'); }} style={[styles.dateButton, { borderColor: colors.outline }]}>
                <Copy>{input.dueTime === null ? optionalDeadline ? 'No time selected' : '11:59 PM (Default)' : timeLabel(input.dueTime)}</Copy>
                <Ionicons name="time-outline" size={22} color={colors.action} />
              </Pressable>
              {input.dueTime !== null && <Button label={optionalDeadline ? "Clear time" : "Use default time (11:59 PM)"} variant="quiet" disabled={busy} onPress={() => change('dueTime', null)} />}
              {optionalDeadline && !!input.dueDate && <Button label="Clear deadline" variant="quiet" disabled={busy}
                onPress={() => { change('dueDate', ''); change('dueTime', null); }} />}
              <Copy variant="caption" tone="muted">{accountMode ? `Dates and times use ${zone}.` : `Dates and times use ${zone} in this local demo.`}</Copy>
            </Field>
          </View>

          <View style={[styles.section, styles.separated, { borderColor: colors.border }]}>
            <Copy variant="heading" accessibilityRole="header">Add context</Copy>
            <Copy tone="muted">Optional details help you recognize the work. They do not create a class meeting.</Copy>
            {!sharedAssignees && textField('subjectCode', 'Subject code (optional)', 'Use it to recognize and filter related tasks.', 'e.g. OOPRGR')}
            {!sharedAssignees && textField('subjectName', 'Subject name (optional)', 'Add a readable subject label if useful.', 'e.g. Object Oriented Programming')}
            {textField('description', 'Description (optional)', 'Keep instructions or a useful note with this task.', 'What do you need to remember?', true)}
          </View>

          <View style={[styles.section, styles.separated, { borderColor: colors.border }]}>
            <Copy variant="heading" accessibilityRole="header">Priority and progress</Copy>
            <Pressable accessibilityRole="checkbox" accessibilityLabel="High priority" accessibilityState={{ checked: input.priority === 'high', disabled: busy }}
              disabled={busy} onPress={() => change('priority', input.priority === 'high' ? 'normal' : 'high')} style={styles.priority}>
              <Ionicons name={input.priority === 'high' ? 'checkbox' : 'square-outline'} size={26} color={colors.action} />
              <Copy variant="label" style={styles.fill}>High priority</Copy><HighPriority />
            </Pressable>
            <Copy variant="caption" tone="muted">Normal unless selected. The blue star marks importance; deadline colors show urgency.</Copy>
            {sharedAssignees || <Field label="Status">
              <View style={styles.statuses}>
                {([['pending', 'Pending'], ['inProgress', 'In Progress'], ['completed', 'Completed']] as [TaskStatus, string][]).map(([value, label]) => <Pressable
                  key={value} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: input.status === value, disabled: busy }}
                  disabled={busy} onPress={() => change('status', value)} style={[styles.status, { borderColor: colors.outline, backgroundColor: input.status === value ? colors.primary : colors.surface }]}>
                  <Copy variant="label" style={{ color: input.status === value ? colors.onPrimary : colors.text }}>{label}</Copy>
                </Pressable>)}
              </View>
              {errors.status && <Copy tone="error" accessibilityRole="alert">{errors.status}</Copy>}
            </Field>}
          </View>
          {saveError && <Feedback message={saveError} error />}
        </ScrollView>
        <View style={[styles.footer, { borderColor: colors.border }]}>
          {Object.values(errors).some(Boolean) && <Copy variant="label" tone="error" accessibilityRole="alert">Please check the highlighted fields.</Copy>}
          <Button label={task ? 'Save changes' : 'Add task'} busy={busy} disabled={submissionBlocked} onPress={() => void save()} />
        </View>
      </KeyboardAvoidingView>
      {picker && <DateTimePicker value={pickerDate} mode={picker} timeZoneName={zone} onChange={(event, selected) => {
        const mode = picker;
        setPicker(null);
        if (event.type === 'set' && selected) {
          if (mode === 'date') change('dueDate', dateKey(selected, zone));
          else change('dueTime', timeKey(selected, zone));
        }
      }} />}
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  safe: { flex: 1 }, fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: 20, paddingVertical: space.md, borderBottomWidth: 1 },
  form: { padding: 20, paddingBottom: space.xl, gap: space.xl }, section: { gap: space.lg },
  separated: { paddingTop: space.xl, borderTopWidth: 1 }, multiline: { minHeight: 104, textAlignVertical: 'top' },
  dateButton: { minHeight: uiMetrics.touch, borderWidth: 1, padding: space.md, borderRadius: uiMetrics.radius, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  priority: { minHeight: uiMetrics.touch, flexDirection: 'row', alignItems: 'center', gap: space.md },
  statuses: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  status: { minHeight: uiMetrics.touch, minWidth: uiMetrics.touch, justifyContent: 'center', padding: space.md, borderWidth: 1, borderRadius: uiMetrics.radius },
  footer: { padding: space.lg, borderTopWidth: 1, gap: space.sm },
});
