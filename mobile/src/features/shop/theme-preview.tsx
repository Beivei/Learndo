import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useAccessibleMotion } from '../student-profile/motion';
import { palettes } from '../../theme/palettes';
import type { ThemeCode } from './catalog';

export function ThemePreview({ code, onClose, accountMode = false }: { code: ThemeCode | null; onClose(): void; accountMode?: boolean }) {
  const { reduced } = useAccessibleMotion();
  const t = palettes[code ?? 'theme_classic_blue'];
  return <Modal visible={code !== null} animationType={reduced ? 'none' : 'slide'} onRequestClose={onClose}>
    <StatusBar style="light" />
    <SafeAreaView style={[styles.fill, { backgroundColor: t.page }]}>
      <View style={[styles.header, { backgroundColor: t.header }]}>
        <View style={styles.headerText}><Text style={styles.previewTitle}>{t.name}</Text><Text style={styles.previewNote}>Free preview · sample data</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close theme preview" onPress={onClose} style={styles.close}><Ionicons name="close" size={28} color="#FFFFFF" /></Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {t.dark && <Text accessible={false} style={[styles.stars, { color: t.accent }]}>✦     ·     ✧     ·     ✦</Text>}
        <Text style={[styles.welcome, { color: t.text }]}>Your study day, in {t.name}.</Text>
        <Text style={[styles.note, { color: t.muted }]}>Preview only. Your {accountMode ? 'points' : 'Demo Points'}, inventory and equipped theme stay unchanged.</Text>
        <View style={[styles.section, { backgroundColor: t.card }]}>
          <Text style={[styles.sectionTitle, { color: t.heading }]}>UPCOMING DEADLINES</Text>
          {[['Finish a practice worksheet', 'MATHE · Sample task', 'Today · 11:59 PM (Default)', '#C51E30'], ['Read the next chapter', 'OOPRGR · Sample task', 'Tomorrow · 9:00 AM', '#FFD43B'], ['Prepare discussion notes', 'PURPCOM · Sample task', 'Later this week', '#008A3B']].map(([title, subject, due, dot]) => <View key={title} style={[styles.sample, { backgroundColor: t.surface }]}>
            <View style={styles.row}><Text style={[styles.itemTitle, { color: t.text }]}>{title}</Text><Ionicons name="star" size={15} color={t.accent} /></View>
            <Text style={[styles.note, { color: t.muted }]}>{subject}</Text>
            <View style={styles.row}><View style={[styles.dot, { backgroundColor: dot }]} /><Text style={[styles.note, { color: t.text }]}>{due}</Text></View>
          </View>)}
        </View>
        <View style={[styles.section, { backgroundColor: t.card }]}><Text style={[styles.sectionTitle, { color: t.heading }]}>TODAY'S CLASSES</Text><View style={[styles.sample, { backgroundColor: t.surface }]}><Text style={[styles.itemTitle, { color: t.text }]}>Object Oriented Programming</Text><Text style={[styles.note, { color: t.muted }]}>OOPRGR · 3:00–6:00 PM · Room 413</Text></View></View>
        <View style={[styles.nav, { backgroundColor: t.header }]}>{(['home-outline', 'checkbox-outline', 'calendar-outline', 'storefront-outline'] as const).map(icon => <Ionicons key={icon} name={icon} color="#FFFFFF" size={26} />)}</View>
        <Pressable accessibilityRole="button" onPress={onClose} style={[styles.done, { backgroundColor: t.primary }]}><Text style={styles.doneText}>Close preview</Text></Pressable>
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
const styles = StyleSheet.create({
  fill: { flex: 1 }, header: { padding: 18, flexDirection: 'row', alignItems: 'center' }, headerText: { flex: 1, gap: 5 }, previewTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' }, previewNote: { color: '#FFFFFF', fontSize: 13 }, close: { padding: 10, minHeight: 48 },
  content: { padding: 20, gap: 16, paddingBottom: 32 }, welcome: { fontSize: 22, fontWeight: '700', lineHeight: 29 }, note: { fontSize: 13, lineHeight: 21 },
  section: { padding: 16, gap: 12, borderRadius: 20 }, sectionTitle: { fontSize: 17, fontWeight: '800' }, sample: { padding: 14, borderRadius: 14, gap: 5 }, itemTitle: { flex: 1, fontSize: 15, fontWeight: '700', lineHeight: 22 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 }, dot: { width: 9, height: 9, borderRadius: 5 }, nav: { padding: 20, borderRadius: 22, flexDirection: 'row', justifyContent: 'space-around' }, done: { minHeight: 48, padding: 14, alignItems: 'center', borderRadius: 14 }, doneText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' }, stars: { fontSize: 24, textAlign: 'center' },
});
