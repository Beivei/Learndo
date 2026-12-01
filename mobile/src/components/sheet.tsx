import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Copy, IconButton, useUiColors } from './ui';
import { MotionViewport, useMotionViewport } from '../features/student-profile/motion';

export function Sheet({ title, onClose, children, reduceMotion = false }: PropsWithChildren<{ title: string; onClose(): void; reduceMotion?: boolean }>) {
  const colors = useUiColors(), viewport = useMotionViewport();
  return <Modal visible animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}><SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
    <MotionViewport revision={viewport.revision}>
      <View style={[styles.header, { borderColor: colors.border }]}><Copy variant="heading" accessibilityRole="header" style={styles.title}>{title}</Copy><IconButton icon="close" label="Close" onPress={onClose} /></View>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" onScroll={viewport.onScroll} scrollEventThrottle={200} contentContainerStyle={styles.content}>{children}</ScrollView></KeyboardAvoidingView>
    </MotionViewport>
  </SafeAreaView></Modal>;
}
const styles = StyleSheet.create({ fill: { flex: 1 }, header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth }, title: { flex: 1, minWidth: 0 }, content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 20, paddingBottom: 36, gap: 20 } });
