import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Copy, HighPriority, IconButton, StatusLabel, Surface, useUiColors } from '../../components/ui';
import { space, uiMetrics } from '../../theme/ui-tokens';
import { dueLabel, subjectLabel } from './model';
import type { TaskRecord } from './model';
import { taskStatusLabel } from './presentation';

type Props = { task: TaskRecord; now: Date; disabled: boolean; onToggle(): void; onEdit(): void; onDelete(): void };

export function TaskCard({ task, now, disabled, onToggle, onEdit, onDelete }: Props) {
  const colors = useUiColors(), complete = task.status === 'completed';
  return <Surface style={styles.card}>
    <View style={styles.top}>
      <Pressable accessibilityRole="checkbox" accessibilityLabel={`${complete ? 'Undo completion of' : 'Complete'} ${task.title}`}
        accessibilityState={{ checked: complete, disabled }} onPress={onToggle} disabled={disabled}
        style={({ pressed }) => [styles.checkbox, { opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }]}>
        <Ionicons name={complete ? 'checkbox' : 'square-outline'} size={27} color={colors.action} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Review task: ${task.title}`} disabled={disabled} onPress={onEdit} style={styles.copy}>
        <Copy style={[styles.title, complete && styles.completed]}>{task.title}</Copy>
        {task.priority === 'high' && <HighPriority />}
        <Copy variant="caption" tone="muted">{subjectLabel(task)}</Copy>
      </Pressable>
    </View>
    <View style={styles.details}>
      <StatusLabel {...taskStatusLabel(task, now)} />
      <Copy variant="caption">Due: {dueLabel(task, now)}</Copy>
      {task.description && <Copy variant="caption" tone="muted" numberOfLines={2}>{task.description}</Copy>}
      {task.status === 'inProgress' && <Copy variant="label" tone="action">In Progress</Copy>}
    </View>
    <View style={[styles.actions, { borderColor: colors.border }]}>
      <Button label={task.sharedSource ? 'Open group' : 'Edit task'} icon="create-outline" variant="quiet" disabled={disabled} onPress={onEdit} accessibilityLabel={`${task.sharedSource ? 'Open group for' : 'Edit'} ${task.title}`} />
      {task.sharedSource ? <Copy variant="caption" tone="muted">{task.sharedSource.kind === 'custom' ? 'Your contribution · 0 personal points' : 'Class task · one first-completion reward'}</Copy> : <IconButton icon="trash-outline" label={`Delete ${task.title}`} disabled={disabled} onPress={onDelete} />}
    </View>
  </Surface>;
}

const styles = StyleSheet.create({
  card: { padding: space.md, gap: space.sm, marginBottom: space.md },
  top: { flexDirection: 'row', gap: space.xs }, checkbox: { minWidth: uiMetrics.touch, minHeight: uiMetrics.touch, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  copy: { flex: 1, minHeight: uiMetrics.touch, paddingTop: space.sm, gap: space.xs }, title: { fontSize: 17, lineHeight: 25, fontWeight: '600' },
  completed: { textDecorationLine: 'line-through' }, details: { paddingHorizontal: space.sm, gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: space.sm, borderTopWidth: 1, marginTop: space.xs },
});
