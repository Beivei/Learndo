import { Button, Copy, Feedback, Surface } from '../../components/ui';
import { AuthScreen } from './auth-ui';
import { useAuth } from './provider';
import { router } from 'expo-router';
export function AccountScreen() {
  const { state, session } = useAuth();
  if (!state.user) return null;
  return <AuthScreen title="Your account" subtitle="Your sign-in and account details">
    {state.error && <Feedback error message={state.error} />}
    <Surface><Copy variant="heading">Your account</Copy><Copy>{state.user.fullName}</Copy><Copy>{state.user.email}</Copy>
      <Copy variant="caption" tone="muted">Time zone: {state.user.timeZoneId}</Copy><Copy variant="label" tone="action">Email verified · Secure connection</Copy></Surface>
    <Surface><Copy variant="heading">Your study space</Copy><Copy tone="muted">Your tasks, schedule, groups, Focus and rewards are saved to this account.</Copy>
      <Button label="Open Profile" variant="secondary" onPress={() => router.push('/student-profile')} />
      <Button label="Open Home" onPress={() => router.replace('/(student)')} /></Surface>
    <Button label="Log out" busy={state.busy} onPress={() => void session.logout()} />
  </AuthScreen>;
}
