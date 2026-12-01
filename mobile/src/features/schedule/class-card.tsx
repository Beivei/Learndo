import { usePresentation } from '../../theme/presentation';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { classicBlue } from '../../theme/classic-blue';
import { timeLabel } from './model';
import type { ClassRecord } from './model';

type Props = { item: ClassRecord; disabled: boolean; onEdit(): void; onDelete(): void };
export function ClassCard({ item, disabled, onEdit, onDelete }: Props) {
  const { styles, ink, theme } = usePresentation(baseStyles);
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>{item.courseName}</Text>
      <View style={styles.subjectRow}>
        <Text style={styles.subject}>{item.courseCode}</Text>
        {item.professorName && <Text style={styles.professor}>{item.professorName}</Text>}
      </View>
      <Text style={styles.time}>{timeLabel(item.startTime)} – {timeLabel(item.endTime)}</Text>
      {item.room && <Text style={styles.room}>{item.room}</Text>}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${item.source === 'section' ? 'Open Class Group for' : 'Edit'} ${item.courseCode} meeting`} onPress={onEdit} disabled={disabled} style={styles.action}>
          <Ionicons name="create-outline" size={23} color={ink(classicBlue.colors.text)} />
        </Pressable>
        {item.source !== 'section' && <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${item.courseCode} meeting`} onPress={onDelete} disabled={disabled} style={styles.action}>
          <Ionicons name="trash-outline" size={22} color={ink(classicBlue.colors.text)} />
        </Pressable>}
      </View>
    </View>
  );
}
const baseStyles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 20, marginBottom: 12 },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '800', color: classicBlue.colors.text },
  subjectRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  subject: { fontSize: 15, color: classicBlue.colors.text }, professor: { fontSize: 15, color: classicBlue.colors.muted },
  time: { fontSize: 16, color: classicBlue.colors.heading, marginTop: 12, fontWeight: '600' },
  room: { fontSize: 15, lineHeight: 22, color: classicBlue.colors.heading, marginTop: 4 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end' }, action: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
