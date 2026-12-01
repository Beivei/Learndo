import { usePresentation } from '../theme/presentation';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { classicBlue } from '../theme/classic-blue';

type PlaceholderCardProps = {
  title: string;
  message: string;
  icon: ComponentProps<typeof Ionicons>['name'];
};

export function PlaceholderCard({ title, message, icon }: PlaceholderCardProps) {
  const { styles, ink, theme } = usePresentation(baseStyles);
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <View style={styles.body}>
        <Ionicons name={icon} size={36} color={ink(classicBlue.colors.heading)} />
        <Text style={styles.message}>{message}</Text>
      </View>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  card: { backgroundColor: classicBlue.colors.card, borderRadius: classicBlue.radius.card, padding: 20 },
  title: { color: classicBlue.colors.heading, fontSize: 18, fontWeight: '800', textAlign: 'center', marginBottom: 16 },
  body: { backgroundColor: classicBlue.colors.white, borderRadius: 14, padding: 24, alignItems: 'center', gap: 12 },
  message: { color: classicBlue.colors.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
});
