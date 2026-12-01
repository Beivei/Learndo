import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { space } from '../theme/ui-tokens';
import { Copy, useUiColors } from './ui';
import { MotionViewport, useMotionViewport } from '../features/student-profile/motion';

// Shared authenticated screen shell. Business state remains in feature providers.
export function AcademicScreen({ title, subtitle, action, children, scroll = true }: PropsWithChildren<{
  title: string; subtitle: string; action?: ReactNode; scroll?: boolean;
}>) {
  const colors = useUiColors();
  const viewport = useMotionViewport();
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  return <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: colors.background }]}>
    <MotionViewport revision={viewport.revision}>
    {focused && <StatusBar style={colors.dark ? 'light' : 'dark'} />}
    <View style={[styles.header, { borderColor: colors.border }]}>
      <Copy variant="caption" tone="action" style={styles.brand}>LearnDO</Copy>
      <View style={styles.heading}>
        <View style={styles.title}><Copy variant="title" accessibilityRole="header" style={styles.screenTitle}>{title}</Copy><Copy tone="muted">{subtitle}</Copy></View>
        {action}
      </View>
    </View>
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {scroll ? <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" onScroll={viewport.onScroll} scrollEventThrottle={200}>{children}</ScrollView>
        : <View style={[styles.content, styles.fill]}>{children}</View>}
    </KeyboardAvoidingView>
    </MotionViewport>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 }, header: { paddingHorizontal: 20, paddingTop: space.sm, paddingBottom: space.lg, gap: space.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  brand: { fontWeight: '700', letterSpacing: 0.3 }, screenTitle: { fontSize: 24, lineHeight: 32 },
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md },
  title: { flex: 1, minWidth: 150, gap: space.xs },
  content: { padding: 20, paddingBottom: space.xl, gap: space.xl, width: '100%', maxWidth: 760, alignSelf: 'center' },
});
