import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import type { Ref } from 'react';
import { AccessibilityInfo, ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useUiColors } from '../../components/ui';
import { space, uiMetrics } from '../../theme/ui-tokens';

// Sign-in-only presentation. Other authentication screens retain their existing components.
export const SESSION_ENDED_MESSAGE = 'Your session ended. Please sign in again.';
export interface SignInFieldErrors { email: string | null; password: string | null }
export interface SignInViewProps {
  email: string; password: string; errors: SignInFieldErrors; busy: boolean;
  message: string | null; notice: string | null;
  onEmail(value: string): void; onPassword(value: string): void;
  onSubmit(): void; onForgot(): void; onCreate(): void; onDismissNotice(): void;
}

export function SignInField({ kind, value, error, busy, inputRef, onChangeText, onSubmitEditing }: {
  kind: 'email' | 'password'; value: string; error: string | null; busy: boolean;
  inputRef?: Ref<TextInput>; onChangeText(value: string): void; onSubmitEditing?: TextInputProps['onSubmitEditing'];
}) {
  const colors = useUiColors(), [focused, setFocused] = useState(false), [visible, setVisible] = useState(false);
  const password = kind === 'password', label = password ? 'Password' : 'Email', id = 'signin-' + kind;
  const edge = error ? colors.error : focused ? colors.primary : colors.outline;
  return <View style={styles.fieldGroup} testID={id + '-group'}>
    <Text nativeID={id + '-label'} style={[styles.label, { color: focused && !error ? colors.primary : colors.text }]}>{label}</Text>
    <View testID={id + '-box'} style={[styles.fieldBox, { borderColor: edge, backgroundColor: busy ? colors.subtle : colors.surface, paddingRight: password ? 4 : 16 }]}>
      <Ionicons accessible={false} importantForAccessibility="no" name={password ? 'lock-closed-outline' : 'mail-outline'} size={20}
        color={focused && !error ? colors.primary : colors.muted} />
      <TextInput ref={inputRef} nativeID={id} testID={id} accessibilityLabel={label}
        accessibilityLabelledBy={id + '-label'} accessibilityHint={error ?? undefined} accessibilityState={{ disabled: busy }}
        value={value} onChangeText={onChangeText} editable={!busy} secureTextEntry={password && !visible}
        placeholder={password ? 'Enter your password' : 'student@example.invalid'} placeholderTextColor={colors.muted}
        keyboardType={password ? 'default' : 'email-address'} autoComplete={password ? 'current-password' : 'email'}
        autoCapitalize="none" autoCorrect={false} spellCheck={false} returnKeyType={password ? 'done' : 'next'}
        onSubmitEditing={onSubmitEditing} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        selectionColor={colors.primary} cursorColor={colors.primary}
        style={[styles.input, { color: colors.text, opacity: busy ? 0.65 : 1 }]} />
      {password && <Pressable testID="signin-visibility" accessibilityRole="button" accessibilityLabel={visible ? 'Hide Password' : 'Show Password'}
        accessibilityState={{ disabled: busy, checked: visible }} disabled={busy} onPress={() => { if (!busy) setVisible(v => !v); }}
        style={({ pressed }) => [styles.iconButton, { opacity: busy ? 0.45 : pressed ? 0.65 : 1 }]}>
        <Ionicons accessible={false} importantForAccessibility="no" name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.muted} />
      </Pressable>}
      {(focused || error) && <View pointerEvents="none" testID={id + '-inner-border'} style={[styles.innerBorder, { borderColor: edge }]} />}
    </View>
    {error && <View style={styles.inlineError} testID={id + '-error'}>
      <Ionicons accessible={false} importantForAccessibility="no" name="alert-circle-outline" size={16} color={colors.error} style={styles.errorIcon} />
      <Text nativeID={id + '-error-message'} accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.message, styles.flex, { color: colors.error }]}>{error}</Text>
    </View>}
  </View>;
}

function Notice({ message, error = false, onDismiss }: { message: string; error?: boolean; onDismiss?(): void }) {
  const colors = useUiColors();
  return <View testID={error ? 'signin-general-error' : 'signin-info'} style={[styles.notice, { backgroundColor: error ? colors.urgency.red.background : colors.subtle }]}>
    <Ionicons accessible={false} importantForAccessibility="no" name={error ? 'alert-circle-outline' : 'information-circle-outline'} size={20} color={error ? colors.error : colors.primary} />
    <Text accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion={error ? 'assertive' : 'polite'}
      style={[styles.message, styles.flex, { color: error ? colors.error : colors.text }]}>{message}</Text>
    {onDismiss && <Pressable accessibilityRole="button" accessibilityLabel="Dismiss message" onPress={onDismiss} style={styles.iconButton}>
      <Ionicons accessible={false} importantForAccessibility="no" name="close" size={20} color={colors.primary} />
    </Pressable>}
  </View>;
}

function BusyIndicator() {
  const colors = useUiColors(), [reduced, setReduced] = useState(true);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (alive) setReduced(value); }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { alive = false; listener.remove(); };
  }, []);
  return reduced ? <View testID="signin-static-busy" accessible={false} style={styles.spinner}>
    <View style={[styles.spinnerTrack, { borderColor: colors.onPrimary, opacity: 0.35 }]} />
    <View style={[styles.spinnerTrack, { borderColor: 'transparent', borderTopColor: colors.onPrimary }]} />
  </View> : <ActivityIndicator testID="signin-spinner" accessible={false} size={24} color={colors.onPrimary} />;
}

