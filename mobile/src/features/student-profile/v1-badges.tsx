import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef } from 'react';
import { findNodeHandle, Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Copy, useUiColors } from '../../components/ui';
import type { Badge } from './api';
import { profileBadgeArt } from './v1-badge-art';
import { badgeCategories, badgeState, selectBadges } from './v1-operations';
import type { BadgeFilter, ProfileOperation } from './v1-operations';
import { ProfileChip, ProfileDialog, ProfileProgress } from './v1-ui';

const filters = [{ key: 'all', label: 'All' }, { key: 'earned', label: 'Earned' }, { key: 'locked', label: 'Locked' }] as const;
const categoryName = (category: string) => badgeCategories.find(item => item.key === category)?.label ?? category;
const units: Record<string, string> = {
  Streak: 'current streak days', Task: 'private tasks', Focus: 'Focus sessions', WeeklyBonus: 'weekly bonuses', OnTimeTask: 'on-time private tasks',
};
const isLocked = (badge: Badge) => badgeState(badge) === 'Locked' || badgeState(badge) === 'Earned · Locked';

export function BadgeArtwork({ badge, width, locked = isLocked(badge) }: { badge: Badge; width: number; locked?: boolean }) {
  const art = profileBadgeArt[badge.code];
  return art ? <Image source={locked ? art.locked : art.full} resizeMode="contain" accessible={false}
    importantForAccessibility="no" style={{ width, height: width * 1.125, opacity: locked ? 0.68 : 1 }} testID={'badge-art-' + badge.code} /> : null;
}

export function BadgeGrid({ badges, onSelect }: { badges: Badge[]; onSelect(id: number, handle: number): void }) {
  const { width, fontScale } = useWindowDimensions();
  const columns = Math.max(1, Math.min(3, Math.floor((Math.min(width, 680) - 28) / (100 * fontScale))));
  return <View style={styles.grid}>
    {badges.map(badge => <BadgeTile key={badge.id} badge={badge} columns={columns} onSelect={onSelect} />)}
  </View>;
}

function BadgeTile({ badge, columns, onSelect }: { badge: Badge; columns: number; onSelect(id: number, handle: number): void }) {
  const colors = useUiColors(), tile = useRef<View>(null);
  const state = badgeState(badge), locked = isLocked(badge);
  const progress = locked ? ' · ' + Math.min(badge.progress, badge.requiredCount) + '/' + badge.requiredCount : '';
  const cellWidth = String(100 / columns) + '%';
  return <Pressable ref={tile} accessibilityRole="button"
    accessibilityLabel={badge.name + ', ' + categoryName(badge.category) + ', ' + state + progress}
    onPress={() => onSelect(badge.id, findNodeHandle(tile.current) ?? 0)}
    style={({ pressed }) => [styles.tile, { width: cellWidth as `${number}%`, opacity: pressed ? 0.7 : 1 }]}>
    <BadgeArtwork badge={badge} width={54} />
    <Copy variant="label" style={[styles.center, styles.tileName]}>{badge.name}</Copy>
    <View style={styles.tileStatus}>
      {(locked || badge.equipped) && <Ionicons accessible={false} name={locked ? 'lock-closed-outline' : 'checkmark'}
        size={13} color={colors.muted} />}
      <Copy variant="caption" tone={badge.canClaim ? 'action' : 'muted'} style={styles.center}>{state}{progress}</Copy>
    </View>
  </Pressable>;
}

export function BadgeCollection({ badges, filter, category, setFilter, setCategory, onSelect }: {
  badges: Badge[]; filter: BadgeFilter; category: string; setFilter(value: BadgeFilter): void;
  setCategory(value: string): void; onSelect(id: number, handle: number): void;
}) {
  const claimed = badges.filter(row => row.claimed).length;
  const shown = selectBadges(badges, filter, category);
  const completion = badges.length ? Math.round(claimed * 100 / badges.length) : 0;
  const title = claimed + ' of ' + badges.length + ' earned';
  return <View style={styles.collection}>
    <View style={styles.collectionCount}><Copy variant="heading" style={styles.count}>{title}</Copy><Copy variant="caption" tone="muted">{completion}%</Copy></View>
    <ProfileProgress current={claimed} total={badges.length} label={title} />
    <View style={styles.chips} accessibilityLabel="Badge status filter">
      {filters.map(item => <ProfileChip key={item.key} label={item.label} selected={item.key === filter} onPress={() => setFilter(item.key)} />)}
    </View>
    <View style={styles.chips} accessibilityLabel="Badge category filter">
      {badgeCategories.map(item => <ProfileChip key={item.key} label={item.label} selected={item.key === category} onPress={() => setCategory(item.key)} />)}
    </View>
    {shown.length ? <BadgeGrid badges={shown} onSelect={onSelect} /> : <Copy tone="muted" style={styles.empty}>No badges match these filters.</Copy>}
  </View>;
}

