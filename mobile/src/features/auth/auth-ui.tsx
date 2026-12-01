import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Copy, Field, IconButton, Input, useUiColors } from '../../components/ui';
import { space } from '../../theme/ui-tokens';

export function AuthScreen({ title, subtitle, children }: PropsWithChildren<{ title: string; subtitle: string }>) {
  const colors = useUiColors();
  return <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
    <StatusBar style={colors.dark ? 'light' : 'dark'} />
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.brand}><View style={[styles.logo, { backgroundColor: colors.primary }]}>
          <Ionicons name="book-outline" size={28} color={colors.onPrimary} /></View><Copy variant="heading" tone="action">LearnDO</Copy></View>
        <View style={styles.heading}><Copy variant="title" accessibilityRole="header">{title}</Copy><Copy tone="muted">{subtitle}</Copy></View>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
export function PasswordField({ label = 'Password', hint, ...props }: TextInputProps & { label?: string; hint?: string }) {
  const [visible, setVisible] = useState(false);
  return <Field label={label} hint={hint}><View style={styles.password}>
    <Input {...props} accessibilityLabel={label} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false}
      spellCheck={false} style={styles.flex} />
    <IconButton icon={visible ? 'eye-off-outline' : 'eye-outline'} label={visible ? 'Hide ' + label : 'Show ' + label} onPress={() => setVisible(v => !v)} />
  </View></Field>;
}
const styles = StyleSheet.create({ fill: { flex: 1 }, flex: { flex: 1 }, content: { padding: 24, paddingBottom: 36, gap: space.xl, flexGrow: 1, maxWidth: 560, width: '100%', alignSelf: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 }, logo: { padding: 12, borderRadius: 16 },
  heading: { gap: 8, marginTop: 8 }, password: { flexDirection: 'row', alignItems: 'center', gap: 4 } });
