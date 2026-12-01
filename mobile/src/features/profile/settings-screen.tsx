import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { ActivityIndicator, Switch, View } from 'react-native';
import { useAppTheme } from '../../theme/presentation';
import { useShop } from '../shop/shop-provider';
import { demoShopRepository } from '../shop/demo-storage';
import { usePreferences } from './preferences-provider';
import { demoPreferencesRepository } from './demo-storage';
import { equipmentLabels } from './model';
import { Button, Card, Copy, Line, ProfilePage } from './profile-ui';

export function SettingsScreen() {
  const router = useRouter(), theme = useAppTheme(), shop = useShop(), prefs = usePreferences();
  return <ProfilePage title="Settings" subtitle="Small preferences for a calmer study day.">
    <Card title="Sound effects">
      {shop.error && <><Copy alert>{shop.error}</Copy><Button label="Reload sound preferences" onPress={() => void shop.refresh()} /></>}
      {shop.state ? <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ flex: 1 }}><Copy>Sound effects</Copy></View><Switch accessibilityLabel="Sound effects" value={shop.state.soundEffectsEnabled} disabled={shop.busy || !!shop.error} onValueChange={enabled => void shop.act(() => demoShopRepository.setSoundEffects(enabled))} trackColor={{ false: theme.border, true: theme.primary }} thumbColor="#FFFFFF" /></View>
        <Copy>The same saved switch used by Reward Shop previews and Task/Focus completion sounds. Phone media volume and Silent Mode also apply.</Copy>
        <Line label="Equipped completion sound" value={equipmentLabels(shop.state).sound} />
      </> : !shop.error && <ActivityIndicator accessibilityLabel="Loading sound preferences" color={theme.heading} />}
      <Button label="Preview or choose sounds in Reward Shop" onPress={() => router.navigate('/shop')} />
    </Card>
    <Card title="Focus preferences">
      {prefs.error && <><Copy alert>{prefs.error}</Copy><Button label="Reload local preferences" onPress={() => void prefs.refresh()} /></>}
      {prefs.state ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ flex: 1 }}><Copy>Keep Screen Awake</Copy></View><Switch accessibilityLabel="Keep Screen Awake" value={prefs.state.keepScreenAwake} disabled={prefs.busy || !!prefs.error} onValueChange={enabled => void prefs.act(() => demoPreferencesRepository.setKeepScreenAwake(enabled))} trackColor={{ false: theme.border, true: theme.primary }} thumbColor="#FFFFFF" /></View> : !prefs.error && <ActivityIndicator accessibilityLabel="Loading Focus preferences" color={theme.heading} />}
      <Copy>Off by default. Saved on this device and shared with Focus. It keeps the screen on only while a Focus session is running, the timer screen is visible and LearnDO is in the foreground. Pause, leaving the timer or locking your phone still works.</Copy>
      <Button label="Open Focus Timer" onPress={() => router.push('/focus')} />
    </Card>
    <Card title="Appearance">
      <Line label="Equipped theme" value={shop.state ? equipmentLabels(shop.state).theme : 'Not loaded'} />
      <Copy>Themes and completion sounds are independent. Preview free, purchase once when needed, then equip in Reward Shop.</Copy>
      <Button label="Browse themes in Reward Shop" onPress={() => router.navigate('/shop')} />
    </Card>
    <Card title="About LearnDO">
      <Line label="App version" value={Constants.expoConfig?.version ?? 'Demo'} /><Line label="Storage" value="Local demo on this device" /><Line label="Calendar time zone" value="Asia/Manila" />
      <Copy>Expo / React Native demo for November 6, 2026. Student accounts, sync, push notifications, streaks, rewards and badge claims come with the backend. Demo Points are separate from earned personal points.</Copy>
      <Copy>Planned audio option: Play completion sounds in Silent Mode (default OFF). It is not implemented; current audio behavior is unchanged.</Copy>
    </Card>
  </ProfilePage>;
}
