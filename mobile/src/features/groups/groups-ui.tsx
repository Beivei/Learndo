import type { PropsWithChildren } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Screen } from '../../components/screen';
import { ProfilePage, Button, Card, Copy, Line } from '../profile/profile-ui';
import { useAppTheme } from '../../theme/presentation';
import { useGroups } from './groups-provider';
export { Button, Card, Copy, Line };

export function GroupsPage({ title, children, form = false }: PropsWithChildren<{ title: string; form?: boolean }>) {
  const theme = useAppTheme(), router = useRouter();
  const notice = <Copy>Local demo · Saved on this phone only. Other students and their actions are samples. No real requests, notifications or account sync.</Copy>;
  if (!form) return <ProfilePage title={title} subtitle="Your section, your subjects.">{notice}{children}</ProfilePage>;
  return <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: theme.page }}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
    <Screen title={title} subtitle="Set up your local section." home scroll={false}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 18, paddingBottom: 28 }}>
      <Button label="Back" onPress={() => router.canGoBack() ? router.back() : router.replace('/groups')} />{notice}{children}
    </ScrollView></Screen>
  </KeyboardAvoidingView></SafeAreaView>;
}
export function GroupsStatus() {
  const { state, error, refresh, busy } = useGroups(), theme = useAppTheme();
  return <>{!state && !error && <ActivityIndicator accessibilityLabel="Loading local Groups" color={theme.heading} />}
    {error && <Card title="Groups notice"><Copy alert>{error}</Copy><Button label="Reload saved Groups" disabled={busy} onPress={() => void refresh()} /></Card>}
    {busy && <ActivityIndicator accessibilityLabel="Saving Groups change" color={theme.heading} />}</>;
}
export function Field({ label, value, onChange, numeric = false, disabled = false }: { label: string; value: string; onChange(value: string): void; numeric?: boolean; disabled?: boolean }) {
  const t = useAppTheme();
  return <View style={{ gap: 6 }}><Text style={{ color: t.text, fontWeight: '700', lineHeight: 21 }}>{label}</Text><TextInput accessibilityLabel={label} value={value} editable={!disabled} onChangeText={onChange} keyboardType={numeric ? 'number-pad' : 'default'} autoCapitalize="none" style={{ color: t.text, backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 13, minHeight: 48 }} /></View>;
}
export function Check({ label, checked, onChange, disabled = false }: { label: string; checked: boolean; onChange(value: boolean): void; disabled?: boolean }) {
  const t = useAppTheme();
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked, disabled }} disabled={disabled} onPress={() => onChange(!checked)} style={{ minHeight: 48, padding: 12, borderWidth: 1, borderColor: t.border, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10, opacity: disabled ? 0.5 : 1 }}>
    <Text style={{ color: t.heading, fontWeight: '800', fontSize: 20 }}>{checked ? '☑' : '☐'}</Text><Text style={{ flex: 1, color: t.text, lineHeight: 22 }}>{label}</Text>
  </Pressable>;
}
export function Progress({ fraction, label }: { fraction: number; label: string }) {
  const t = useAppTheme(), percent = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return <View style={{ gap: 8 }}><Copy>{label}</Copy><View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: percent }} style={{ height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: t.border }}><View style={{ height: 12, width: `${percent}%`, backgroundColor: t.primary }} /></View></View>;
}
