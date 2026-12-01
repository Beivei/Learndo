import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { useUiColors } from './ui';

// Exact V9 timer/users paths rasterized at 4x; alpha masks use the current theme tint.
const icons = { timer: require('../../assets/dashboard/timer.png'), users: require('../../assets/dashboard/users.png') };
export function DashboardShortcut({ label, accessibilityLabel, icon, id, onPress, style }: {
  label: string; accessibilityLabel?: string; icon: keyof typeof icons; id: string; onPress(): void; style?: StyleProp<ViewStyle>;
}) {
  const colors = useUiColors();
  return <Pressable testID={id} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress}
    style={({ pressed }) => [styles.card, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }, style]}>
    <View testID={id + '-icon-box'} accessible={false} style={[styles.iconBox, { backgroundColor: colors.subtle }]}>
      <Image testID={id + '-icon'} accessible={false} importantForAccessibility="no" source={icons[icon]} resizeMode="contain" style={[styles.icon, { tintColor: colors.action }]} />
    </View>
    <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
  </Pressable>;
}
const styles = StyleSheet.create({
  card: { minHeight: 60, padding: 12, borderWidth: 1, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: { width: 34, height: 34, borderRadius: 10, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 22, height: 22 }, label: { flex: 1, minWidth: 0, fontSize: 16, lineHeight: 22, fontWeight: '700' },
});
