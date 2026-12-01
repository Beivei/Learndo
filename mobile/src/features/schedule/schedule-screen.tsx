import { usePresentation } from '../../theme/presentation';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Screen } from '../../components/screen';
import { DEMO_TIME_ZONE } from '../../lib/calendar-time';
import { classicBlue } from '../../theme/classic-blue';
import { ClassCard } from './class-card';
import { ClassForm } from './class-form';
import { classesForDay, initialDay, timeLabel, weekdays } from './model';
import type { ClassInput, ClassRecord, ScheduleDay } from './model';
import { useSchedule } from './use-schedule';

export function ScheduleDemoScreen() {
  const { styles, ink, theme } = usePresentation(baseStyles);
  const { classes, loading, busy, error, refresh, change } = useSchedule();
  const [day, setDay] = useState<ScheduleDay>(() => initialDay());
  const [editing, setEditing] = useState<ClassRecord | null | undefined>(undefined);
  const shown = useMemo(() => classesForDay(classes, day), [classes, day]);
  const dayName = weekdays.find(d => d.value === day)?.name ?? 'Monday';
  const disabled = loading || busy || !!error;

  function remove(item: ClassRecord) {
    Alert.alert('Delete this meeting?', `${item.courseCode} · ${weekdays.find(d => d.value === item.dayOfWeek)?.name} · ${timeLabel(item.startTime)}–${timeLabel(item.endTime)}\n\nOther meetings of this subject will stay unchanged.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        void change(repo => repo.remove(item.id)).catch(() => Alert.alert('Could not save', 'This meeting could not be deleted. Your previous schedule has been kept. Please try again.'));
      } },
    ]);
  }

  async function save(input: ClassInput, acceptedConflicts?: string) {
    const saved = await change(repo => editing ? repo.update(editing.id, input, acceptedConflicts) : repo.create(input, acceptedConflicts));
    if (saved) { setDay(input.dayOfWeek); setEditing(undefined); }
    return saved;
  }

  return (
    <Screen title="Schedule" subtitle={`Your weekly classes · ${DEMO_TIME_ZONE}`} home scroll={false}>
      <View style={styles.fill}>
        <View style={styles.demo}><Ionicons name="phone-portrait-outline" size={16} color={ink(classicBlue.colors.primary)} /><Text style={styles.demoText}>Demo schedule · Saved on this device</Text></View>
        <View style={styles.days}>
          {weekdays.map(d => <Pressable accessibilityRole="tab" accessibilityLabel={`${d.name} classes`} accessibilityState={{ selected: day === d.value }} onPress={() => setDay(d.value)} key={d.value}
            style={[styles.day, day === d.value && styles.selectedDay]}><Text style={[styles.dayText, day === d.value && styles.selectedDayText]}>{d.short}</Text></Pressable>)}
        </View>
        <View style={styles.toolbar}>
          <Text accessibilityRole="header" style={styles.dayName}>{dayName}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Scan COR, Coming Soon" accessibilityState={{ disabled: true }} disabled style={styles.cor}>
            <Ionicons name="scan-outline" size={17} color={ink(classicBlue.colors.heading)} />
            <View><Text style={styles.corTitle}>Scan COR</Text><Text style={styles.comingSoon}>Coming Soon</Text></View>
          </Pressable>
        </View>
        {loading ? <View style={styles.center}><ActivityIndicator size="large" color={ink(classicBlue.colors.primary)} /><Text style={styles.message}>Loading saved classes…</Text></View>
          : error ? <View style={styles.center}><Text accessibilityRole="alert" style={styles.message}>{error}</Text><Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.retry}><Text style={styles.link}>Try again</Text></Pressable></View>
            : <FlatList style={styles.list} data={shown} keyExtractor={c => c.id} contentContainerStyle={shown.length ? styles.listContent : styles.emptyList}
              renderItem={({ item }) => <ClassCard item={item} disabled={disabled} onEdit={() => setEditing(item)} onDelete={() => remove(item)} />}
              ListEmptyComponent={<View style={styles.center}>
                <Ionicons name="calendar-outline" size={44} color={ink(classicBlue.colors.heading)} />
                <Text accessibilityRole="header" style={styles.emptyTitle}>No classes on {dayName}</Text>
                <Text style={styles.message}>Tap Add New Class to add a meeting, or choose another day.</Text>
              </View>} />}
        <Pressable accessibilityRole="button" accessibilityLabel="Add New Class" accessibilityState={{ disabled }} disabled={disabled} onPress={() => setEditing(null)} style={[styles.add, disabled && styles.disabled]}>
          {busy ? <ActivityIndicator color={ink(classicBlue.colors.heading)} /> : <Ionicons name="add-circle-outline" size={22} color={ink(classicBlue.colors.heading)} />}
          <Text style={styles.addText}>Add New Class</Text>
        </Pressable>
      </View>
      {editing !== undefined && <ClassForm key={editing?.id ?? 'new'} item={editing} day={day} busy={busy} onClose={() => setEditing(undefined)} onSave={save} />}
    </Screen>
  );
}

const baseStyles = StyleSheet.create({
  fill: { flex: 1 }, demo: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#EEF5FF', padding: 9, borderRadius: 10 },
  demoText: { color: classicBlue.colors.primary, fontSize: 12, flexShrink: 1, fontWeight: '600' },
  days: { flexDirection: 'row', justifyContent: 'space-between', gap: 4, marginTop: 14 },
  day: { flex: 1, maxWidth: 48, minHeight: 44, borderRadius: 24, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  selectedDay: { backgroundColor: '#2588EC' }, dayText: { color: classicBlue.colors.text, fontSize: 13 }, selectedDayText: { color: '#FFFFFF', fontWeight: '700' },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginVertical: 12 },
  dayName: { fontSize: 17, fontWeight: '700', color: classicBlue.colors.text }, cor: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, backgroundColor: '#C5DFFF', paddingHorizontal: 10, minHeight: 44 },
  corTitle: { color: classicBlue.colors.heading, fontSize: 12, fontWeight: '700' }, comingSoon: { color: classicBlue.colors.muted, fontSize: 10 },
  list: { flex: 1 }, listContent: { paddingBottom: 4 }, emptyList: { flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20 },
  emptyTitle: { color: classicBlue.colors.heading, fontSize: 19, fontWeight: '700', textAlign: 'center' },
  message: { color: '#24476E', fontSize: 15, lineHeight: 23, textAlign: 'center' }, retry: { padding: 12 }, link: { color: classicBlue.colors.primary, fontWeight: '700' },
  add: { minHeight: 46, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, borderRadius: 8, marginTop: 8, backgroundColor: '#9CCFFF' },
  addText: { color: classicBlue.colors.heading, fontSize: 16, fontWeight: '600' }, disabled: { opacity: 0.5 },
});
