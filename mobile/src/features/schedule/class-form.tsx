import { usePresentation } from '../../theme/presentation';
import Ionicons from '@expo/vector-icons/Ionicons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DEMO_TIME_ZONE, dateKey, deadlineUtc, timeKey } from '../../lib/calendar-time';
import { classicBlue } from '../../theme/classic-blue';
import { classLimits, classToInput, emptyClassInput, timeLabel, validateClassInput, weekdays } from './model';
import type { ClassErrors, ClassInput, ClassRecord, ScheduleDay } from './model';
import { ScheduleConflictError } from './conflict';

type Props = { accountMode?: boolean; timeZone?: string; item: ClassRecord | null; day: ScheduleDay; busy: boolean; onClose(): void; onSave(input: ClassInput, acceptedConflicts?: string): Promise<boolean> };
type Review = { input: ClassInput; conflicts: ClassRecord[]; token: string };

export function ClassForm({ item, day, busy, onClose, onSave, accountMode = false, timeZone = DEMO_TIME_ZONE }: Props) {
  const { styles, ink, theme } = usePresentation(baseStyles);
  const [input, setInput] = useState<ClassInput>(() => item ? classToInput(item) : emptyClassInput(day));
  const [errors, setErrors] = useState<ClassErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [picker, setPicker] = useState<'startTime' | 'endTime' | null>(null);
  const [review, setReview] = useState<Review | null>(null);

  function change<K extends keyof ClassInput>(key: K, value: ClassInput[K]) {
    setInput(p => ({ ...p, [key]: value }));
    setErrors(p => ({ ...p, [key]: undefined }));
    setSaveError(null);
    setReview(null);
  }

  async function save(accepted?: Review) {
    const proposed = accepted?.input ?? input;
    const found = validateClassInput(proposed);
    setErrors(found);
    if (Object.keys(found).length) return;
    Keyboard.dismiss();
    setSaveError(null);
    try {
      if (!await onSave(proposed, accepted?.token)) setSaveError('Please wait for your schedule to load, then try again.');
    } catch (e) {
      if (e instanceof ScheduleConflictError) setReview({ input: { ...proposed }, conflicts: e.conflicts, token: e.reviewToken });
      else setSaveError('Your class could not be saved. Your previous schedule has been kept. Please try again.');
    }
  }

  function close() {
    if (busy) return;
    if (review) { setReview(null); setSaveError(null); }
    else onClose();
  }

  function field(key: 'courseCode' | 'courseName' | 'professorName' | 'room', label: string, placeholder: string) {
    return <View style={styles.field} key={key}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} editable={!busy} value={input[key]} onChangeText={v => change(key, v)} placeholder={placeholder}
        placeholderTextColor={ink("#63748B")} autoCapitalize={key === 'courseCode' ? 'none' : 'sentences'} style={[styles.input, !!errors[key] && styles.invalid]} />
      <Text style={styles.counter}>{[...input[key].trim()].length}/{classLimits[key]}</Text>
      {errors[key] && <Text accessibilityRole="alert" style={styles.error}>{errors[key]}</Text>}
    </View>;
  }

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.safe}>
        <StatusBar style={theme.dark ? "light" : "dark"} />
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.heading}>{review ? 'Schedule conflict' : item ? 'Edit Class' : 'Add Class'}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={review ? 'Return to class form' : 'Cancel class changes'} disabled={busy} onPress={close} style={styles.close}>
              <Ionicons name="close" size={26} color={ink(classicBlue.colors.primary)} />
            </Pressable>
          </View>
          {review ? <ScrollView contentContainerStyle={styles.form}>
            <Ionicons name="warning-outline" size={40} color="#8E5A00" />
            <Text accessibilityRole="alert" style={styles.reviewTitle}>These times overlap</Text>
            <Text style={styles.copy}>{review.input.courseCode} · {weekdays.find(d => d.value === review.input.dayOfWeek)?.name} · {timeLabel(review.input.startTime)} – {timeLabel(review.input.endTime)}</Text>
            <Text style={styles.copy}>Your class overlaps the following meeting{review.conflicts.length === 1 ? '' : 's'}:</Text>
            {review.conflicts.map(c => <View key={c.id} style={styles.conflict}>
              <Text style={styles.label}>{c.courseCode} · {c.courseName}</Text>
              <Text style={styles.copy}>{timeLabel(c.startTime)} – {timeLabel(c.endTime)}{c.room ? ` · ${c.room}` : ''}</Text>
            </View>)}
            <Text style={styles.copy}>You can change the times or save this overlap. Your other classes will stay unchanged.</Text>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setReview(null); setSaveError(null); }} style={styles.changeTimes}><Text style={styles.link}>Change times</Text></Pressable>
            {saveError && <Text accessibilityRole="alert" style={styles.error}>{saveError}</Text>}
          </ScrollView> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
            <Text style={styles.hint}>{accountMode ? 'Saved securely to your account' : 'Demo class · Saved on this device'}</Text>
            <Text style={styles.hint}>{item ? 'Changes apply only to this meeting.' : 'One meeting per entry. Add another class for a different day.'}</Text>
            {field('courseCode', 'Subject code *', 'e.g. OOPRGR')}
            {field('courseName', 'Subject name *', 'e.g. Object Oriented Programming')}
            {field('professorName', 'Professor (optional)', 'e.g. Prof. Dorin')}
            <View style={styles.field}>
              <Text style={styles.label}>Day *</Text>
              <View style={styles.days}>
                {weekdays.map(d => <Pressable accessibilityRole="radio" accessibilityLabel={d.name} accessibilityState={{ selected: input.dayOfWeek === d.value }} disabled={busy} key={d.value}
                  onPress={() => change('dayOfWeek', d.value)} style={[styles.day, input.dayOfWeek === d.value && styles.selected]}>
                  <Text style={[styles.dayText, input.dayOfWeek === d.value && styles.selectedText]}>{d.short}</Text>
                </Pressable>)}
              </View>
              {errors.dayOfWeek && <Text accessibilityRole="alert" style={styles.error}>{errors.dayOfWeek}</Text>}
            </View>
            {(['startTime', 'endTime'] as const).map(key => <View style={styles.field} key={key}>
              <Text style={styles.label}>{key === 'startTime' ? 'Start time *' : 'End time *'}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={key === 'startTime' ? 'Choose start time' : 'Choose end time'} disabled={busy}
                onPress={() => { Keyboard.dismiss(); setPicker(key); }} style={[styles.timeButton, !!errors[key] && styles.invalid]}>
                <Text style={styles.copy}>{input[key] ? timeLabel(input[key]) : 'Choose a time'}</Text>
                <Ionicons name="time-outline" size={23} color={ink(classicBlue.colors.primary)} />
              </Pressable>
              {errors[key] && <Text accessibilityRole="alert" style={styles.error}>{errors[key]}</Text>}
            </View>)}
            <Text style={styles.hint}>Weekly class times use {timeZone}{accountMode ? '.' : ' in this demo.'}</Text>
            {field('room', 'Room / location (optional)', 'e.g. BLDG 2 413 or HPSB 1004')}
            {saveError && <Text accessibilityRole="alert" style={styles.error}>{saveError}</Text>}
          </ScrollView>}
          <View style={styles.footer}>
            {Object.values(errors).some(Boolean) && <Text accessibilityRole="alert" style={styles.error}>Please check the highlighted fields.</Text>}
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => void save(review ?? undefined)} style={[styles.save, busy && styles.disabled]}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>{review ? 'Save Anyway' : item ? 'Save Changes' : 'Add Class'}</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
        {picker && <DateTimePicker mode="time" timeZoneName={timeZone}
          value={new Date(deadlineUtc(dateKey(new Date(), timeZone), input[picker] || (picker === 'startTime' ? '08:00' : '09:00'), timeZone) ?? new Date().toISOString())}
          onChange={(event, selected) => { const key = picker; setPicker(null); if (event.type === 'set' && selected) change(key, timeKey(selected, timeZone)); }} />}
      </SafeAreaView>
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' }, fill: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingLeft: 24, paddingRight: 12, borderBottomWidth: 1, borderColor: classicBlue.colors.border },
  heading: { color: classicBlue.colors.primary, fontSize: 24, fontWeight: '800' }, close: { padding: 12, minHeight: 48 },
  form: { padding: 24, gap: 16 }, field: { gap: 6 }, label: { color: classicBlue.colors.text, fontSize: 15, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#9CB5D6', borderRadius: 10, padding: 12, minHeight: 48, fontSize: 16, color: classicBlue.colors.text },
  counter: { color: classicBlue.colors.muted, fontSize: 12, textAlign: 'right' }, hint: { color: classicBlue.colors.muted, fontSize: 13, lineHeight: 20 },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, day: { minWidth: 52, minHeight: 44, borderWidth: 1, borderColor: '#9CB5D6', borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  dayText: { color: classicBlue.colors.text, fontSize: 14 }, selected: { backgroundColor: classicBlue.colors.primary, borderColor: classicBlue.colors.primary }, selectedText: { color: '#FFFFFF', fontWeight: '700' },
  timeButton: { minHeight: 48, padding: 12, borderWidth: 1, borderColor: '#9CB5D6', borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  copy: { fontSize: 15, lineHeight: 23, color: classicBlue.colors.text }, error: { color: '#A51424', fontSize: 14, lineHeight: 21 }, invalid: { borderColor: '#A51424' },
  footer: { padding: 16, borderTopWidth: 1, borderColor: classicBlue.colors.border }, save: { minHeight: 50, borderRadius: 12, backgroundColor: classicBlue.colors.primary, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' }, disabled: { opacity: 0.6 },
  reviewTitle: { fontSize: 23, fontWeight: '800', color: classicBlue.colors.text }, conflict: { padding: 14, borderRadius: 12, backgroundColor: '#EEF5FF', gap: 6 },
  changeTimes: { minHeight: 44, justifyContent: 'center' }, link: { color: classicBlue.colors.primary, fontWeight: '700', fontSize: 16 },
});
