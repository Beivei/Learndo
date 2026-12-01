import Ionicons from '@expo/vector-icons/Ionicons';
import type { PropsWithChildren, ReactNode } from 'react';
import { useRef } from 'react';
import { AccessibilityInfo, findNodeHandle, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Copy, IconButton, useUiColors } from '../../components/ui';
import { useAccessibleMotion } from './motion';

export function ProfileHeader({ title, back, settings }: { title: string; back(): void; settings?(): void }) {
  return <View style={styles.header}>
    <IconButton icon="arrow-back" label="Back" onPress={back} />
    <Copy accessibilityRole="header" variant="heading" style={styles.title}>{title}</Copy>
    {settings ? <IconButton icon="settings-outline" label="Account settings" onPress={settings} /> : <View style={styles.headerEnd} />}
  </View>;
}

export function ProfileProgress({ current, total, label }: { current: number; total: number; label: string }) {
  const colors = useUiColors();
  const bounded = Math.min(Math.max(current, 0), total);
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityValue={{ min: 0, max: total, now: bounded }}
    style={[styles.track, { backgroundColor: colors.subtle }]}>
    <View style={[styles.fill, { width: total > 0 ? `${100 * bounded / total}%` as const : '0%', backgroundColor: colors.primary }]} />
  </View>;
}

export function ProfileChip({ label, selected, onPress }: { label: string; selected: boolean; onPress(): void }) {
  const colors = useUiColors();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}
    style={({ pressed }) => [styles.chip, {
      backgroundColor: selected ? colors.primary : colors.surface, borderColor: selected ? colors.primary : colors.border,
      opacity: pressed ? 0.76 : 1,
    }]}>
    <Copy variant="label" style={{ color: selected ? colors.onPrimary : colors.action, textAlign: 'center' }}>{label}</Copy>
  </Pressable>;
}

export function ProfileDialog({ title, close, centered = false, footer, children }: PropsWithChildren<{
  title?: string; close(): void; centered?: boolean; footer?: ReactNode;
}>) {
  const colors = useUiColors(), { reduced } = useAccessibleMotion(), { fontScale, height } = useWindowDimensions();
  const content = useRef<View>(null);
  const scrollFooter = centered || height < 510 || fontScale > 1.45;
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={close}
    onShow={() => { const target = findNodeHandle(content.current); if (target) AccessibilityInfo.setAccessibilityFocus(target); }}>
    <View style={[styles.backdrop, centered && styles.center]}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onPress={close} />
      <SafeAreaView edges={centered ? ['left', 'right'] : ['bottom', 'left', 'right']} accessibilityViewIsModal
        style={[styles.sheet, centered && styles.centeredSheet, { backgroundColor: colors.surface }]}>
        <ScrollView style={styles.scroller} contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
          {title ? <View ref={content} accessible accessibilityRole="header" accessibilityLabel={title}>
            <Copy variant="heading" style={centered ? styles.centerText : undefined}>{title}</Copy>
          </View> : <View ref={content} accessible accessibilityRole="header" accessibilityLabel="Badge details" />}
          {children}
          {scrollFooter && footer && <View style={styles.footer}>{footer}</View>}
        </ScrollView>
        {!scrollFooter && footer && <View style={styles.footer}>{footer}</View>}
      </SafeAreaView>
    </View>
  </Modal>;
}

export function InlineProfileLink({ label, arrow, onPress }: { label: string; arrow?: boolean; onPress(): void }) {
  const colors = useUiColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.link}>
    <Copy variant="label" tone="action">{label}</Copy>
    {arrow && <Ionicons accessible={false} name="chevron-forward" color={colors.action} size={15} />}
  </Pressable>;
}
const styles = StyleSheet.create({
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 5, paddingBottom: 3 },
  headerEnd: { width: 48 },
  title: { flex: 1, minWidth: 0, textAlign: 'center', fontSize: 17, lineHeight: 24 },
  track: { borderRadius: 6, height: 8, width: '100%', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 6 },
  chip: { minHeight: 48, minWidth: 48, maxWidth: '100%', borderWidth: 1, borderRadius: 26, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,24,47,0.56)', justifyContent: 'flex-end' },
  center: { justifyContent: 'center', padding: 14 },
  centeredSheet: { borderRadius: 22, maxWidth: 460, width: '100%', alignSelf: 'center' },
  sheet: { maxHeight: '92%', padding: 14, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  scroller: { flexGrow: 0, flexShrink: 1 },
  sheetBody: { gap: 8, paddingBottom: 3 },
  footer: { gap: 8, paddingTop: 8 },
  centerText: { textAlign: 'center' },
  link: { minHeight: 48, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 3 },
});

