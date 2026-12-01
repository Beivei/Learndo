import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Modal, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Button, Copy, IconButton, StatePanel, useUiColors } from '../../components/ui';
import { DecoratedName, ProfileAvatar, ProfileBanner } from './appearance';
import type { ProfileWorkspace } from './api';
import { BadgeArtwork, BadgeCollection, BadgeDetails, BadgeGrid } from './v1-badges';
import type { BadgeFilter, ProfileOperation } from './v1-operations';
import { InlineProfileLink, ProfileDialog, ProfileHeader } from './v1-ui';

type Overlay = { kind: 'badge'; id: number } | { kind: 'info' } | { kind: 'restore' } | { kind: 'confirm'; day: string };
import { UploadedPicture } from './image-picker';
export type ProfileMessage = { kind: 'success' | 'error' | 'info'; text: string; badgeId?: number };

const restoreDate = (day: string) => new Intl.DateTimeFormat(undefined, {
  timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric',
}).format(new Date(day + 'T12:00:00Z'));

type Props = {
  data: ProfileWorkspace | null; loading: boolean; checking: boolean; busy: boolean; disabled: boolean;
  pending: Readonly<ProfileOperation> | null; unconfirmed: boolean; error: string | null; message: ProfileMessage | null;
  refresh(): void; checkStatus(): void; submit(operation: ProfileOperation): void; back(): void; settings(): void; customize(): void;
};

export function ProfileV1View(p: Props) {
  const colors = useUiColors(), [collection, setCollection] = useState(false), [overlay, setOverlay] = useState<Overlay | null>(null);
  const [filter, setFilter] = useState<BadgeFilter>('all'), [category, setCategory] = useState('all');
  const opener = useRef<number | null>(null);
  const { data } = p;
  useEffect(() => {
    if (overlay || !opener.current) return;
    const target = opener.current;
    opener.current = null;
    const timer = setTimeout(() => AccessibilityInfo.setAccessibilityFocus(target), 100);
    return () => clearTimeout(timer);
  }, [overlay]);
  const close = () => setOverlay(null);
  const openBadge = (id: number, handle: number) => { opener.current = handle; setOverlay({ kind: 'badge', id }); };
  const selected = overlay?.kind === 'badge' ? data?.badges.find(badge => badge.id === overlay.id) : undefined;
  const status = p.unconfirmed || p.pending || p.message ? <ScrollView style={[styles.status, { backgroundColor: colors.subtle, borderColor: colors.border }]} contentContainerStyle={styles.statusContent}>
    <Copy variant="caption" accessibilityLiveRegion="polite" tone={p.message?.kind === 'error' && !p.unconfirmed ? 'error' : 'text'}>
      {p.unconfirmed ? p.message?.text ?? 'Change unconfirmed. Check Profile before taking another action.'
        : p.pending ? 'Waiting for LearnDO to confirm…' : p.message?.text}
    </Copy>
    {p.unconfirmed && <Button label="Check Profile status" variant="secondary" disabled={p.busy} busy={p.checking} onPress={p.checkStatus} />}
    {!p.unconfirmed && p.error && data && <Button label="Refresh Profile" variant="secondary" disabled={p.busy} onPress={p.refresh} />}
  </ScrollView> : null;
  const dialogs = overlay?.kind === 'info'
    ? <ProfileDialog title="How streaks work" close={close} footer={<Button label="Got it" onPress={close} />}>
      <Copy>The first completion of a private task or Class assignment, or a completed 25-minute Focus session, counts toward that local day.</Copy>
      <Copy>Days run midnight to midnight in your account’s time zone. Your longest streak stays recorded.</Copy>
      <Copy>Three free restores each calendar month, with no rollover. Each eligible missed day can be restored within 48 hours after it ends. Restores add no points.</Copy>
    </ProfileDialog>
    : overlay?.kind === 'restore' && data
      ? <RestoreOptions streak={data.streak} disabled={p.disabled || p.busy}
        choose={day => setOverlay({ kind: 'confirm', day })} close={close} />
      : overlay?.kind === 'confirm' && data
        ? <RestoreConfirmation streak={data.streak} day={overlay.day} disabled={p.disabled || p.busy}
          cancel={() => setOverlay({ kind: 'restore' })}
          confirm={() => { p.submit({ kind: 'restore', date: overlay.day }); close(); }} />
        : selected ? <BadgeDetails badge={selected} disabled={p.disabled || p.busy}
          pending={p.pending?.kind !== 'restore' && p.pending?.id === selected.id}
          notice={p.unconfirmed ? 'Change unconfirmed. Close to check Profile status.' : p.message?.badgeId === selected.id ? p.message.text : undefined}
          onAction={p.submit} onClose={close} /> : null;
  return <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.fill, { backgroundColor: colors.background }]}>
    <StatusBar style={colors.dark ? 'light' : 'dark'} />
    <ProfileHeader title="Profile" back={p.back} settings={p.settings} />
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={p.checking} onRefresh={p.refresh} tintColor={colors.action} colors={[colors.action]} />}>
      {data ? <ProfileOverview data={data} customize={p.customize} showCollection={() => { setFilter('all'); setCategory('all'); setCollection(true); }}
        onBadge={openBadge} showInfo={() => setOverlay({ kind: 'info' })} showRestore={() => setOverlay({ kind: 'restore' })} />
        : <StatePanel loading={p.loading || p.checking} title={p.error ? "Profile couldn't load" : 'Loading your Profile'}
          message={p.error ?? 'Getting your saved progress…'} action={p.error && !p.unconfirmed ? 'Retry' : undefined} onAction={p.refresh} />}
    </ScrollView>
    {!collection && <>{status}{dialogs}</>}
    {collection && data && <Modal visible animationType="none" onRequestClose={() => { setCollection(false); close(); }}>
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.fill, { backgroundColor: colors.background }]} accessibilityViewIsModal>
        <ProfileHeader title="Badge Collection" back={() => { setCollection(false); close(); }} />
        <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
          <BadgeCollection badges={data.badges} filter={filter} category={category} setFilter={setFilter} setCategory={setCategory} onSelect={openBadge} />
        </ScrollView>
        {status}{dialogs}
      </SafeAreaView>
    </Modal>}
  </SafeAreaView>;
}

