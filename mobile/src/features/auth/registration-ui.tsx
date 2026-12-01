import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import type { PropsWithChildren, Ref } from 'react';
import { AccessibilityInfo, ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useUiColors } from '../../components/ui';
import { space } from '../../theme/ui-tokens';

// Opt-in registration presentation; Sign in and recovery retain their own components.
export function RegistrationFrame({ children, hideBrand = false, id }: PropsWithChildren<{ hideBrand?: boolean; id: string }>) {
  const colors = useUiColors();
  return <SafeAreaView testID={id} style={[styles.fill, { backgroundColor: colors.background }]}>
    <StatusBar style={colors.dark ? 'light' : 'dark'} />
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {!hideBrand && <View testID={id + '-brand'} style={styles.brand}>
          <View style={[styles.logo, { backgroundColor: colors.primary }]}><Ionicons accessible={false} importantForAccessibility="no" name="book-outline" size={21} color={colors.onPrimary} /></View>
          <Text style={[styles.wordmark, { color: colors.primary }]}>LearnDO</Text>
        </View>}
        <View style={[styles.body, hideBrand && styles.keyboardBody]}>{children}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
export function RegistrationHeading({ title, children }: PropsWithChildren<{ title: string }>) {
  const colors = useUiColors();
  return <View style={styles.headingGroup}><Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>{title}</Text>
    <Text style={[styles.subtitle, { color: colors.muted }]}>{children}</Text></View>;
}
export function RegistrationMessage({ message, info = false, id }: { message: string; info?: boolean; id: string }) {
  const colors = useUiColors();
  return <View testID={id} style={[styles.messageRow, { backgroundColor: info ? colors.subtle : colors.urgency.red.background }]}>
    <Ionicons accessible={false} importantForAccessibility="no" name={info ? 'information-circle-outline' : 'alert-circle-outline'} size={18} color={info ? colors.primary : colors.error} />
    <Text style={[styles.message, styles.flex, { color: info ? colors.text : colors.error }]} accessibilityRole={info ? undefined : 'alert'} accessibilityLiveRegion={info ? 'polite' : 'assertive'}>{message}</Text>
  </View>;
}
export function RegistrationInlineMessage({ message, info = false, id }: { message: string; info?: boolean; id: string }) {
  const colors = useUiColors();
  return <View testID={id} style={styles.inlineMessage}>
    <Ionicons accessible={false} importantForAccessibility="no" name={info ? 'information-circle-outline' : 'alert-circle-outline'} size={16} color={info ? colors.primary : colors.error} />
    <Text style={[styles.message, styles.flex, { color: info ? colors.muted : colors.error }]} accessibilityRole={info ? undefined : 'alert'} accessibilityLiveRegion={info ? 'polite' : 'assertive'}>{message}</Text>
  </View>;
}
export function RegistrationField({ kind, value, error, busy, onChangeText, inputRef, onSubmitEditing }: {
  kind: 'name' | 'email' | 'password'; value: string; error: string | null; busy: boolean;
  onChangeText(value: string): void; inputRef?: Ref<TextInput>; onSubmitEditing?: TextInputProps['onSubmitEditing'];
}) {
  const colors = useUiColors(), [focused, setFocused] = useState(false), [visible, setVisible] = useState(false);
  const isPassword = kind === 'password', label = kind === 'name' ? 'Username' : kind === 'email' ? 'Email' : 'Password', id = 'signup-' + kind;
  const border = error ? colors.error : focused ? colors.primary : colors.outline;
  return <View style={styles.fieldGroup} testID={id + '-group'}>
    <Text nativeID={id + '-label'} style={[styles.label, { color: focused && !error ? colors.primary : colors.text }]}>{label}</Text>
    <View testID={id + '-box'} style={[styles.fieldBox, { borderColor: busy ? colors.border : border, backgroundColor: busy ? colors.subtle : colors.surface, paddingRight: isPassword ? 4 : 16 }]}>
      <Ionicons accessible={false} importantForAccessibility="no" name={kind === 'name' ? 'person-outline' : kind === 'email' ? 'mail-outline' : 'lock-closed-outline'} size={22} color={focused && !error ? colors.primary : colors.muted} />
      <TextInput ref={inputRef} testID={id} nativeID={id} accessibilityLabel={label} accessibilityLabelledBy={id + '-label'} accessibilityHint={error ?? undefined}
        accessibilityState={{ disabled: busy }} value={value} onChangeText={onChangeText} editable={!busy} secureTextEntry={isPassword && !visible}
        placeholder={kind === 'name' ? 'Enter your username' : kind === 'email' ? 'student@example.invalid' : 'Enter your password'} placeholderTextColor={colors.muted}
        keyboardType={kind === 'email' ? 'email-address' : 'default'} autoComplete={kind === 'name' ? 'name' : kind === 'email' ? 'email' : 'new-password'}
        maxLength={kind === 'name' ? 300 : undefined} autoCapitalize={kind === 'name' ? 'words' : 'none'} autoCorrect={false} spellCheck={false}
        returnKeyType={isPassword ? 'done' : 'next'} onSubmitEditing={onSubmitEditing} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        selectionColor={colors.primary} cursorColor={colors.primary} underlineColorAndroid="transparent" style={[styles.input, { color: colors.text, opacity: busy ? 0.65 : 1 }]} />
      {isPassword && <Pressable testID="signup-visibility" accessibilityRole="button" accessibilityLabel={visible ? 'Hide password' : 'Show password'} accessibilityState={{ disabled: busy, checked: visible }}
        disabled={busy} onPress={() => { if (!busy) setVisible(v => !v); }} style={({ pressed }) => [styles.eye, { opacity: busy ? 0.4 : pressed ? 0.65 : 1 }]}>
        <Ionicons accessible={false} importantForAccessibility="no" name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.muted} />
      </Pressable>}
      {!busy && (focused || error) && <View testID={id + '-outline'} pointerEvents="none" style={[styles.innerBorder, { borderColor: border }]} />}
      {!busy && focused && !error && <View pointerEvents="none" style={[styles.focusRing, { borderColor: colors.primary }]} />}
    </View>
    {error && <RegistrationInlineMessage id={id + '-error'} message={error} />}
  </View>;
}
export function RegistrationBusy({ id }: { id: string }) {
  const colors = useUiColors(), [reduced, setReduced] = useState(true);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduced(value); }).catch(() => {});
    const event = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { mounted = false; event.remove(); };
  }, []);
  return reduced ? <View testID={id + '-static'} accessible={false} style={styles.spinner}>
    <View style={[styles.spinnerLine, { borderColor: colors.onPrimary, opacity: 0.35 }]} /><View style={[styles.spinnerLine, { borderColor: 'transparent', borderTopColor: colors.onPrimary }]} />
  </View> : <ActivityIndicator testID={id + '-animated'} accessible={false} size={24} color={colors.onPrimary} />;
}
export function RegistrationButton({ label, busyLabel, busy = false, disabled = false, onPress, id }: {
  label: string; busyLabel: string; busy?: boolean; disabled?: boolean; onPress(): void; id: string;
}) {
  const colors = useUiColors(), inactive = disabled && !busy;
  return <Pressable testID={id} accessibilityRole="button" accessibilityLabel={busy ? busyLabel : label} accessibilityState={{ disabled: disabled || busy, busy }}
    disabled={disabled || busy} onPress={onPress} style={({ pressed }) => [styles.button, { backgroundColor: inactive ? colors.subtle : colors.primary, borderColor: inactive ? colors.border : colors.primary, opacity: pressed && !disabled && !busy ? 0.85 : 1 }]}>
    <Text testID={id + '-label'} accessible={false} importantForAccessibility="no" style={[styles.actionText, { color: inactive ? colors.muted : colors.onPrimary, opacity: busy ? 0 : 1 }]}>{label}</Text>
    {busy && <View testID={id + '-busy'} pointerEvents="none" accessible={false} style={styles.busyOverlay}><RegistrationBusy id={id + '-spinner'} /></View>}
  </Pressable>;
}
export function RegistrationBack({ label, disabled, onPress, id }: { label: string; disabled: boolean; onPress(): void; id: string }) {
  const colors = useUiColors();
  return <Pressable testID={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.back, { opacity: disabled ? 0.4 : pressed ? 0.65 : 1 }]}>
    <Ionicons accessible={false} importantForAccessibility="no" name="arrow-back" size={18} color={colors.primary} /><Text style={[styles.actionText, styles.flexShrink, { color: colors.primary }]}>{label}</Text>
  </Pressable>;
}
const styles = StyleSheet.create({
  fill: { flex: 1 }, flex: { flex: 1 }, flexShrink: { flexShrink: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.xl },
  brand: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  logo: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, wordmark: { fontSize: 20, lineHeight: 28, fontWeight: '700', letterSpacing: -0.2 },
  body: { flexGrow: 1, justifyContent: 'center', paddingTop: space.xxl, paddingBottom: 64 }, keyboardBody: { justifyContent: 'flex-start', paddingTop: space.lg, paddingBottom: space.xl },
  headingGroup: { alignItems: 'center', gap: space.sm }, heading: { fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.6, textAlign: 'center' },
  subtitle: { fontSize: 16, lineHeight: 24, textAlign: 'center', maxWidth: 330 },
  fieldGroup: { gap: 6 }, label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  fieldBox: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, gap: 12, borderRadius: 14, borderWidth: 1 },
  input: { minHeight: 50, flex: 1, minWidth: 0, paddingVertical: 12, paddingHorizontal: 0, fontSize: 16, lineHeight: 24, includeFontPadding: false },
  eye: { width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 22 },
  innerBorder: { position: 'absolute', top: 1, bottom: 1, left: 1, right: 1, borderWidth: 1, borderRadius: 13 },
  focusRing: { position: 'absolute', top: -4, bottom: -4, left: -4, right: -4, borderWidth: 4, borderRadius: 18, opacity: 0.14 },
  messageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, padding: 12, borderRadius: 14 },
  inlineMessage: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingTop: 2 }, message: { fontSize: 14, lineHeight: 20 },
  button: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 13, justifyContent: 'center', alignItems: 'center' },
  actionText: { fontSize: 16, lineHeight: 24, fontWeight: '600', textAlign: 'center' },
  back: { marginTop: space.sm, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 8 },
  busyOverlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  spinner: { width: 24, height: 24 }, spinnerLine: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: 12, borderWidth: 3 },
});
