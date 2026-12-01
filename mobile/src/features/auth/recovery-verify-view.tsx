import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useUiColors } from '../../components/ui';
import { RecoveryButton, RecoveryFrame, RecoveryInline, RecoveryLink, RecoveryMessage, recoveryStyles } from './recovery-ui';
import { SixCodeInput } from './six-code-input';
export interface RecoveryVerifyViewProps { email: string; code: string; wait: number; expired: boolean; busy: boolean; resending: boolean; error: string | null; errorCode: string | null; resent: boolean; onCode(v: string): void; onSubmit(): void; onResend(): void; onCancel(): void }
export function RecoveryVerifyView(p: RecoveryVerifyViewProps) {
  const c = useUiColors();
  const invalid = p.errorCode === 'invalid_code', message = p.expired ? 'This code may have expired. Request a new one.' : invalid ? p.error : null;
  return <RecoveryFrame id="recovery-verify" title="Verify your code" icon="shield-checkmark-outline" subtitle={<>If eligible, a code was sent to <Text style={{ fontWeight: '700' }}>{p.email}</Text>. Check your inbox and Spam folder.</>}>
    <View style={recoveryStyles.form}>
      {p.error && !invalid && <RecoveryMessage id="recovery-verify-error" message={p.error} />}
      <View><Text nativeID="recovery-code-label" style={[s.label, { color: c.text }]}>Enter the six-digit code</Text>
        <SixCodeInput id="recovery-code-entry" inputId="recovery-code" boxPrefix="recovery-box-" labelId="recovery-code-label"
          label="Six-digit code" code={p.code} disabled={p.busy || p.expired} invalid={invalid} hint={message ?? undefined} onCode={p.onCode} />
        {message && <RecoveryInline id="recovery-code-error" message={message} />}
      </View>
      {p.resent && !p.error && <RecoveryInline id="recovery-resent" info message="Use the latest code from your email." />}
      <View style={s.resendRow}><Text style={[s.resendText, { color: c.muted }]}>Didn’t get it?</Text><Pressable testID="recovery-resend" accessibilityRole="button" accessibilityLabel={p.resending ? 'Sending code' : p.wait ? 'Resend in ' + p.wait + 's' : 'Resend code'} accessibilityState={{ disabled: p.busy || p.wait > 0, busy: p.resending }} disabled={p.busy || p.wait > 0} onPress={p.onResend} style={s.resend}>
        {p.resending ? <ActivityIndicator accessible={false} size="small" color={c.primary} /> : <>{p.wait === 0 && <Ionicons accessible={false} name="refresh-outline" size={18} color={c.primary} />}<Text style={[s.resendText, { color: p.wait ? c.muted : c.primary }]}>{p.wait ? 'Resend in ' + p.wait + 's' : 'Resend code'}</Text></>}
      </Pressable></View>
      <RecoveryButton id="recovery-continue" label="Continue" busyLabel="Verifying code" busy={p.busy && !p.resending} disabled={p.busy || p.expired || p.code.length !== 6} onPress={p.onSubmit} />
    </View><RecoveryLink id="recovery-cancel" label="Back to sign in" disabled={p.busy} onPress={p.onCancel} />
  </RecoveryFrame>;
}
const s = StyleSheet.create({ label: { fontSize: 14, lineHeight: 20, fontWeight: '600', textAlign: 'center' }, resendRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 4, minHeight: 48 }, resend: { minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8 }, resendText: { fontSize: 14, lineHeight: 20 } });
