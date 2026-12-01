import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppTheme } from '../../theme/presentation';
import { useShop } from '../shop/shop-provider';
import { useFocusDemo } from '../focus/focus-provider';
import { usePreferences } from './preferences-provider';
import { demoPreferencesRepository as repository } from './demo-storage';
import { profileLimits, validateProfile } from './preferences-repository';
import type { ProfileInput } from './preferences-repository';
import { initials, equipmentLabels } from './model';
import { useProfileActivity } from './use-profile-activity';
import { Button, Card, Copy, Line, ProfilePage, ui } from './profile-ui';

export function ProfileScreen() {
  const theme = useAppTheme(), router = useRouter(), prefs = usePreferences(), shop = useShop(), focus = useFocusDemo();
  const activity = useProfileActivity();
  const [draft, setDraft] = useState<ProfileInput | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const errors = draft ? validateProfile(draft) : {};
  const details = prefs.state?.profile;
  return <ProfilePage title="My Profile" subtitle="Your study space, made personal." headerAction={
    <Pressable accessibilityRole="button" accessibilityLabel="Open Settings" onPress={() => router.push('/settings')} style={ui.iconButton}><Ionicons name="settings-outline" size={27} color="#FFFFFF" /></Pressable>}>
    <Card title="Your local profile">
      {prefs.error && <><Copy alert>{prefs.error}</Copy><Button label="Try loading profile again" onPress={() => void prefs.refresh()} /></>}
      {!details && !prefs.error && <ActivityIndicator accessibilityLabel="Loading local profile" color={theme.heading} />}
      {details && <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 15 }}>
          <View style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center' }}><Text style={{ color: theme.heading, fontSize: 26, fontWeight: '800' }}>{initials(details.fullName)}</Text></View>
          <View style={{ flex: 1, gap: 5 }}><Text style={{ color: theme.text, fontSize: 23, fontWeight: '800' }}>{details.fullName}</Text><Text style={{ color: theme.heading, fontSize: 14 }}>Learner · Default badge</Text>{!!details.course && <Copy>{details.course}</Copy>}{!!details.section && <Copy>Section {details.section}</Copy>}</View>
        </View>
        <Copy>Device-only demo details. No student account is connected. Email, student number and photo upload come with the backend.</Copy>
        <Button label="Edit local profile" disabled={prefs.busy || !!prefs.error} onPress={() => { setSubmitted(false); setDraft({ ...details }); }} />
      </>}
    </Card>
    <Card title="Saved activity">
      <Copy>Current data on this device, not lifetime achievements. Counts change when you uncheck or delete tasks.</Copy>
      {activity.tasks.status === 'loading' ? <ActivityIndicator accessibilityLabel="Loading saved task counts" color={theme.heading} /> : activity.tasks.status === 'error' ? <Copy alert>{activity.tasks.message}</Copy> : <>
        <Line label="Saved tasks" value={activity.tasks.data.saved} /><Line label="Currently completed" value={activity.tasks.data.completed} />
        <Line label="Unfinished" value={activity.tasks.data.unfinished} /><Line label="Currently completed this month" value={activity.tasks.data.completedThisMonth} />
        <Copy>Month follows Asia/Manila and the current completion date; this is not badge progress.</Copy>
      </>}
      {activity.meetings.status === 'ready' ? <Line label="Weekly class meetings" value={activity.meetings.data} /> : activity.meetings.status === 'error' ? <Copy alert>{activity.meetings.message}</Copy> : <Copy>Loading saved class meetings…</Copy>}
      <Line label="Latest saved Focus status" value={focus.error ? 'Unavailable' : !focus.state ? 'Loading…' : focus.state.session?.status ?? 'No session yet'} />
      <Copy>Only the latest Focus session is saved. No total Focus count is available.</Copy>
      <Button label="Refresh saved activity" onPress={() => { void activity.refresh(); void focus.refresh(); }} />
    </Card>
    <Card title="Streak Statistics">
      <Line label="Current Streak" value="Coming with backend" /><Line label="Longest Streak" value="Coming with backend" /><Line label="Monthly restores remaining (out of 3)" value="Not available yet" />
      <Copy>Productive dates and manual restores need verified server history. The demo does not invent a streak or spend restores.</Copy>
    </Card>
    <Card title="Badge Collection"><Copy>Learner is your free default. Achievement badges are earned and manually claimed for free; none are sold.</Copy><Button label="View Badge Collection" onPress={() => router.push('/badges')} /></Card>
    <Card title="Your workspace">
      {shop.state ? <><Line label="Demo Points" value={shop.state.balance.toLocaleString()} /><Line label="Equipped theme" value={equipmentLabels(shop.state).theme} /><Line label="Equipped sound" value={equipmentLabels(shop.state).sound} /></> : <Copy>{shop.error ?? 'Loading saved Shop equipment…'}</Copy>}
      <Button label="Open Settings" onPress={() => router.push('/settings')} />
    </Card>
    <Modal visible={draft !== null} animationType="slide" onRequestClose={() => { if (!prefs.busy) setDraft(null); }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.page }}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 22, gap: 18 }}>
        <Text accessibilityRole="header" style={{ color: theme.heading, fontSize: 24, fontWeight: '800' }}>Edit local profile</Text>
        <Copy>These details stay on this device. They do not update a student account.</Copy>
        {draft && (['fullName', 'course', 'section'] as const).map(key => <View key={key} style={{ gap: 7 }}>
          <Text style={{ color: theme.text, fontWeight: '700' }}>{key === 'fullName' ? 'Display name' : key === 'course' ? 'Course (optional)' : 'Section (optional)'}</Text>
          <TextInput accessibilityLabel={key === 'fullName' ? 'Display name' : key === 'course' ? 'Course' : 'Section'} value={draft[key]} editable={!prefs.busy} onChangeText={value => setDraft({ ...draft, [key]: value })} autoCapitalize="words" style={{ backgroundColor: theme.surface, color: theme.text, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 14, minHeight: 48 }} />
          <Copy>{[...draft[key].trim()].length} / {profileLimits[key]} characters</Copy>
          {submitted && errors[key] && <Copy alert>{errors[key]}</Copy>}
        </View>)}
        {prefs.error && <Copy alert>{prefs.error}</Copy>}
        <Button label={prefs.busy ? 'Saving…' : 'Save local profile'} disabled={prefs.busy} onPress={() => { setSubmitted(true); if (draft && !Object.keys(errors).length) void prefs.act(() => repository.saveProfile(draft)).then(saved => { if (saved) setDraft(null); }); }} />
        <Button label="Cancel editing" disabled={prefs.busy} onPress={() => setDraft(null)} />
      </ScrollView></KeyboardAvoidingView></SafeAreaView>
    </Modal>
  </ProfilePage>;
}
