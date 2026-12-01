import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Screen } from '../../components/screen';
import { classicBlue } from '../../theme/classic-blue';
import { usePresentation } from '../../theme/presentation';
import { palettes } from '../../theme/palettes';
import { catalog } from './catalog';
import type { ShopItem, ThemeCode } from './catalog';
import { equipped, owns } from './repository';
import { demoShopRepository as repository } from './demo-storage';
import { useShop } from './shop-provider';
import { ThemePreview } from './theme-preview';
import { useCompletionAudio } from './completion-audio';

export function ShopScreen() {
  const { styles, theme } = usePresentation(baseStyles);
  const { state, busy, error, refresh, act } = useShop();
  const audio = useCompletionAudio();
  const [preview, setPreview] = useState<ThemeCode | null>(null);
  useFocusEffect(useCallback(() => { void refresh(); return () => audio.stop(); }, [refresh, audio.stop]));
  function buy(item: ShopItem) {
    Alert.alert('Buy with Demo Points?', `${item.name} costs ${item.price.toLocaleString()} Demo Points. You will own it on this device. Purchases are final; this is a local demo.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Buy item', onPress: () => void act(() => repository.purchase(item.code)) },
    ]);
  }
  function itemCard(item: ShopItem) {
    if (!state) return null;
    const owned = owns(state, item), active = equipped(state, item), insufficient = !owned && state.balance < item.price;
    const palette = item.kind === 'theme' ? palettes[item.code] : null;
    return <View key={item.code} style={styles.item}>
      {palette && <View accessible={false} style={[styles.swatch, { backgroundColor: palette.page, borderColor: palette.border }]}><View style={[styles.swatchHeader, { backgroundColor: palette.header }]} /><View style={[styles.swatchCard, { backgroundColor: palette.surface }]}><View style={[styles.swatchLine, { backgroundColor: palette.accent }]} /></View>{palette.dark && <Text style={[styles.swatchStar, { color: palette.accent }]}>✦</Text>}</View>}
      <View style={styles.itemTop}><Text style={styles.itemTitle}>{item.name}</Text>{active && <View style={styles.equipped}><Ionicons name="checkmark-circle" color={theme.heading} size={16} /><Text style={styles.equippedText}>Equipped</Text></View>}</View>
      <Text style={styles.description}>{item.description}</Text>
      <Text style={styles.price}>{item.price === 0 ? 'Free default' : owned ? 'Owned' : `${item.price.toLocaleString()} Demo Points`}</Text>
      {insufficient && <Text style={styles.error}>Not enough Demo Points</Text>}
      <View style={styles.buttons}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Preview ${item.name}`} disabled={item.kind === 'sound' && !state.soundEffectsEnabled} onPress={() => {
          if (item.kind === 'theme') { audio.stop(); setPreview(item.code); } else audio.preview(item.code);
        }} style={[styles.button, styles.preview, item.kind === 'sound' && !state.soundEffectsEnabled && styles.disabled]}><Ionicons name={item.kind === 'theme' ? 'eye-outline' : 'play'} size={17} color={theme.accent} /><Text style={styles.previewText}>Preview</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={active ? `${item.name}, Equipped` : owned ? `Equip ${item.name}` : `Buy ${item.name} for ${item.price} Demo Points`} accessibilityState={{ disabled: busy || active || insufficient || !!error }} disabled={busy || active || insufficient || !!error}
          onPress={() => owned ? void act(() => repository.equip(item.code)) : buy(item)} style={[styles.button, styles.buy, (busy || active || insufficient || !!error) && styles.disabled]}><Text style={styles.buyText}>{active ? 'Equipped' : owned ? 'Equip' : 'Buy'}</Text></Pressable>
      </View>
    </View>;
  }
  return <Screen title="Reward Shop" subtitle="A little reward. A workspace that feels like you." home>
    <View style={styles.wallet}><View style={styles.walletTitle}><Ionicons name="star" color={theme.heading} size={23} /><Text style={styles.walletLabel}>Demo Points</Text></View><Text accessibilityLabel={state ? `${state.balance} Demo Points` : 'Loading Demo Points'} style={styles.balance}>{state ? state.balance.toLocaleString() : '…'}</Text><Text style={styles.description}>Local demonstration only · Starts with 6,000 once. Tasks and Focus do not add points.</Text></View>
    {error && <View style={styles.notice}><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.button}><Text style={styles.previewText}>Try again</Text></Pressable></View>}
    {busy && <ActivityIndicator accessibilityLabel="Saving demo Shop change" color={theme.accent} />}
    {!state && !error && <ActivityIndicator accessibilityLabel="Loading Demo Points wallet" color={theme.accent} />}
    {state && <>
      <View style={styles.section}><View style={styles.sectionTitleRow}><Ionicons name="color-palette-outline" color={theme.heading} size={23} /><Text accessibilityRole="header" style={styles.sectionTitle}>THEMES</Text></View><Text style={styles.description}>Preview every theme free. Buy once, then equip whenever you like.</Text>{catalog.filter(item => item.kind === 'theme').map(itemCard)}</View>
      <View style={styles.section}><View style={styles.sectionTitleRow}><Ionicons name="medal-outline" color={theme.heading} size={23} /><Text accessibilityRole="header" style={styles.sectionTitle}>ACHIEVEMENT BADGES</Text></View><Text style={styles.description}>Badges are earned and claimed for free. Badge progress and claims are coming later; no badges are sold here.</Text></View>
      <View style={styles.section}><View style={styles.sectionTitleRow}><Ionicons name="musical-notes-outline" color={theme.heading} size={23} /><Text accessibilityRole="header" style={styles.sectionTitle}>COMPLETION SOUNDS</Text></View><Text style={styles.description}>Six original, short sound effects. Theme and sound equipment are independent.</Text><View style={styles.soundSetting}><Text style={styles.itemTitle}>Sound effects</Text><Switch accessibilityLabel="Demo sound effects" value={state.soundEffectsEnabled} onValueChange={enabled => void act(() => repository.setSoundEffects(enabled))} disabled={busy || !!error} trackColor={{ false: theme.border, true: theme.primary }} thumbColor="#FFFFFF" /></View><Text style={styles.description}>Previews and completion sounds follow this switch. Phone volume and silent settings also apply.</Text>{catalog.filter(item => item.kind === 'sound').map(itemCard)}<Pressable accessibilityRole="button" onPress={audio.stop} style={[styles.button, styles.preview]}><Text style={styles.previewText}>Stop preview</Text></Pressable>{audio.error && <Text accessibilityRole="alert" style={styles.error}>{audio.error}</Text>}</View>
    </>}
    <ThemePreview code={preview} onClose={() => setPreview(null)} />
  </Screen>;
}
const baseStyles = StyleSheet.create({
  wallet: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 20, gap: 8 }, walletTitle: { flexDirection: 'row', gap: 8, alignItems: 'center' }, walletLabel: { color: classicBlue.colors.heading, fontSize: 16, fontWeight: '700' }, balance: { color: classicBlue.colors.text, fontSize: 36, fontWeight: '800' },
  section: { backgroundColor: classicBlue.colors.card, borderRadius: 22, padding: 16, gap: 14 }, sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }, sectionTitle: { flex: 1, color: classicBlue.colors.heading, fontSize: 18, fontWeight: '800' }, description: { fontSize: 13, lineHeight: 21, color: classicBlue.colors.muted },
  item: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, gap: 8 }, itemTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }, itemTitle: { flex: 1, color: classicBlue.colors.text, fontWeight: '700', fontSize: 16 }, equipped: { flexDirection: 'row', gap: 4, alignItems: 'center' }, equippedText: { color: classicBlue.colors.heading, fontSize: 12, fontWeight: '700' },
  price: { color: classicBlue.colors.heading, fontSize: 15, fontWeight: '700' }, buttons: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' }, button: { minHeight: 46, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }, preview: { backgroundColor: '#EAF2FF' }, previewText: { color: classicBlue.colors.primary, fontSize: 14, fontWeight: '700' }, buy: { backgroundColor: classicBlue.colors.primary, minWidth: 94 }, buyText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' }, disabled: { opacity: 0.5 },
  swatch: { height: 82, borderRadius: 12, borderWidth: 1, overflow: 'hidden' }, swatchHeader: { height: 20 }, swatchCard: { margin: 10, padding: 10, borderRadius: 6, width: '65%' }, swatchLine: { height: 5, width: '70%', borderRadius: 3 }, swatchStar: { position: 'absolute', right: 16, top: 32, fontSize: 24 }, soundSetting: { flexDirection: 'row', alignItems: 'center', gap: 10 }, notice: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16 }, error: { color: '#AF1831', fontSize: 13, lineHeight: 21 },
});
