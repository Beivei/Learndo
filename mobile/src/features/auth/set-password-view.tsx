import type { Ref } from 'react';
import { View } from 'react-native';
import type { TextInput } from 'react-native';
import { RecoveryButton, RecoveryFrame, RecoveryLink, RecoveryMessage, RecoveryPassword, recoveryStyles } from './recovery-ui';
export interface SetPasswordViewProps { password: string; confirm: string; errors: { password: string | null; confirm: string | null }; busy: boolean; expired: boolean; error: string | null; passwordRef?: Ref<TextInput>; confirmRef?: Ref<TextInput>; onPassword(v: string): void; onConfirm(v: string): void; onSubmit(): void; onRestart(): void; onCancel(): void }
export function SetPasswordView(p: SetPasswordViewProps) {
  return <RecoveryFrame id="set-password" title="Set a new password" subtitle="Choose a new password for your LearnDO account." icon="lock-closed-outline"><View style={recoveryStyles.form}>
    {p.error && <RecoveryMessage id="set-password-error" message={p.error} />}
    <RecoveryPassword id="reset-password" label="New password" value={p.password} onChange={p.onPassword} error={p.errors.password} disabled={p.busy || p.expired} inputRef={p.passwordRef} onSubmit={p.onSubmit} />
    <RecoveryPassword id="reset-confirm" label="Confirm new password" value={p.confirm} onChange={p.onConfirm} error={p.errors.confirm} disabled={p.busy || p.expired} inputRef={p.confirmRef} onSubmit={p.onSubmit} />
    <View style={recoveryStyles.submit}><RecoveryButton id="reset-submit" label={p.expired ? 'Restart password recovery' : 'Change password'} busyLabel="Changing password" busy={p.busy} onPress={p.expired ? p.onRestart : p.onSubmit} /></View>
  </View><RecoveryLink id="reset-cancel" label="Cancel and return to sign in" disabled={p.busy} onPress={p.onCancel} /></RecoveryFrame>;
}
