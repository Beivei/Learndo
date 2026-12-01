import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo } from 'react';
import type { ComponentProps, PropsWithChildren } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextInputProps, TextProps, ViewStyle } from 'react-native';
import { useAppTheme } from '../theme/presentation';
import { space, typography, uiColors, uiMetrics } from '../theme/ui-tokens';

type Icon = ComponentProps<typeof Ionicons>['name'];
export function useUiColors() {
  const theme = useAppTheme();
  return useMemo(() => uiColors(theme.code), [theme.code]);
}

export function Copy({ variant = 'body', tone = 'text', style, ...props }: TextProps & {
  variant?: keyof typeof typography; tone?: 'text' | 'muted' | 'action' | 'error';
}) {
  const colors = useUiColors();
  return <Text {...props} style={[typography[variant], { color: colors[tone], flexShrink: 1 }, style]} />;
}

export function Button({ label, icon, variant = 'primary', disabled = false, busy = false, selected, onPress, accessibilityLabel, style }: {
  label: string; icon?: Icon; variant?: 'primary' | 'secondary' | 'quiet'; disabled?: boolean; busy?: boolean; selected?: boolean;
  onPress(): void; accessibilityLabel?: string; style?: StyleProp<ViewStyle>;
}) {
  const colors = useUiColors(), blocked = disabled || busy;
  const foreground = variant === 'primary' ? colors.onPrimary : colors.action;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={{ disabled: blocked, busy, ...(selected === undefined ? {} : { selected }) }} disabled={blocked} onPress={onPress}
    style={({ pressed }) => [styles.button, { backgroundColor: variant === 'primary' ? colors.primary : variant === 'secondary' ? colors.surface : 'transparent',
      borderColor: variant === 'secondary' ? colors.outline : 'transparent', opacity: blocked ? 0.55 : pressed ? 0.8 : 1 }, style]}>
    {busy ? <ActivityIndicator color={foreground} /> : icon && <Ionicons name={icon} size={20} color={foreground} />}
    <Text style={[typography.label, { color: foreground, flexGrow: 1, flexShrink: 1, minWidth: 0, textAlign: 'center' }]}>{label}</Text>
  </Pressable>;
}

export function IconButton({ icon, label, onPress, disabled = false }: { icon: Icon; label: string; onPress(): void; disabled?: boolean }) {
  const colors = useUiColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
    onPress={onPress} style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.5 : pressed ? 0.6 : 1 }]}>
    <Ionicons name={icon} size={24} color={colors.action} />
  </Pressable>;
}

export function Surface({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const colors = useUiColors();
  return <View style={[styles.surface, { backgroundColor: colors.surface, borderColor: colors.border }, style]}>{children}</View>;
}

export function HighPriority() {
  const colors = useUiColors();
  return <View style={styles.high} accessible accessibilityLabel="High priority">
    <Ionicons name="star" size={13} color={colors.star} /><Text style={[typography.caption, { color: colors.star, fontWeight: '600' }]}>High</Text>
  </View>;
}

export function StatusLabel({ label, tone }: { label: string; tone: 'red' | 'yellow' | 'green' | 'neutral' }) {
  const colors = useUiColors(), status = colors.urgency[tone];
  return <View style={[styles.status, { backgroundColor: status.background }]}>
    <View importantForAccessibility="no" style={[styles.dot, { backgroundColor: status.dot }]} />
    <Text style={[typography.caption, { color: status.text, fontWeight: '600', flexShrink: 1 }]}>{label}</Text>
  </View>;
}

export function DeviceNote({ children }: PropsWithChildren) {
  const colors = useUiColors();
  return <View style={styles.note}><Ionicons name="phone-portrait-outline" size={15} color={colors.muted} />
    <Copy variant="caption" tone="muted">{children}</Copy></View>;
}

export function Feedback({ message, error = false, onDismiss }: { message: string; error?: boolean; onDismiss?(): void }) {
  const colors = useUiColors();
  return <View style={[styles.feedback, { backgroundColor: error ? colors.urgency.red.background : colors.subtle }]}>
    <View style={styles.flex}><Copy variant="label" tone={error ? 'error' : 'text'} accessibilityRole={error ? 'alert' : undefined}
      accessibilityLiveRegion="polite">{message}</Copy></View>
    {onDismiss && <IconButton icon="close" label="Dismiss message" onPress={onDismiss} />}
  </View>;
}

export function StatePanel({ title, message, icon = 'clipboard-outline', loading, action, onAction }: {
  title: string; message: string; icon?: Icon; loading?: boolean; action?: string; onAction?(): void;
}) {
  const colors = useUiColors();
  return <Surface style={styles.state}>
    {loading ? <ActivityIndicator accessibilityLabel={title} color={colors.action} /> : <Ionicons name={icon} size={28} color={colors.action} />}
    <Copy variant="heading" accessibilityRole="header" style={styles.centerText}>{title}</Copy>
    <Copy tone="muted" style={styles.centerText}>{message}</Copy>
    {action && onAction && <Button label={action} variant="secondary" onPress={onAction} />}
  </Surface>;
}

export function Field({ label, hint, error, children, counter }: PropsWithChildren<{ label: string; hint?: string; error?: string; counter?: string }>) {
  return <View style={styles.field}>
    <Copy variant="label">{label}</Copy>
    {hint && <Copy variant="caption" tone="muted">{hint}</Copy>}
    {children}
    {counter && <Copy variant="caption" tone="muted" style={styles.counter}>{counter}</Copy>}
    {error && <Copy variant="label" tone="error" accessibilityRole="alert">{error}</Copy>}
  </View>;
}

export function Input({ style, invalid, ...props }: TextInputProps & { invalid?: boolean }) {
  const colors = useUiColors();
  return <TextInput {...props} placeholderTextColor={colors.muted} style={[styles.input, { color: colors.text,
    backgroundColor: colors.surface, borderColor: invalid ? colors.error : colors.outline }, style]} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, button: { minHeight: uiMetrics.touch, minWidth: uiMetrics.touch, paddingVertical: space.md,
    paddingHorizontal: space.lg, borderRadius: uiMetrics.radius, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  iconButton: { minHeight: uiMetrics.touch, minWidth: uiMetrics.touch, alignItems: 'center', justifyContent: 'center' },
  surface: { padding: space.lg, borderWidth: 1, borderRadius: uiMetrics.cardRadius, gap: space.md },
  high: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start' },
  status: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: space.sm, paddingVertical: space.xs, borderRadius: 8, gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4 }, note: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  feedback: { flexDirection: 'row', alignItems: 'center', borderRadius: uiMetrics.radius, paddingLeft: space.md, paddingVertical: space.xs, gap: space.xs },
  state: { alignItems: 'center', padding: space.xl }, centerText: { textAlign: 'center' },
  field: { gap: space.sm }, counter: { textAlign: 'right' },
  input: { ...typography.body, minHeight: uiMetrics.touch, borderWidth: 1, borderRadius: uiMetrics.radius, padding: space.md },
});
