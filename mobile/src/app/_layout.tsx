import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FocusProvider } from '../features/focus/focus-provider';
import { ShopProvider } from '../features/shop/shop-provider';
import { CompletionAudioProvider } from '../features/shop/completion-audio';
import { PreferencesProvider } from '../features/profile/preferences-provider';
import { studentBuild } from '../features/auth/config';
import { AuthProvider } from '../features/auth/provider';
import { AuthNavigation } from '../features/auth/navigation';
import { ThemeProvider } from '../theme/presentation';

export default function RootLayout() {
  if (studentBuild) return <SafeAreaProvider><ThemeProvider code={null}><AuthProvider><AuthNavigation /></AuthProvider></ThemeProvider></SafeAreaProvider>;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <ShopProvider>
        <CompletionAudioProvider>
          <PreferencesProvider><FocusProvider>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Protected guard={false}><Stack.Screen name="(auth)" /><Stack.Screen name="account" /><Stack.Screen name="(student)" /><Stack.Screen name="student-focus" /><Stack.Screen name="student-groups" /><Stack.Screen name="student-sections" /><Stack.Screen name="student-profile" /><Stack.Screen name="student-settings" /><Stack.Screen name="student-cor" /></Stack.Protected>
            </Stack>
          </FocusProvider></PreferencesProvider>
        </CompletionAudioProvider>
      </ShopProvider>
    </SafeAreaProvider>
  );
}
