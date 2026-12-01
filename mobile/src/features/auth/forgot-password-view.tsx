import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useUiColors } from '../../components/ui';

export interface ForgotPasswordViewProps {
  email: string; fieldError: string | null; error: string | null; busy: boolean;
  onEmail(value: string): void; onSubmit(): void; onBack(): void;
}
// Request-code-only presentation; no verification/reset state or shared UI defaults change.
function SendingIndicator() {
  const colors = useUiColors(), [reduced, setReduced] = useState(true);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduced(value); }).catch(() => {});
    const event = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { mounted = false; event.remove(); };
  }, []);
  return reduced ? <View testID="forgot-static-busy" accessible={false} style={styles.spinner}>
    <View style={[styles.spinnerLine, { borderColor: colors.onPrimary, opacity: 0.35 }]} />
    <View style={[styles.spinnerLine, { borderColor: 'transparent', borderTopColor: colors.onPrimary }]} />
  </View> : <ActivityIndicator testID="forgot-spinner" accessible={false} size={22} color={colors.onPrimary} />;
}
export function ForgotPasswordView({ email, fieldError, error, busy, onEmail, onSubmit, onBack }: ForgotPasswordViewProps) {
  const colors = useUiColors(), [focused, setFocused] = useState(false);
  const edge = fieldError ? colors.error : focused ? colors.primary : colors.outline;
  return <SafeAreaView testID="forgot-screen" style={[styles.fill, { backgroundColor: colors.background }]}>
    <StatusBar style={colors.dark ? 'light' : 'dark'} />
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView testID="forgot-scroll" style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View testID="forgot-brand" style={styles.brand}>
          <View style={[styles.logo, { backgroundColor: colors.primary }]}><Ionicons accessible={false} importantForAccessibility="no" name="book-outline" size={20} color={colors.onPrimary} /></View>
          <Text style={[styles.wordmark, { color: colors.primary }]}>LearnDO</Text>
        </View>
        <View testID="forgot-body" style={styles.body}>
          <View style={styles.headingGroup}>
            <View testID="forgot-key-tile" accessible={false} style={[styles.iconTile, { backgroundColor: colors.subtle }]}>
              <Ionicons accessible={false} importantForAccessibility="no" name="key-outline" size={26} color={colors.primary} />
            </View>
            <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Forgot your password?</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>If your verified account is eligible, we’ll email a reset code.</Text>
          </View>
          {error && <View testID="forgot-general-error" style={[styles.banner, { backgroundColor: colors.urgency.red.background }]}>
            <Ionicons accessible={false} importantForAccessibility="no" name="alert-circle-outline" size={18} color={colors.error} />
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[styles.message, styles.flex, { color: colors.error }]}>{error}</Text>
          </View>}
          <View testID="forgot-form" style={styles.form}>
            <Text nativeID="forgot-email-label" style={[styles.label, { color: focused && !fieldError && !busy ? colors.primary : colors.text }]}>Email</Text>
            <View testID="forgot-email-box" style={[styles.fieldBox, { borderColor: busy ? colors.border : edge, backgroundColor: busy ? colors.subtle : colors.surface }]}>
              <Ionicons accessible={false} importantForAccessibility="no" name="mail-outline" size={22} color={focused && !fieldError && !busy ? colors.primary : colors.muted} />
              <TextInput testID="forgot-email" nativeID="forgot-email" accessibilityLabel="Email" accessibilityLabelledBy="forgot-email-label" accessibilityHint={fieldError ?? undefined}
                accessibilityState={{ disabled: busy }} value={email} onChangeText={onEmail} editable={!busy} placeholder="student@example.invalid" placeholderTextColor={colors.muted}
                keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} spellCheck={false}
                returnKeyType="send" onSubmitEditing={onSubmit} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                selectionColor={colors.primary} cursorColor={colors.primary} underlineColorAndroid="transparent" style={[styles.input, { color: colors.text, opacity: busy ? 0.65 : 1 }]} />
              {!busy && (focused || fieldError) && <View testID="forgot-email-inner-border" pointerEvents="none" style={[styles.innerBorder, { borderColor: edge }]} />}
              {!busy && focused && !fieldError && <View testID="forgot-email-focus-ring" pointerEvents="none" style={[styles.focusRing, { borderColor: colors.primary }]} />}
            </View>
            {fieldError && <View testID="forgot-email-error" style={styles.inlineMessage}>
              <Ionicons accessible={false} importantForAccessibility="no" name="alert-circle-outline" size={18} color={colors.error} />
              <Text nativeID="forgot-email-error-message" accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.message, styles.flex, { color: colors.error }]}>{fieldError}</Text>
            </View>}
            <Pressable testID="forgot-submit" accessibilityRole="button" accessibilityLabel={busy ? 'Sending reset code' : 'Send reset code'} accessibilityState={{ disabled: busy, busy }}
              disabled={busy} onPress={onSubmit} style={({ pressed }) => [styles.primary, { backgroundColor: colors.primary, opacity: pressed && !busy ? 0.85 : 1 }]}>
              <Text testID="forgot-submit-label" accessible={false} importantForAccessibility="no" style={[styles.actionText, { color: colors.onPrimary, opacity: busy ? 0 : 1 }]}>Send reset code</Text>
              {busy && <View testID="forgot-busy-overlay" accessible={false} pointerEvents="none" style={styles.busyOverlay}><SendingIndicator /></View>}
            </Pressable>
            <Pressable testID="forgot-back" accessibilityRole="button" accessibilityLabel="Back to sign in" accessibilityState={{ disabled: busy }} disabled={busy}
              onPress={onBack} style={({ pressed }) => [styles.back, { opacity: busy ? 0.5 : pressed ? 0.65 : 1 }]}>
              <Ionicons accessible={false} importantForAccessibility="no" name="arrow-back" size={18} color={colors.primary} />
              <Text style={[styles.linkText, { color: colors.primary }]}>Back to sign in</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  fill: { flex: 1 }, flex: { flex: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 28, paddingTop: 8, paddingBottom: 24 },
  brand: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  logo: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }, wordmark: { fontSize: 18, lineHeight: 26, fontWeight: '700' },
  body: { flexGrow: 1, justifyContent: 'center', paddingTop: 32, paddingBottom: 88 }, headingGroup: { alignItems: 'center' },
  iconTile: { width: 52, height: 52, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  heading: { marginTop: 16, fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.5, textAlign: 'center' },
  subtitle: { marginTop: 8, fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 334 }, form: { marginTop: 32 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  fieldBox: { marginTop: 8, minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12, borderWidth: 1, borderRadius: 14 },
  input: { flex: 1, minWidth: 0, minHeight: 50, paddingVertical: 12, paddingHorizontal: 0, fontSize: 16, lineHeight: 24, includeFontPadding: false },
  innerBorder: { position: 'absolute', top: 1, bottom: 1, left: 1, right: 1, borderWidth: 1, borderRadius: 13 },
  focusRing: { position: 'absolute', top: -3, bottom: -3, left: -3, right: -3, borderWidth: 3, borderRadius: 17, opacity: 0.14 },
  message: { fontSize: 14, lineHeight: 20 }, inlineMessage: { marginTop: 8, flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  banner: { marginTop: 20, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  primary: { marginTop: 20, minHeight: 54, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 15, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 16, lineHeight: 24, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  back: { marginTop: 12, minHeight: 48, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8, gap: 8 },
  linkText: { fontSize: 15, lineHeight: 22, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  busyOverlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  spinner: { width: 22, height: 22 }, spinnerLine: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderWidth: 3, borderRadius: 11 },
});
