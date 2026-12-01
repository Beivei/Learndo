import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Copy, IconButton, useUiColors } from '../../components/ui';
import { useAccessibleMotion } from '../student-profile/motion';
import { weekdays } from './model';

type Icon = ComponentProps<typeof Ionicons>['name'];

export function ScheduleHeader({ title, onBack, action, divided, disabled }: {
  title: string; onBack(): void; action?: ReactNode; divided?: boolean; disabled?: boolean;
}) {
  const colors = useUiColors();
  return <View style={[styles.header, divided && { borderBottomWidth: 1, borderColor: colors.border }]}>
    <IconButton icon="chevron-back" label="Back" disabled={disabled} onPress={onBack} />
    <Copy accessibilityRole="header" style={styles.headerTitle}>{title}</Copy>
    {action}
  </View>;
}

export function ScheduleFooter({ children, divided = true }: PropsWithChildren<{ divided?: boolean }>) {
  const colors = useUiColors();
  return <View style={[styles.footer, { backgroundColor: colors.background }, divided && { borderTopWidth: 1, borderColor: colors.border }]}>{children}</View>;
}

export function ScheduleAction({ label, onPress, disabled, destructive, style, accessibilityLabel }: {
  label: string; onPress(): void; disabled?: boolean; destructive?: boolean; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.textAction, style, { opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }]}>
    <Copy tone={destructive ? 'error' : 'action'} style={styles.actionLabel}>{label}</Copy>
  </Pressable>;
}

export function ScheduleActionRow({ label, description, icon, destructive, disabled, selected, onPress }: {
  label: string; description?: string; icon?: Icon; destructive?: boolean; disabled?: boolean; selected?: boolean; onPress(): void;
}) {
  const colors = useUiColors();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled, selected }} onPress={onPress} disabled={disabled}
    style={({ pressed }) => [styles.actionRow, { borderColor: colors.border, opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }]}>
    {icon && <Ionicons name={icon} size={20} color={colors.action} />}
    <View style={styles.grow}>
      <Copy tone={destructive ? 'error' : selected ? 'action' : 'text'} style={styles.rowTitle}>{label}</Copy>
      {!!description && <Copy tone="muted" style={styles.secondary}>{description}</Copy>}
    </View>
    {icon && <Ionicons name="chevron-forward" size={16} color={colors.muted} />}
    {selected && <Ionicons name="checkmark" size={20} color={colors.action} />}
  </Pressable>;
}

export function ScheduleSheet({ title, children, onClose, hideClose = false }: PropsWithChildren<{ title: string; onClose(): void; hideClose?: boolean }>) {
  const colors = useUiColors(), { reduced } = useAccessibleMotion();
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onClose}>
    <View style={styles.dim}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
      <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.sheet, { backgroundColor: colors.surface }]} accessibilityViewIsModal>
        <View style={styles.sheetHeader}><Copy accessibilityRole="header" style={styles.sheetTitle}>{title}</Copy>{!hideClose && <IconButton icon="close" label="Close" onPress={onClose} />}</View>
        {children}
      </SafeAreaView>
    </View>
  </Modal>;
}

export function ScheduleOverlay({ title, onClose, children }: PropsWithChildren<{ title: string; onClose(): void }>) {
  return <ScheduleSheet title={title} onClose={onClose}>
    <ScrollView bounces={false} showsVerticalScrollIndicator={false} style={styles.sheetScroll}>{children}</ScrollView>
  </ScheduleSheet>;
}

export function ScheduleDaySheet({ value, onChoose, onClose }: { value: number; onChoose(value: number): void; onClose(): void }) {
  return <ScheduleOverlay title="Choose day" onClose={onClose}>
    {weekdays.map(day => <ScheduleActionRow key={day.value} label={day.name} selected={value === day.value} onPress={() => onChoose(day.value)} />)}
  </ScheduleOverlay>;
}

export function ScheduleSelectField({ value, label, onPress, invalid, disabled }: {
  value: string; label: string; onPress(): void; invalid?: boolean; disabled?: boolean;
}) {
  const colors = useUiColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + value} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.select, { backgroundColor: colors.surface, borderColor: invalid ? colors.error : colors.outline, opacity: disabled ? 0.55 : pressed ? 0.8 : 1 }]}>
    <Copy style={styles.selectLabel}>{value}</Copy>
  </Pressable>;
}

export const scheduleVisual = StyleSheet.create({
  page: { flex: 1 },
  formBody: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24, gap: 12 },
  heading: { fontSize: 26, lineHeight: 30, fontWeight: '800' },
  sectionTitle: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
  input: { minHeight: 48, borderRadius: 8, borderWidth: 1.5, paddingHorizontal: 12, paddingVertical: 10 },
  meetingPanel: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  times: { flexDirection: 'row', gap: 10 },
  timeField: { flex: 1, minWidth: 0 },
  primary: { borderRadius: 10 },
  secondary: { fontSize: 14, lineHeight: 19 },
});

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 8, gap: 4 },
  headerTitle: { flex: 1, fontSize: 18, lineHeight: 23, fontWeight: '700' },
  footer: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 16, gap: 4 },
  textAction: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, justifyContent: 'center', alignItems: 'center' },
  actionLabel: { fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  actionRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1 },
  rowTitle: { fontSize: 16, lineHeight: 20, fontWeight: '700' },
  secondary: { fontSize: 14, lineHeight: 19 },
  dim: { flex: 1, backgroundColor: 'rgba(5,10,30,0.55)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sheetTitle: { fontSize: 20, lineHeight: 25, fontWeight: '700', flex: 1 },
  sheetScroll: { flexGrow: 0 },
  select: { minHeight: 48, borderRadius: 8, borderWidth: 1.5, paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center' },
  selectLabel: { fontSize: 16, lineHeight: 20, fontWeight: '500' },
});
