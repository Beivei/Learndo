import { DevicePreferences, useDevicePreferences } from '../student-settings/device-preferences';
import { Stack } from 'expo-router';
import { Button, Feedback } from '../../components/ui';
import { AuthScreen } from './auth-ui';
import { useAuth } from './provider';
import { StudentWorkspaceProvider } from '../student-tasks/provider';
import { StudentFeaturesProvider } from '../student-features/provider';
import { StudentFocusProvider } from '../student-focus/provider';
import { StudentMoodProvider } from '../student-mood/provider';
export function AuthNavigation() {
  const { state, session } = useAuth();
  if (state.stage === 'loading' || state.stage === 'unavailable') return <AuthScreen title={state.stage === 'loading' ? 'Welcome to LearnDO' : "Couldn't connect"} subtitle={state.stage === 'loading' ? 'Opening your account…' : 'Check your Wi-Fi, then try again to open your account.'}>
    {state.error && <Feedback error message={state.error} />}
    <Button label="Retry connection" busy={state.busy} onPress={() => void session.restore()} />
    {state.stage === 'unavailable' && <Button label="Log out" variant="quiet" disabled={state.busy} onPress={() => void session.logout()} />}
  </AuthScreen>;
  const routes = <SessionRoutes stage={state.stage}/>;
  return state.stage === 'ready' && state.user ? <DevicePreferences key={state.user.id} owner={state.user.id}><StudentFeaturesProvider><StudentWorkspaceProvider><StudentFocusProvider><StudentMoodProvider>{routes}</StudentMoodProvider></StudentFocusProvider></StudentWorkspaceProvider></StudentFeaturesProvider></DevicePreferences> : routes;
}

function SessionRoutes({stage}:{stage:'ready'|'signedOut'}) {
  const prefs=useDevicePreferences();
  return <Stack screenOptions={{ headerShown: false, animation: prefs.owner && (!prefs.ready || prefs.reduceAnimations) ? 'none' : 'default' }}>
    <Stack.Protected guard={stage === 'signedOut'}><Stack.Screen name="(auth)" /></Stack.Protected>
    <Stack.Protected guard={stage === 'ready'}><Stack.Screen name="(student)" /><Stack.Screen name="account" /><Stack.Screen name="student-settings" /><Stack.Screen name="student-focus" /><Stack.Screen name="student-groups" /><Stack.Screen name="student-sections" /><Stack.Screen name="student-profile" /><Stack.Screen name="student-cor" /></Stack.Protected>
    <Stack.Protected guard={false}>{['(tabs)', 'groups', 'profile', 'settings', 'focus', 'badges'].map(name => <Stack.Screen key={name} name={name} />)}</Stack.Protected>
  </Stack>;
}