export function SignInView({ email, password, errors, busy, message, notice, onEmail, onPassword, onSubmit, onForgot, onCreate, onDismissNotice }: SignInViewProps) {
  const colors = useUiColors(), passwordRef = useRef<TextInput>(null);
  const hasNotice = !!(notice || message);
  return <SafeAreaView testID="signin-screen" style={[styles.fill, { backgroundColor: colors.background }]}>
    <StatusBar style="dark" />
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View testID="signin-header">
          <View style={styles.brand}><View style={[styles.logo, { backgroundColor: colors.primary }]}>
            <Ionicons accessible={false} importantForAccessibility="no" name="book-outline" size={26} color={colors.onPrimary} />
          </View><Text style={[styles.wordmark, { color: colors.primary }]}>LearnDO</Text></View>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Welcome back</Text>
          <Text style={[styles.subtitle, { color: colors.muted }]}>Sign in to your student account.</Text>
        </View>
        {hasNotice && <View testID="signin-notices" style={styles.notices}>
          {notice && <Notice message={notice} onDismiss={onDismissNotice} />}
          {message && <Notice message={message} error={message !== SESSION_ENDED_MESSAGE} />}
        </View>}
        <View testID="signin-form" style={{ marginTop: hasNotice ? space.xl : 40 }}>
          <SignInField kind="email" value={email} error={errors.email} busy={busy} onChangeText={onEmail}
            onSubmitEditing={() => { if (!busy) passwordRef.current?.focus(); }} />
          <View style={styles.passwordGap}><SignInField kind="password" inputRef={passwordRef} value={password} error={errors.password} busy={busy}
            onChangeText={onPassword} onSubmitEditing={() => onSubmit()} /></View>
          <Pressable testID="signin-submit" accessibilityRole="button" accessibilityLabel={busy ? 'Signing in' : 'Sign in'}
            accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={onSubmit}
            style={({ pressed }) => [styles.primary, { backgroundColor: colors.primary, opacity: pressed && !busy ? 0.85 : 1 }]}>
            {/* Keep scalable label geometry; only the spinner is visible/announced while busy. */}
            <Text testID="signin-submit-label" accessible={false} importantForAccessibility="no"
              style={[styles.actionText, { color: colors.onPrimary, opacity: busy ? 0 : 1 }]}>Sign in</Text>
            {busy && <View testID="signin-busy-overlay" pointerEvents="none" accessible={false} style={styles.busyOverlay}><BusyIndicator /></View>}
          </Pressable>
          <Pressable testID="signin-forgot" accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={onForgot}
            style={({ pressed }) => [styles.forgot, { backgroundColor: pressed && !busy ? colors.subtle : 'transparent', opacity: busy ? 0.5 : 1 }]}>
            <Text style={[styles.label, { color: colors.primary, textAlign: 'center' }]}>Forgot password?</Text>
          </Pressable>
        </View>
        <View testID="signin-footer-space" style={styles.footerSpace} />
        <Pressable testID="signin-create" accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={onCreate}
          style={({ pressed }) => [styles.secondary, { borderColor: colors.primary, backgroundColor: pressed && !busy ? colors.subtle : 'transparent', opacity: busy ? 0.5 : 1 }]}>
          <Text style={[styles.actionText, { color: colors.primary }]}>Create an account</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 }, flex: { flex: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: space.xl, paddingTop: space.xxl, paddingBottom: space.xl },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 48, height: 48, borderRadius: uiMetrics.radius, alignItems: 'center', justifyContent: 'center' },
  wordmark: { fontSize: 24, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3, flexShrink: 1 },
  heading: { marginTop: 40, fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.7 },
  subtitle: { marginTop: space.sm, fontSize: 16, lineHeight: 24 },
  fieldGroup: { gap: space.sm }, label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  fieldBox: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, borderWidth: 1, borderRadius: uiMetrics.radius },
  input: { flex: 1, minWidth: 0, minHeight: 54, paddingHorizontal: 0, paddingVertical: 14, fontSize: 16, lineHeight: 24, fontWeight: '400', includeFontPadding: false },
  iconButton: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  innerBorder: { position: 'absolute', top: 1, bottom: 1, left: 1, right: 1, borderWidth: 1, borderRadius: uiMetrics.radius - 1 },
  passwordGap: { marginTop: space.xl }, inlineError: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }, errorIcon: { marginTop: 2 },
  message: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  notices: { marginTop: space.xl, gap: space.sm }, notice: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 12, borderRadius: uiMetrics.radius, flexDirection: 'row', alignItems: 'center', gap: 12 },
  primary: { marginTop: space.xxl, minHeight: 52, borderRadius: uiMetrics.radius, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  actionText: { fontSize: 16, lineHeight: 24, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  forgot: { marginTop: space.sm, minHeight: 48, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: uiMetrics.radius },
  footerSpace: { flexGrow: 1, minHeight: space.xl }, secondary: { minHeight: 52, borderWidth: 1, borderRadius: uiMetrics.radius, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 13 },
  busyOverlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  spinner: { width: 24, height: 24 }, spinnerTrack: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: 12, borderWidth: 3 },
});
