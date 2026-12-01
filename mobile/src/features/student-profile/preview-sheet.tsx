import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Copy, IconButton, Surface, useUiColors } from '../../components/ui';
import type { ServerShopItem } from '../student-features/api';
import { ProfileCardHeader } from './appearance';
import { previewAppearance } from './catalog';
import type { Appearance } from './catalog';
import { MotionViewport, useMotionViewport } from './motion';
import { StressPreview } from '../student-mood/stress-preview';

export function CosmeticPreview({ item, name, appearance, balance, busy, onClose, onAction }: {
  item: ServerShopItem | null; name: string; appearance: Appearance; balance: number; busy: boolean; onClose(): void; onAction(item: ServerShopItem): void;
}) {
  const colors = useUiColors(), viewport = useMotionViewport();
  if (!item) return null;
  const blocked = busy || item.equipped || !item.owned && (!item.isActive || balance < item.price);
  return <Modal visible animationType="slide" onRequestClose={onClose}><SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
    <MotionViewport revision={viewport.revision}>
      <View style={[styles.header, { borderColor: colors.border }]}><View style={styles.grow}><Copy variant="caption" tone="action">Free preview</Copy><Copy variant="heading">{item.name}</Copy></View><IconButton icon="close" label="Close preview" onPress={onClose} /></View>
      <ScrollView contentContainerStyle={styles.content} onScroll={viewport.onScroll} scrollEventThrottle={200}>
        <Surface>{item.kind === 'stressObject' ? <StressPreview code={item.code} /> : <ProfileCardHeader name={name} appearance={previewAppearance(appearance, item.code)} />}</Surface>
        {item.description && <Copy>{item.description}</Copy>}
        <Copy tone="muted">{item.kind === 'stressObject' ? 'Tap to try its reaction. This preview has no score, cooldown or point reward.' : 'Try the animation and your name together. Reduced motion uses a still design.'}</Copy>
        <Copy variant="caption" tone="muted">Previewing never spends points, buys an item or changes your equipped look.</Copy>
      </ScrollView>
      <View style={[styles.footer, { borderColor: colors.border, backgroundColor: colors.surface }]}><Copy variant="label">{item.equipped ? 'Equipped' : item.owned ? 'Owned permanently' : `${item.price.toLocaleString()} points`}</Copy>
        {!item.owned && balance < item.price && <Copy variant="caption" tone="muted">Not enough points yet. You can still preview everything.</Copy>}
        <Button label={item.equipped ? 'Equipped' : item.owned ? 'Equip item' : 'Buy item'} disabled={blocked} busy={busy} onPress={() => onAction(item)} />
      </View>
    </MotionViewport>
  </SafeAreaView></Modal>;
}
const styles = StyleSheet.create({ fill: { flex: 1 }, grow: { flex: 1, minWidth: 0, gap: 4 }, header: { flexDirection: 'row', alignItems: 'center', padding: 20, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth }, content: { padding: 20, gap: 20, flexGrow: 1, width: '100%', maxWidth: 720, alignSelf: 'center' }, footer: { padding: 20, gap: 10, borderTopWidth: StyleSheet.hairlineWidth } });
