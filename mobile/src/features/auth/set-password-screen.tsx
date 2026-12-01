import { AppState } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import type { TextInput } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from './provider';
import { passwordFieldError } from './validation';
import { SetPasswordView } from './set-password-view';
import { ResetResultScreen } from './reset-result-screen';
import { RecoveryButton, RecoveryFrame, RecoveryLink, useRecoveryBack } from './recovery-ui';
export function SetPasswordScreen() {
  const { recovery: s, recoveryFlow: flow } = useAuth(), [password, setPassword] = useState(''), [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password: string | null; confirm: string | null }>({ password: null, confirm: null });
  const passwordRef = useRef<TextInput>(null), confirmRef = useRef<TextInput>(null), validated = useRef(false);
  const [serverErrorVisible, setServerErrorVisible] = useState(true);
  useEffect(() => { flow.tick(); const timer = setInterval(() => flow.tick(), 1000), sub = AppState.addEventListener('change', v => { if (v === 'active') flow.tick(); }); return () => { clearInterval(timer); sub.remove(); }; }, [flow]);
  useEffect(() => { if (s.stage === 'expired' || s.stage === 'unavailable' || s.stage === 'uncertain') { setPassword(''); setConfirm(''); setErrors({ password: null, confirm: null }); } }, [s.stage]);
  const back = () => { if (flow.getState().stage === 'uncertain') { if (flow.cancel()) router.replace('/(auth)/sign-in'); return; } if (flow.backToVerify()) { setPassword(''); setConfirm(''); router.replace('/(auth)/verify-reset-code'); } };
  useRecoveryBack(back);
  if (s.stage === 'uncertain') return <ResetResultScreen />;
  if (!['verified', 'expired', 'unavailable'].includes(s.stage)) return <RecoveryFrame id="set-password-guard" title="Start a new request" subtitle="Verify your code before setting a new password." icon="lock-closed-outline"><RecoveryButton id="reset-guard-start" label="Request a reset code" busyLabel="Opening recovery" onPress={() => { flow.restart(); router.replace('/(auth)/forgot-password'); }} /><RecoveryLink id="reset-guard-cancel" label="Back to sign in" onPress={() => { flow.cancel(); router.replace('/(auth)/sign-in'); }} /></RecoveryFrame>;
  const expired = s.stage === 'expired' || s.stage === 'unavailable';
  async function submit() {
    if (flow.getState().busy || flow.getState().stage !== 'verified') return;
    const next = { password: passwordFieldError(password), confirm: password.normalize('NFC') === confirm.normalize('NFC') ? null : 'Passwords do not match.' };
    validated.current = true; setServerErrorVisible(true); setErrors(next); if (next.password || next.confirm) { (next.password ? passwordRef : confirmRef).current?.focus(); return; }
    const a = password, b = confirm; setPassword(''); setConfirm('');
    if (await flow.complete(a, b)) router.replace('/(auth)/reset-password-success');
  }
  return <SetPasswordView password={expired ? '' : password} confirm={expired ? '' : confirm} errors={expired ? { password: null, confirm: null } : errors} busy={s.busy} expired={expired} error={expired || serverErrorVisible ? s.error : null} passwordRef={passwordRef} confirmRef={confirmRef} onPassword={v => {
      if (flow.getState().stage !== 'verified' || flow.getState().busy) return;
      setPassword(v); setServerErrorVisible(false);
      if (validated.current) setErrors({ password: passwordFieldError(v), confirm: v.normalize('NFC') === confirm.normalize('NFC') ? null : 'Passwords do not match.' });
    }} onConfirm={v => {
      if (flow.getState().stage !== 'verified' || flow.getState().busy) return;
      setConfirm(v); setServerErrorVisible(false);
      if (validated.current) setErrors(previous => ({ ...previous, confirm: password.normalize('NFC') === v.normalize('NFC') ? null : 'Passwords do not match.' }));
    }} onSubmit={() => void submit()}
    onRestart={() => { if (flow.restart()) { setPassword(''); setConfirm(''); router.replace('/(auth)/forgot-password'); } }} onCancel={() => { if (flow.cancel()) { setPassword(''); setConfirm(''); router.replace('/(auth)/sign-in'); } }} />;
}