export function BadgeDetails({ badge, disabled, pending, notice, onAction, onClose }: {
  badge: Badge; disabled: boolean; pending: boolean; notice?: string; onAction(operation: ProfileOperation): void; onClose(): void;
}) {
  const colors = useUiColors(), art = profileBadgeArt[badge.code], state = badgeState(badge), locked = isLocked(badge);
  const tier = art?.tier;
  const eligibleAction = state === 'Ready to claim' || state === 'Earned';
  const unit = units[badge.category];
  const progressLabel = Math.min(badge.progress, badge.requiredCount) + ' / ' + badge.requiredCount + (unit ? ' ' + unit : '');
  const close = <Button label="Close" variant="secondary" onPress={onClose} />;
  return <ProfileDialog close={onClose} footer={<>
    {(eligibleAction || badge.equipped) && <Button label={pending ? 'Saving…' : badge.equipped ? 'Equipped' : badge.canClaim ? 'Claim badge' : 'Equip badge'}
      icon={badge.equipped ? 'checkmark' : undefined} busy={pending} disabled={disabled || badge.equipped}
      onPress={() => onAction({ kind: badge.canClaim ? 'claim' : 'equip', id: badge.id })} />}
    {close}
  </>}>
    {art && <View style={[styles.medalTile, { backgroundColor: colors.subtle }]}><BadgeArtwork badge={badge} width={143} /></View>}
    <Copy accessibilityRole="header" variant="heading" style={[styles.center, styles.detailName]}>{badge.name}</Copy>
    <Copy variant="caption" tone="muted" style={styles.center}>{categoryName(badge.category)}{tier ? ' · ' + tier : ''}</Copy>
    <View style={[styles.tag, { backgroundColor: colors.subtle }]}>
      {(locked || badge.equipped) && <Ionicons accessible={false} name={locked ? 'lock-closed-outline' : 'checkmark'} size={14} color={colors.action} />}
      <Copy variant="label" tone="action" style={styles.center}>{state}</Copy>
    </View>
    {badge.description && <Copy style={styles.center}>{badge.description}</Copy>}
    {!badge.isDefault && (locked ? <>
      <ProfileProgress current={badge.progress} total={badge.requiredCount} label={progressLabel} />
      <Copy variant="caption" tone="muted" style={styles.center}>{progressLabel}</Copy>
    </> : <>
      <Copy variant="label" style={styles.center}>Requirement completed</Copy>
      <Copy variant="caption" tone="muted" style={styles.center}>
        {badge.category === 'Streak' ? 'Current streak: ' + badge.progress + ' days' : 'Lifetime total: ' + badge.progress + (unit ? ' ' + unit : '')}
      </Copy>
    </>)}
    {notice && <Copy variant="caption" accessibilityLiveRegion="polite" style={styles.center}>{notice}</Copy>}
    {state === 'Ready to claim' && <Copy variant="caption" tone="muted" style={styles.center}>Claim this badge for free before equipping it.</Copy>}
    {state === 'Earned · Locked' && <Copy variant="caption" tone="muted" style={styles.center}>Your claim is saved. Reach this current streak again to equip it.</Copy>}
  </ProfileDialog>;
}

const styles = StyleSheet.create({
  collection: { gap: 8 },
  collectionCount: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  count: { fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { minHeight: 48, alignItems: 'center', justifyContent: 'flex-start', gap: 2, paddingVertical: 9, paddingHorizontal: 5 },
  tileName: { fontWeight: '700' },
  tileStatus: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 3 },
  center: { textAlign: 'center' },
  empty: { paddingVertical: 20, textAlign: 'center' },
  medalTile: { borderRadius: 14, alignItems: 'center', justifyContent: 'center', padding: 7 },
  detailName: { fontSize: 22, fontWeight: '800' },
  tag: { alignSelf: 'center', alignItems: 'center', flexDirection: 'row', gap: 5, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 14, maxWidth: '100%' },
});

