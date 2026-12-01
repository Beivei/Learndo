import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { DashboardShortcut } from '../../components/dashboard-shortcut';
import { Button, Copy } from '../../components/ui';
import { useStudentFocus } from './provider';
export function StudentFocusEntry() {
  const { data, busy, change, error, refresh } = useStudentFocus(), router = useRouter();
  const notice = data?.expiredNotices[0], active = data?.session?.status === 'running' || data?.session?.status === 'paused';
  return <View style={{ flexGrow: 1, flexBasis: 150, gap: 8 }}>
    {notice && <><Copy>Your previous Focus session expired. You can start a new session whenever you’re ready.</Copy>
      <Button label="Dismiss Focus notice" variant="quiet" disabled={busy} onPress={() => { void change(api => api.act(notice.id, 'dismiss-expiry')).catch(() => {}); }} /></>}
    <DashboardShortcut id="home-focus-shortcut" label="Focus Timer" accessibilityLabel={active ? 'Resume your Focus session. Open Focus Timer' : 'Focus Timer'} icon="timer" onPress={() => router.push('/student-focus')} />
    {error && <Button label="Reconnect Focus" variant="quiet" disabled={busy} onPress={() => void refresh()} />}
  </View>;
}
