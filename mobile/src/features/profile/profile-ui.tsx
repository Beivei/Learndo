import type { PropsWithChildren, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen } from '../../components/screen';
import { useAppTheme } from '../../theme/presentation';

export function ProfilePage({ title, subtitle, children, headerAction }: PropsWithChildren<{ title: string; subtitle: string; headerAction?: ReactNode }>) {
  const theme = useAppTheme(), router = useRouter();
  return <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: theme.page }}>
    <Screen title={title} subtitle={subtitle} home headerAction={headerAction}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Back from ${title}`} onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={ui.back}>
        <Ionicons name="arrow-back" size={21} color={theme.heading} /><Text style={{ color: theme.heading, fontSize: 16, fontWeight: '700' }}>Back</Text>
      </Pressable>
      {children}
    </Screen>
  </SafeAreaView>;
}
export function Card({ title, children }: PropsWithChildren<{ title: string }>) {
  const t = useAppTheme();
  return <View style={[ui.card, { backgroundColor: t.surface }]}><Text accessibilityRole="header" style={[ui.heading, { color: t.heading }]}>{title}</Text>{children}</View>;
}
export function Copy({ children, alert = false }: PropsWithChildren<{ alert?: boolean }>) {
  const t = useAppTheme();
  return <Text accessibilityRole={alert ? 'alert' : undefined} style={{ color: alert ? (t.dark ? '#FF97A7' : '#AF1831') : t.text, fontSize: 14, lineHeight: 22 }}>{children}</Text>;
}
export function Button({ label, onPress, disabled = false }: { label: string; onPress(): void; disabled?: boolean }) {
  const t = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[ui.button, { backgroundColor: t.primary, opacity: disabled ? 0.5 : 1 }]}>
    <Text style={{ color: t.onPrimary, fontSize: 15, fontWeight: '700', textAlign: 'center' }}>{label}</Text>
  </Pressable>;
}
export function Line({ label, value }: { label: string; value: string | number }) {
  const t = useAppTheme();
  return <View style={ui.line}><Text style={{ color: t.text, fontSize: 14, flex: 1, lineHeight: 22 }}>{label}</Text><Text style={{ color: t.heading, fontSize: 15, fontWeight: '700', flexShrink: 1, textAlign: 'right', lineHeight: 22 }}>{value}</Text></View>;
}
export const ui = StyleSheet.create({
  card: { padding: 20, borderRadius: 20, gap: 13 }, heading: { fontSize: 18, fontWeight: '800' },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
  button: { minHeight: 48, borderRadius: 12, padding: 13, justifyContent: 'center', alignItems: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 18 },
  iconButton: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
});
