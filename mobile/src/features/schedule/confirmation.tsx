import { useRef } from 'react';
import { AccessibilityInfo, findNodeHandle, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Copy, useUiColors } from '../../components/ui';
import { useAccessibleMotion } from '../student-profile/motion';

export function ScheduleConfirmation({ title, message, yes, no = 'No', onNo, onYes, busy = false, destructive = false }: {
  title: string; message: string; yes: string; no?: string; onNo(): void; onYes(): void; busy?: boolean; destructive?: boolean;
}) {
  const colors = useUiColors(), { reduced } = useAccessibleMotion(), safe = useRef<View>(null), accepted = useRef(false);
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => { if (!busy) onNo(); }}
    onShow={() => { const tag = findNodeHandle(safe.current); if (tag) AccessibilityInfo.setAccessibilityFocus(tag); }}>
    <View style={styles.dim}>
      <View accessibilityViewIsModal style={[styles.card, { backgroundColor: colors.surface }]}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
          <Copy accessibilityRole="header" style={styles.title}>{title}</Copy>
          <Copy>{message}</Copy>
          <Pressable ref={safe} accessibilityRole="button" accessibilityLabel={no} disabled={busy} onPress={onNo}
            style={[styles.button, { backgroundColor: destructive ? colors.primary : colors.surface, borderColor: colors.action }]}>
            <Copy style={[styles.buttonText, { color: destructive ? colors.onPrimary : colors.action }]}>{no}</Copy>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={yes} disabled={busy} onPress={() => {
            if (accepted.current || busy) return;
            accepted.current = true; onYes();
          }} style={[styles.button, { backgroundColor: destructive ? colors.error : colors.primary, borderColor: 'transparent' }]}>
            <Copy style={[styles.buttonText, { color: destructive ? (colors.dark ? colors.background : colors.surface) : colors.onPrimary }]}>{yes}</Copy>
          </Pressable>
        </ScrollView>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  dim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(5,10,30,0.55)' },
  card: { width: '100%', maxWidth: 560, maxHeight: '95%', borderRadius: 16 },
  body: { padding: 20, gap: 10 },
  title: { fontSize: 20, lineHeight: 25, fontWeight: '700' },
  button: { minHeight: 48, borderRadius: 10, borderWidth: 1, padding: 12, justifyContent: 'center' },
  buttonText: { fontWeight: '600', textAlign: 'center' },
});
