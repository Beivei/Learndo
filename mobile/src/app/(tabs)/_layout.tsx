import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { classicBlue } from '../../theme/classic-blue';
import { bottomTabMetrics } from '../../navigation/tab-metrics';
import { useAppTheme } from '../../theme/presentation';

const icons = {
  index: 'home-outline',
  tasks: 'checkbox-outline',
  schedule: 'calendar-outline',
  shop: 'storefront-outline',
} as const;

export default function TabLayout() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const metrics = bottomTabMetrics(insets.bottom);
  return (
    <Tabs screenOptions={({ route }) => ({
      headerShown: false,
      tabBarActiveTintColor: classicBlue.colors.white,
      tabBarInactiveTintColor: theme.code === 'theme_classic_blue' ? '#C9DCFF'
        : theme.dark ? '#ADA2C7' : theme.code === 'theme_mint_breeze' ? '#BFDFD1' : '#DFD1F3',
      tabBarStyle: {
        backgroundColor: theme.header,
        borderTopWidth: 0,
        borderTopLeftRadius: classicBlue.radius.navigation,
        borderTopRightRadius: classicBlue.radius.navigation,
        ...metrics,
      },
      tabBarLabelStyle: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
      tabBarIcon: ({ color, size }) => (
        <Ionicons name={icons[route.name as keyof typeof icons] ?? 'ellipse-outline'} color={color} size={size} />
      ),
    })}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarAccessibilityLabel: 'Home tab' }} />
      <Tabs.Screen name="tasks" options={{ title: 'Tasks', tabBarAccessibilityLabel: 'Tasks tab' }} />
      <Tabs.Screen name="schedule" options={{ title: 'Schedule', tabBarAccessibilityLabel: 'Schedule tab' }} />
      <Tabs.Screen name="shop" options={{ title: 'Shop', tabBarAccessibilityLabel: 'Shop tab' }} />
    </Tabs>
  );
}