export function RestoreOptions({ streak, disabled, choose, close }: {
  streak: ProfileWorkspace['streak']; disabled: boolean; choose(day: string): void; close(): void;
}) {
  const colors = useUiColors(), days = streak.restoresRemaining > 0 ? streak.restorableDates : [];
  return <ProfileDialog title="Restore streak" close={close} footer={<Button label="Close" variant="secondary" onPress={close} />}>
    <Copy tone="muted">{streak.restoresRemaining} of 3 restores left this month. Restoring adds no points.</Copy>
    {!streak.restoresRemaining && <Copy variant="label">No restores remaining this month.</Copy>}
    {streak.restoresRemaining > 0 && !days.length && <Copy variant="label">No eligible dates right now. Only missed days within the 48-hour window appear here.</Copy>}
    {days.map(day => <View key={day} style={[styles.restoreRow, { borderColor: colors.border }]}>
      <Copy variant="label">{restoreDate(day)}</Copy>
      <Copy variant="caption" tone="muted">Eligible within 48 hours after the day ends</Copy>
      <Button label="Restore" accessibilityLabel={'Restore ' + restoreDate(day)} variant="secondary"
        style={styles.left} disabled={disabled} onPress={() => choose(day)} />
    </View>)}
  </ProfileDialog>;
}

export function RestoreConfirmation({ streak, day, disabled, cancel, confirm }: {
  streak: ProfileWorkspace['streak']; day: string; disabled: boolean; cancel(): void; confirm(): void;
}) {
  return <ProfileDialog title={'Restore ' + restoreDate(day) + '?'} centered close={cancel}
    footer={<>
      <Button label="Cancel" variant="secondary" onPress={cancel} />
      <Button label={'Restore ' + restoreDate(day)} disabled={disabled || !streak.restoresRemaining || !streak.restorableDates.includes(day)}
        onPress={confirm} />
    </>}>
    <Copy tone="muted">This uses one of your {streak.restoresRemaining} remaining restores. Your streak changes after LearnDO confirms the restore.</Copy>
  </ProfileDialog>;
}

