import { Stack } from 'expo-router';
import { useAccessibleMotion } from '../../features/student-profile/motion';
export default function SettingsStack() {
  const { reduced } = useAccessibleMotion();
  return <Stack screenOptions={{headerShown:false,animation:reduced?'none':'default'}}/>;
}
