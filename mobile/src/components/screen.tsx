import { usePresentation } from '../theme/presentation';
import type { PropsWithChildren, ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { classicBlue } from '../theme/classic-blue';

type ScreenProps = PropsWithChildren<{ title: string; subtitle: string; home?: boolean; scroll?: boolean; headerAction?: ReactNode }>;

export function Screen({ title, subtitle, home = false, scroll = true, children, headerAction }: ScreenProps) {
  const { styles, ink, theme } = usePresentation(baseStyles);
  return (
    <View style={[styles.screen, home && styles.home]}>
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.header, { backgroundColor: theme.header }]}>
        <View style={styles.headerContent}>
          <Text style={styles.brand}>LearnDO</Text>
          {headerAction ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text accessibilityRole="header" style={[styles.title, { flex: 1 }]}>{title}</Text>
            {headerAction}
          </View> : <Text accessibilityRole="header" style={styles.title}>{title}</Text>}
        </View>
      </SafeAreaView>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.subtitle}>{subtitle}</Text>
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.fill]}>
          <Text style={styles.subtitle}>{subtitle}</Text>
          {children}
        </View>
      )}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: classicBlue.colors.white },
  home: { backgroundColor: classicBlue.colors.page },
  header: { backgroundColor: classicBlue.colors.primary },
  headerContent: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 },
  brand: { color: '#CADCFF', fontSize: 14, fontWeight: '600', marginBottom: 8 },
  title: { color: classicBlue.colors.white, fontSize: 28, fontWeight: '700' },
  content: { padding: 20, gap: 20, paddingBottom: 32 },
  fill: { flex: 1 },
  subtitle: { color: classicBlue.colors.text, fontSize: 16, lineHeight: 24 },
});
