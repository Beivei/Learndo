import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import { useRef } from 'react';
import { AccessibilityInfo, findNodeHandle, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Copy, useUiColors } from '../../components/ui';
import { useAccessibleMotion } from '../student-profile/motion';

type Icon = ComponentProps<typeof Ionicons>['name'];

export function TasksButton({ label, icon, tone = 'primary', disabled, onPress, style, onlyIcon, focusRef }: {
  label: string; icon?: Icon; tone?: 'primary' | 'outline' | 'danger' | 'quiet';
  disabled?: boolean; onPress(): void; style?: StyleProp<ViewStyle>; onlyIcon?: boolean;
  focusRef?: React.Ref<View>;
}) {
  const colors = useUiColors();
  const filled = tone === 'primary' || tone === 'danger';
  const foreground = tone === 'danger' ? '#FFFFFF' : filled ? colors.onPrimary : colors.action;
  return <Pressable ref={focusRef} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
    onPress={onPress} style={({ pressed }) => [styles.button, {
      backgroundColor: tone === 'danger' ? '#AD2117' : filled ? colors.primary : 'transparent',
      borderColor: tone === 'outline' ? colors.action : 'transparent',
      opacity: disabled ? 0.48 : pressed ? 0.75 : 1,
    }, style]}>
    {icon && <Ionicons accessible={false} name={icon} size={20} color={foreground} />}
    {!onlyIcon && <Copy variant="label" style={{ color: foreground, textAlign: 'center' }}>{label}</Copy>}
  </Pressable>;
}

export function TasksHeader({ title, icon, close, action }: {
  title: string; icon: Icon; close(): void; action?: ReactNode;
}) {
  return <View style={styles.header}>
    <TasksButton label={icon === 'close' ? 'Close' : 'Back'} icon={icon} onlyIcon tone="quiet" onPress={close} style={styles.icon} />
    <Copy accessibilityRole="header" variant="heading" style={styles.grow}>{title}</Copy>
    {action}
  </View>;
}

export function TasksFooter({ children }: PropsWithChildren) {
  const colors = useUiColors();
  return <View style={[styles.footer, { borderColor: colors.border, backgroundColor: colors.background }]}>{children}</View>;
}

export function TasksPage({ children, onClose }: PropsWithChildren<{ onClose(): void }>) {
  const colors = useUiColors();
  return <Modal visible animationType="none" onRequestClose={onClose}>
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.page, { backgroundColor: colors.background }]} accessibilityViewIsModal>
      {children}
    </SafeAreaView>
  </Modal>;
}

export function TasksSheet({ title, children, footer, onClose, centered = false, menu = false, onShow, scrollRef }: PropsWithChildren<{
  title: string; footer?: ReactNode; onClose(): void; centered?: boolean; menu?: boolean; onShow?(): void; scrollRef?: React.Ref<ScrollView>;
}>) {
  const colors = useUiColors(), { reduced } = useAccessibleMotion();
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onClose} onShow={onShow}>
    <View style={[styles.scrim, centered && styles.centered, menu && styles.menuScrim]}>
      <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={onClose} />
      <SafeAreaView edges={menu ? ['top', 'right'] : ['bottom', 'left', 'right']} style={[styles.sheet, centered && styles.dialog, menu && styles.menu, { backgroundColor: colors.surface }]} accessibilityViewIsModal>
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" style={styles.sheetScroll}>
          {!menu && <Copy accessibilityRole="header" variant="heading" style={styles.sheetTitle}>{title}</Copy>}
          {children}
          {centered && footer && <View style={styles.sheetFooter}>{footer}</View>}
        </ScrollView>
        {!centered && footer && <View style={styles.sheetFooter}>{footer}</View>}
      </SafeAreaView>
    </View>
  </Modal>;
}

export type TaskPrompt = { title: string; message: string; safe: string; accept: string; danger?: boolean; proceed(): void };
export function TasksConfirm({ prompt, onDismiss }: { prompt: TaskPrompt; onDismiss(): void }) {
  const safe = useRef<View>(null);
  const safeButton = <TasksButton focusRef={safe} label={prompt.safe} tone={prompt.danger ? 'primary' : 'outline'} onPress={onDismiss} />;
  const acceptButton = <TasksButton label={prompt.accept} tone={prompt.danger ? 'danger' : 'primary'} onPress={() => { onDismiss(); prompt.proceed(); }} />;
  return <TasksSheet title={prompt.title} centered onClose={onDismiss} onShow={() => {
    const node = findNodeHandle(safe.current);
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  }} footer={prompt.danger ? <>{safeButton}{acceptButton}</> : <>{acceptButton}{safeButton}</>}>
    <Copy tone="muted">{prompt.message}</Copy>
  </TasksSheet>;
}

export function TaskSelect({ label, value, icon = 'chevron-down', invalid, disabled, onPress, focusRef }: {
  label: string; value: string; icon?: Icon; invalid?: boolean; disabled?: boolean;
  onPress(): void; focusRef?: React.Ref<View>;
}) {
  const colors = useUiColors();
  return <Pressable ref={focusRef} accessibilityRole="button" accessibilityLabel={label + ', ' + value} accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress} style={[styles.select, { backgroundColor: colors.surface, borderColor: invalid ? colors.error : colors.outline }]}>
    <Copy variant="label" style={styles.grow}>{value}</Copy>
    <Ionicons name={icon} size={16} color={colors.muted} accessible={false} />
  </Pressable>;
}

export function TaskNotice({ text, detail, onCheck, busy }: { text: string; detail?: string; onCheck?(): void; busy?: boolean }) {
  const colors = useUiColors();
  return <View style={[styles.notice, { backgroundColor: colors.subtle, borderColor: colors.action }]} accessibilityLiveRegion="polite">
    <Copy variant="label">{text}</Copy>
    {detail && <Copy variant="caption" tone="muted">{detail}</Copy>}
    {onCheck && <TasksButton style={{ alignSelf: 'flex-start' }} label="Check latest status" onPress={onCheck} disabled={busy} />}
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  header: { paddingHorizontal: 8, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 6 },
  icon: { width: 48, paddingHorizontal: 0 },
  button: { minHeight: 48, minWidth: 48, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 10, gap: 6 },
  scrim: { flex: 1, backgroundColor: 'rgba(10,20,48,0.50)', justifyContent: 'flex-end' },
  centered: { justifyContent: 'center', padding: 16 },
  sheet: { maxHeight: '90%', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  dialog: { alignSelf: 'center', width: '100%', maxWidth: 420, borderRadius: 22 },
  menuScrim: { justifyContent: 'flex-start', alignItems: 'flex-end', paddingTop: 50, paddingRight: 16, backgroundColor: 'transparent' },
  menu: { maxWidth: '85%', minWidth: 156, borderRadius: 10, paddingHorizontal: 7, paddingTop: 3, paddingBottom: 3, elevation: 6 },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetTitle: { marginBottom: 8 },
  sheetFooter: { paddingTop: 12, gap: 8 },
  select: { minHeight: 48, borderRadius: 9, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 6 },
  notice: { borderWidth: 1.5, borderRadius: 12, padding: 12, gap: 6 },
});

