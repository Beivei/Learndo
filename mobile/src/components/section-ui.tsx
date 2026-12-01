import { useState } from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Copy, useUiColors } from './ui';

export function SectionHeading({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return <View style={styles.heading}><View style={styles.title}>
    <Copy variant="heading" accessibilityRole="header">{title}</Copy>
    {detail && <Copy tone="muted">{detail}</Copy>}
  </View>{action}</View>;
}
export function ActionRow({ children }: PropsWithChildren) {
  return <View style={styles.actions}>{children}</View>;
}
export function Details({ label, children }: PropsWithChildren<{ label: string }>) {
  const [open, setOpen] = useState(false), colors = useUiColors();
  return <View style={[styles.details, { borderColor: colors.border }]}>
    <Button label={label} icon={open ? 'chevron-up' : 'chevron-down'} variant="quiet" onPress={() => setOpen(v => !v)} />
    {open && <View style={styles.detailBody}>{children}</View>}
  </View>;
}
const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  title: { flex: 1, minWidth: 160, gap: 4 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  details: { borderTopWidth: StyleSheet.hairlineWidth }, detailBody: { gap: 8, paddingHorizontal: 8, paddingBottom: 12 },
});
