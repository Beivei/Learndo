import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useUiColors } from '../../components/ui';
import { RegistrationBack, RegistrationButton, RegistrationFrame, RegistrationHeading, RegistrationInlineMessage, RegistrationMessage } from './registration-ui';

import { SixCodeInput } from './six-code-input';

export interface RegistrationCodeViewProps {
  email: string; code: string; wait: number; expired: boolean; operation: 'verify' | 'resend' | null;
  error: string | null; errorAt: 'code' | 'general' | 'resend'; confirmedResend: boolean;
  onCode(value: string): void; onSubmit(): void; onResend(): void; onCancel(): void;
}
export function RegistrationCodeView(p: RegistrationCodeViewProps) {
  const colors = useUiColors(), [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const busy = p.operation !== null, codeMessage = p.expired ? 'This code may have expired. Request a new one.' : p.errorAt === 'code' ? p.error : null;
  const invalid = !!codeMessage && !p.expired;
  return <RegistrationFrame id="registration-verify-screen" hideBrand={keyboard}>
    <RegistrationHeading title="Verify your email">{'If eligible, a code was sent to\n'}<Text style={styles.email}>{p.email}</Text>{'.\nCheck your inbox and Spam folder.'}</RegistrationHeading>
    <View style={styles.form}>
      {p.error && p.errorAt === 'general' && <View style={styles.banner}><RegistrationMessage id="registration-verify-general" message={p.error} /></View>}
      <Text nativeID="registration-code-label" style={[styles.label, { color: colors.text }]}>Enter the six-digit code</Text>
      <SixCodeInput id="registration-code-entry" inputId="registration-code-input" boxPrefix="registration-code-box-" labelId="registration-code-label"
        label="Enter the six-digit code" code={p.code} disabled={busy || p.expired} invalid={invalid} hint={codeMessage ?? undefined} registration onCode={p.onCode} />
      {codeMessage && <RegistrationInlineMessage id="registration-code-error" message={codeMessage} />}
      {!codeMessage && p.confirmedResend && <RegistrationInlineMessage id="registration-resend-confirmed" info message="Use the latest code from your email." />}
      <View style={styles.resendRow}>
        <Text style={[styles.resendText, { color: colors.muted }]}>Didn’t get it?</Text>
        <Pressable testID="registration-resend" accessibilityRole="button" accessibilityLabel={p.operation === 'resend' ? 'Sending code' : p.wait ? 'Resend in ' + p.wait + 's' : 'Resend code'}
          accessibilityState={{ disabled: busy || p.wait > 0, busy: p.operation === 'resend' }} disabled={busy || p.wait > 0} onPress={p.onResend}
          style={({ pressed }) => [styles.resendAction, { opacity: pressed && !busy && !p.wait ? 0.65 : 1 }]}>
          {p.operation === 'resend' ? <ActivityIndicator accessible={false} size="small" color={colors.primary} /> : <>
            {p.wait === 0 && <Ionicons accessible={false} importantForAccessibility="no" name="refresh-outline" size={16} color={colors.primary} />}
            <Text style={[styles.resendText, styles.resendLabel, { color: p.wait || busy ? colors.muted : colors.primary }]}>{p.wait ? 'Resend in ' + p.wait + 's' : 'Resend code'}</Text>
          </>}
        </Pressable>
      </View>
      {p.error && p.errorAt === 'resend' && <RegistrationInlineMessage id="registration-resend-error" message={p.error} />}
      <View style={styles.submit}><RegistrationButton id="registration-verify-submit" label="Verify email" busyLabel="Verifying email" busy={p.operation === 'verify'}
        disabled={busy || p.expired || p.code.length !== 6} onPress={p.onSubmit} /></View>
      <RegistrationBack id="registration-cancel" label="Cancel and return to sign in" disabled={busy} onPress={p.onCancel} />
    </View>
  </RegistrationFrame>;
}
const styles = StyleSheet.create({
  email: { fontWeight: '700' }, form: { marginTop: 28 }, banner: { marginBottom: 24 }, label: { fontSize: 14, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  resendRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', columnGap: 4 },
  resendAction: { minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4 },
  resendText: { fontSize: 14, lineHeight: 20 }, resendLabel: { fontWeight: '600', flexShrink: 1 }, submit: { marginTop: 4 },
});
