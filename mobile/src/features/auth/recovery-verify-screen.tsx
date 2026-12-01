import { AppState } from 'react-native';
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { useAuth } from './provider';
import { RecoveryVerifyView } from './recovery-verify-view';
import { RecoveryButton, RecoveryFrame, RecoveryLink, useRecoveryBack } from './recovery-ui';
export function RecoveryVerifyScreen() {
  const { recovery: s, recoveryFlow: flow } = useAuth(), [code, setCode] = useState(''), [resending, setResending] = useState(false), [serverErrorVisible, setServerErrorVisible] = useState(true);
  useEffect(() => { const timer = setInterval(() => flow.tick(), 1000), sub = AppState.addEventListener('change', v => { if (v === 'active') flow.tick(); }); return () => { clearInterval(timer); sub.remove(); }; }, [flow]);
  useEffect(() => { if (s.codeExpired || s.stage !== 'code') setCode(''); }, [s.codeExpired, s.stage]);
  const back = () => { if (flow.backToRequest()) { setCode(''); router.replace('/(auth)/forgot-password'); } };
  useRecoveryBack(back);
  if (s.stage !== 'code') return <RecoveryFrame id="recovery-verify-guard" title="Start a new request" subtitle="For your security, recovery stays only in this app session." icon="shield-checkmark-outline"><RecoveryButton id="recovery-start" label="Request a reset code" busyLabel="Opening recovery" onPress={() => { flow.restart(); router.replace('/(auth)/forgot-password'); }} /><RecoveryLink id="recovery-guard-cancel" label="Back to sign in" onPress={() => { flow.cancel(); router.replace('/(auth)/sign-in'); }} /></RecoveryFrame>;
  return <RecoveryVerifyView email={s.email} code={code} wait={s.wait} expired={s.codeExpired} busy={s.busy} resending={resending} error={serverErrorVisible ? s.error : null} errorCode={serverErrorVisible ? s.errorCode : null} resent={s.resent}
    onCode={v => { if (flow.getState().stage === 'code' && !flow.getState().busy && !flow.getState().codeExpired) { setCode(v.replace(/[^0-9]/g, '').slice(0, 6)); setServerErrorVisible(false); } }}
    onSubmit={() => { if (flow.getState().busy || code.length !== 6) return; setServerErrorVisible(true); const pending = code; setCode(''); void flow.verify(pending).then(ok => { if (ok) router.replace('/(auth)/reset-password'); }); }}
    onResend={() => { const current = flow.getState(); if (current.busy || current.wait) return; setServerErrorVisible(true); setCode(''); setResending(true); void flow.resend().finally(() => setResending(false)); }}
    onCancel={() => { if (flow.cancel()) { setCode(''); router.replace('/(auth)/sign-in'); } }} />;
}
