import { router } from 'expo-router';
import { useAuth } from './provider';
import { RecoveryButton, RecoveryFrame, RecoveryLink, useRecoveryBack } from './recovery-ui';
export function ResetResultScreen() {
  const { recovery, recoveryFlow: flow, setNotice } = useAuth();
  const success = recovery.stage === 'success', uncertain = recovery.stage === 'uncertain';
  const finish = () => { if (success) setNotice('Password changed. Your previous sessions have ended. Sign in with your new password.'); flow.cancel(); router.replace('/(auth)/sign-in'); };
  useRecoveryBack(finish);
  return <RecoveryFrame id="reset-result" icon={success ? 'checkmark-circle-outline' : 'information-circle-outline'} title={success ? 'Password changed successfully!' : uncertain ? 'We couldn’t confirm the change' : 'Start a new request'} subtitle={success ? 'Your password has been updated. You can now sign in using your new password.' : uncertain ? 'Your password may have been updated, but we didn’t get a response. Try signing in with your new password.' : 'No password change has been confirmed.'}>
    <RecoveryButton id="reset-result-signin" label={uncertain ? 'Go to Sign in' : 'Back to Sign in'} busyLabel="Opening Sign in" onPress={finish} />
    {uncertain && <RecoveryLink id="reset-result-restart" label="Sign-in didn’t work? Restart password recovery" onPress={() => { flow.restart(); router.replace('/(auth)/forgot-password'); }} />}
  </RecoveryFrame>;
}
