import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import type { PropsWithChildren, Ref } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useUiColors } from '../../components/ui';
import { RegistrationButton, RegistrationInlineMessage, RegistrationMessage } from './registration-ui';
const RecoveryInline = RegistrationInlineMessage;
export { RegistrationButton as RecoveryButton, RecoveryInline, RegistrationMessage as RecoveryMessage };
export function useRecoveryBack(onBack: () => void) {
  useFocusEffect(useCallback(() => { const sub = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; }); return () => sub.remove(); }, [onBack]));
}
export function RecoveryFrame({ title, subtitle, icon, children, id }: PropsWithChildren<{ title: string; subtitle: React.ReactNode; icon: 'shield-checkmark-outline' | 'lock-closed-outline' | 'checkmark-circle-outline' | 'information-circle-outline'; id: string }>) {
  const c = useUiColors(), [keyboard, setKeyboard] = useState(false);
  useEffect(() => { const a = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true)), b = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false)); return () => { a.remove(); b.remove(); }; }, []);
  return <SafeAreaView testID={id} style={[s.fill, { backgroundColor: c.background }]}><StatusBar style={c.dark ? 'light' : 'dark'} />
    <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><ScrollView testID={id + '-scroll'} style={s.fill} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {!keyboard && <View style={s.brand}><View style={[s.logo, { backgroundColor: c.primary }]}><Ionicons accessible={false} name="book-outline" size={20} color={c.onPrimary} /></View><Text style={[s.wordmark, { color: c.primary }]}>LearnDO</Text></View>}
      <View style={[s.body, keyboard && s.keyboardBody]}><View style={s.heading}><View accessible={false} style={[s.tile, { backgroundColor: c.subtle }]}><Ionicons accessible={false} name={icon} size={26} color={c.primary} /></View><Text accessibilityRole="header" style={[s.title, { color: c.text }]}>{title}</Text><Text style={[s.subtitle, { color: c.muted }]}>{subtitle}</Text></View>{children}</View>
    </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
export function RecoveryLink({ label, onPress, disabled = false, id }: { label: string; onPress(): void; disabled?: boolean; id: string }) {
  const c = useUiColors();return <Pressable testID={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[s.link, { opacity: disabled ? 0.5 : 1 }]}><Text style={[s.linkText, { color: c.primary }]}>{label}</Text></Pressable>;
}
export function RecoveryPassword({ label, value, onChange, error, disabled, id, inputRef, onSubmit }: { label: string; value: string; onChange(v: string): void; error: string | null; disabled: boolean; id: string; inputRef?: Ref<TextInput>; onSubmit?(): void }) {
  const c = useUiColors(), [focused, setFocused] = useState(false), [visible, setVisible] = useState(false);
  useEffect(() => { const sub = AppState.addEventListener('change', v => { if (v !== 'active') setVisible(false); }); return () => sub.remove(); }, []);
  const border = disabled ? c.border : error ? c.error : focused ? c.primary : c.outline;
  return <View style={s.fieldGroup}><Text nativeID={id + '-label'} style={[s.label, { color: focused && !error && !disabled ? c.primary : c.text }]}>{label}</Text>
    <View testID={id + '-box'} style={[s.field, { borderColor: border, backgroundColor: disabled ? c.subtle : c.surface }]}><Ionicons accessible={false} name="lock-closed-outline" size={22} color={c.muted} />
      <TextInput ref={inputRef} testID={id} accessibilityLabel={label} accessibilityLabelledBy={id + '-label'} accessibilityHint={error ?? undefined} accessibilityState={{ disabled }} value={value} onChangeText={onChange} editable={!disabled} secureTextEntry={!visible} autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" autoCorrect={false} spellCheck={false} placeholder={id === 'reset-password' ? 'Enter new password' : 'Re-enter new password'} placeholderTextColor={c.muted} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onSubmitEditing={onSubmit} returnKeyType="done" selectionColor={c.primary} cursorColor={c.primary} underlineColorAndroid="transparent" style={[s.input, { color: c.text }]} />
      <Pressable testID={id + '-visibility'} accessibilityRole="button" accessibilityLabel={visible ? 'Hide password' : 'Show password'} accessibilityState={{ disabled, checked: visible }} disabled={disabled} onPress={() => { if (!disabled) setVisible(v => !v); }} style={[s.eye, { opacity: disabled ? 0.5 : 1 }]}><Ionicons accessible={false} name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color={c.muted} /></Pressable>
      {!disabled && focused && !error && <View pointerEvents="none" style={[s.focusRing, { borderColor: c.primary }]} />}
    </View>{error && <RecoveryInline id={id + '-error'} message={error} />}
  </View>;
}
export const recoveryStyles = StyleSheet.create({ form: { marginTop: 32, gap: 16 }, banner: { marginBottom: 4 }, submit: { marginTop: 8 } });
const s = StyleSheet.create({ fill: { flex: 1 }, content: { flexGrow: 1, paddingHorizontal: 28, paddingTop: 8, paddingBottom: 24, width: '100%', maxWidth: 560, alignSelf: 'center' }, brand: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }, logo: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }, wordmark: { fontSize: 18, lineHeight: 26, fontWeight: '700' }, body: { flexGrow: 1, justifyContent: 'center', paddingTop: 32, paddingBottom: 56 }, keyboardBody: { justifyContent: 'flex-start', paddingTop: 8, paddingBottom: 8 }, heading: { alignItems: 'center' }, tile: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }, title: { marginTop: 16, fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.5, textAlign: 'center' }, subtitle: { marginTop: 8, fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 334 }, link: { minHeight: 48, marginTop: 12, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 }, linkText: { fontSize: 15, lineHeight: 22, fontWeight: '600', textAlign: 'center' }, fieldGroup: { gap: 8 }, label: { fontSize: 14, lineHeight: 20, fontWeight: '600' }, field: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, gap: 12, borderWidth: 1, borderRadius: 14 }, input: { flex: 1, minWidth: 0, minHeight: 50, paddingVertical: 12, fontSize: 16, lineHeight: 24, paddingHorizontal: 0, includeFontPadding: false }, eye: { width: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' }, focusRing: { position: 'absolute', top: -3, bottom: -3, left: -3, right: -3, borderWidth: 3, borderRadius: 17, opacity: 0.14 } });