export function ProfileOverview({ data, customize, showCollection, onBadge, showInfo, showRestore }: {
  data: ProfileWorkspace; customize(): void; showCollection(): void; onBadge(id: number, handle: number): void;
  showInfo(): void; showRestore(): void;
}) {
  const colors = useUiColors(), { width, fontScale } = useWindowDimensions();
  const earned = data.badges.filter(badge => badge.claimed);
  const equipped = data.badges.find(badge => badge.equipped);
  const days = data.streak.restoresRemaining > 0 ? data.streak.restorableDates.length : 0;
  const stats = [
    { title: 'Current streak', value: String(data.streak.current) },
    { title: 'Longest streak', value: String(data.streak.longest) },
    { title: 'Restores left', value: String(data.streak.restoresRemaining) },
  ];
  return <>
    {data.images?.banner?.active ? <UploadedPicture banner png={data.images.banner.png} height={112} /> : <ProfileBanner code={data.appearance.banner} height={112} />}
    <View style={styles.avatarRow}>
      <View style={styles.avatar}>{/* Keep the real equipped Profile Ball and its native artwork. */}
        <View style={[styles.avatarRing, { borderColor: colors.background, backgroundColor: colors.subtle }]} />
        {data.images?.profileBall?.active ? <UploadedPicture banner={false} png={data.images.profileBall.png} height={72} /> : <ProfileAvatar ball={data.appearance.profileBall} size={72} />}
      </View>
      <Button label="Customize your look" variant="secondary" style={styles.customize} onPress={customize} />
    </View>
    <View style={styles.name}><DecoratedName name={data.name} appearance={data.appearance} large /></View>
    {equipped && <View style={styles.equipped}>
      <BadgeArtwork badge={equipped} width={34} />
      <View style={styles.grow}>
        <Copy variant="label" style={styles.sectionTitle}>{equipped.name}</Copy>
        <Copy variant="caption" tone="muted">Equipped badge</Copy>
      </View>
    </View>}
    <View style={[styles.section, { borderColor: colors.border }]}>
      <View style={styles.sectionHead}>
        <Copy accessibilityRole="header" variant="heading" style={styles.sectionTitle}>Your streak</Copy>
        <IconButton icon="information-circle-outline" label="How streaks work" onPress={showInfo} />
      </View>
      <View style={styles.stats}>
        {stats.map(({ title, value }, index) => <View key={title} style={[styles.stat, width / fontScale < 225 && styles.wideStat]}>
          <Copy variant="title" tone={index === 0 ? 'action' : 'text'} style={styles.statValue}>
            {value}{index === 2 && <Copy variant="caption" tone="muted">/3</Copy>}
          </Copy>
          <Copy variant="caption" tone="muted">{title}</Copy>
        </View>)}
      </View>
      <Button label={'Restore streak' + (days ? ' · ' + days + ' missed ' + (days === 1 ? 'day' : 'days') : '')}
        variant="secondary" style={styles.restoreButton} onPress={showRestore} />
    </View>
    <View style={[styles.section, { borderColor: colors.border }]}>
      <View style={styles.sectionHead}>
        <Copy accessibilityRole="header" variant="heading" style={styles.sectionTitle}>Earned badges <Copy variant="caption" tone="muted">{earned.length}</Copy></Copy>
        <InlineProfileLink label="View all" arrow onPress={showCollection} />
      </View>
      <BadgeGrid badges={earned} onSelect={onBadge} />
    </View>
  </>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  content: { paddingHorizontal: 14, paddingBottom: 18, width: '100%', maxWidth: 680, alignSelf: 'center' },
  avatarRow: { marginTop: -40, minHeight: 80, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 },
  avatar: { width: 92, height: 82, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  avatarRing: { position: 'absolute', width: 82, height: 82, borderRadius: 41, borderWidth: 4 },
  customize: { flexShrink: 1, maxWidth: '70%', minHeight: 48, borderRadius: 11, paddingHorizontal: 9, paddingVertical: 7 },
  name: { marginTop: 4, marginLeft: -10 },
  equipped: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 1, marginBottom: 14 },
  section: { borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: 13 },
  sectionHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, columnGap: 4 },
  sectionTitle: { fontWeight: '800', flexShrink: 1 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flex: 1, minWidth: 66, alignItems: 'flex-start' },
  wideStat: { flexBasis: '46%' },
  statValue: { fontSize: 30, fontWeight: '800' },
  restoreButton: { marginTop: 10 },
  status: { borderTopWidth: StyleSheet.hairlineWidth, flexGrow: 0, maxHeight: '40%' },
  statusContent: { paddingHorizontal: 14, paddingVertical: 7, gap: 5 },
  restoreRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 7, gap: 3 },
  left: { alignSelf: 'flex-start' },
});

