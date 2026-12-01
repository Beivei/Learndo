import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Copy, IconButton, useUiColors } from '../../components/ui';
import { DecoratedName, ProfileAvatar } from '../student-profile/appearance';
import type { Appearance } from '../student-profile/catalog';

type Icon = ComponentProps<typeof Ionicons>['name'];

export function GroupAction({ label, icon, disabled, floating, accessibilityLabel, onPress }: {
  label: string; icon?: Icon; disabled?: boolean; floating?: boolean; accessibilityLabel?: string; onPress(): void;
}) {
  const c = useUiColors(), ink = floating ? c.onPrimary : c.action;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress} style={({ pressed }) => [s.action, floating && s.floating,
      { backgroundColor: floating ? c.primary : 'transparent', opacity: disabled ? 0.55 : pressed ? 0.75 : 1 }]}>
    {icon && <Ionicons name={icon} size={20} color={ink} />}
    <Copy style={[s.actionLabel, { color: ink }]}>{label}</Copy>
  </Pressable>;
}

export function GroupActionRow({ label, detail, icon, disabled, danger, onPress }: {
  label: string; detail?: string; icon?: Icon; disabled?: boolean; danger?: boolean; onPress(): void;
}) {
  const c = useUiColors();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.row, { borderColor: c.border, opacity: disabled ? 0.55 : pressed ? 0.75 : 1 }]}>
    {icon && <Ionicons name={icon} color={danger ? c.error : c.action} size={21} />}
    <View style={s.grow}>
      <Copy tone={danger ? 'error' : undefined} style={s.actionLabel}>{label}</Copy>
      {detail && <Copy tone="muted" variant="caption">{detail}</Copy>}
    </View>
    <Ionicons name="chevron-forward" color={c.muted} size={18} />
  </Pressable>;
}

export function GroupForm({ title, onClose, children, footer, reduced, disabled, scrollRef }: PropsWithChildren<{
  title: string; onClose(): void; footer: ReactNode; reduced: boolean; disabled?: boolean; scrollRef?: React.Ref<ScrollView>;
}>) {
  const c = useUiColors();
  return <Modal visible animationType={reduced ? 'none' : 'slide'} onRequestClose={onClose}>
    <SafeAreaView style={[s.grow, { backgroundColor: c.background }]} accessibilityViewIsModal>
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      <KeyboardAvoidingView style={s.grow} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={s.formHeader}>
          <IconButton icon="arrow-back" label="Back" disabled={disabled} onPress={() => { Keyboard.dismiss(); onClose(); }} />
          <Copy accessibilityRole="header" style={s.title}>{title}</Copy>
        </View>
        <ScrollView ref={scrollRef} style={s.grow}
          contentContainerStyle={s.formBody} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {children}
        </ScrollView>
        <View style={[s.footer, { borderColor: c.border }]}>{footer}</View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

export function GroupSheet({ title, onClose, reduced, children }: PropsWithChildren<{ title: string; onClose(): void; reduced: boolean }>) {
  const c = useUiColors();
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onClose}>
    <KeyboardAvoidingView style={s.scrim} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={onClose} />
      <SafeAreaView accessibilityViewIsModal edges={['bottom', 'left', 'right']} style={[s.sheet, { backgroundColor: c.surface }]}>
        <View style={s.sheetHeader}><Copy accessibilityRole="header" style={s.title}>{title}</Copy>
          <IconButton icon="close" label="Close" onPress={() => { Keyboard.dismiss(); onClose(); }} /></View>
        <ScrollView style={s.sheetScroll} contentContainerStyle={s.sheetBody} keyboardShouldPersistTaps="handled" bounces={false}>{children}</ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  </Modal>;
}

export function GroupMemberOption({ name, appearance, checked, disabled, onPress }: {
  name: string; appearance?: Appearance; checked: boolean; disabled?: boolean; onPress(): void;
}) {
  const c = useUiColors();
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={name} accessibilityState={{ checked, disabled }}
    disabled={disabled} onPress={onPress} style={[s.row, { borderColor: c.border, opacity: disabled ? 0.55 : 1 }]}>
    <ProfileAvatar ball={appearance?.profileBall ?? null} size={32} />
    <View style={s.grow}><DecoratedName name={name} appearance={appearance} /></View>
    <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={23} color={checked ? c.action : c.muted} />
  </Pressable>;
}

export const groupFormStyles = StyleSheet.create({
  multiline: { minHeight: 100, paddingTop: 12, textAlignVertical: 'top' },
  subtitle: { fontSize: 15, fontWeight: '700', lineHeight: 22 },
  count: { fontVariant: ['tabular-nums'] },
});
const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  title: { flex: 1, minWidth: 0, fontSize: 20, lineHeight: 28, fontWeight: '800' },
  action: { minHeight: 48, paddingHorizontal: 8, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  actionLabel: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  floating: { position: 'absolute', right: 20, bottom: 24, maxWidth: '85%', minHeight: 56, paddingHorizontal: 20, borderRadius: 16, elevation: 3 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  formHeader: { minHeight: 52, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 4 },
  formBody: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 12 },
  footer: { paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  scrim: { flex: 1, backgroundColor: 'rgba(8,12,28,.55)', justifyContent: 'flex-end' },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '90%', alignSelf: 'center', borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  sheetHeader: { paddingLeft: 20, paddingRight: 10, paddingTop: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 16, gap: 10 },
});
