import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../theme/presentation';
import { bottomTabMetrics } from '../../navigation/tab-metrics';
export default function StudentTabs() {
  const theme = useAppTheme(), insets = useSafeAreaInsets();
  return <Tabs screenOptions={({ route }) => ({ headerShown: false, tabBarActiveTintColor: '#FFFFFF', tabBarInactiveTintColor: '#C9DCFF',
    tabBarStyle: { backgroundColor: theme.header, borderTopWidth: 0, ...bottomTabMetrics(insets.bottom) },
    tabBarLabelStyle: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
    tabBarIcon: ({ color, size }) => <Ionicons name={route.name === 'index' ? 'home-outline' : route.name === 'tasks' ? 'checkbox-outline' : route.name === 'schedule' ? 'calendar-outline' : 'storefront-outline'} color={color} size={size} /> })}>
    <Tabs.Screen name="index" options={{ title: 'Home', tabBarAccessibilityLabel: 'Home tab' }} />
    <Tabs.Screen name="tasks" options={{ title: 'Tasks', tabBarAccessibilityLabel: 'Tasks tab' }} />
    <Tabs.Screen name="schedule" options={{ title: 'Schedule', tabBarAccessibilityLabel: 'Schedule tab' }} />
    <Tabs.Screen name="shop" options={{ title: 'Shop', tabBarAccessibilityLabel: 'Shop tab' }} />
  </Tabs>;
}
