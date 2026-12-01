import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Copy, IconButton, useUiColors } from '../../components/ui';
import type { ProfileWorkspace } from './api';
import { DecoratedName, ProfileAvatar, ProfileBanner } from './appearance';
import { AppearanceRow, AppearanceSheet, EditPencil } from './edit-appearance';
import { UploadedPicture } from './image-picker';
import { uploaded, type ImageSlot } from './profile-images';
import { effective } from './edit-state';
import type { EditSession, Slot } from './edit-state';
import { BadgeArtwork } from './v1-badges';
import { ProfileDialog } from './v1-ui';
import { MotionViewport, useMotionViewport } from './motion';

type Props = {
  profile: ProfileWorkspace; editor: EditSession; allowed(): boolean;
  api: Parameters<EditSession['save']>[0]; back(): void; shop(): void;
};
export function EditProfileScreen({ profile, editor, allowed, api, back, shop }: Props) {
  const c = useUiColors(), viewport = useMotionViewport();
  const state = useSyncExternalStore(editor.subscribe, editor.get, editor.get);
  const [sheet, open] = useState<Slot | null>(null);
  const [leaveTo, setLeaveTo] = useState<'profile' | 'shop' | null>(null);
  const opener = useRef<number | null>(null);
  useEffect(() => { void editor.read(api, allowed); }, [editor, api, allowed]);
  useEffect(() => {
    if (!sheet && !leaveTo && opener.current) {
      const handle = opener.current;
      const timer = setTimeout(() => { AccessibilityInfo.setAccessibilityFocus(handle); opener.current = null; }, 120);
      return () => clearTimeout(timer);
    }
  }, [sheet, leaveTo]);
  const dirty = Object.keys(state.draft).length > 0;
  const locked = state.busy || !!state.pending || !allowed();
  const disabled = locked || !state.shop || state.needsRead;
  const appearance = { ...(state.shop?.appearance ?? profile.appearance), ...state.draft };
  for (const slot of ['profileBall', 'banner'] as const) {
    if (appearance[slot]?.startsWith('upload:')) appearance[slot] = state.shop?.appearance[slot] ?? null;
  }
  function visibleImage(slot: ImageSlot) {
    if (!state.shop) return profile.images?.[slot]?.active ? profile.images[slot]?.png : undefined;
    const code = state.draft[slot] === undefined ? effective(state.shop, slot) : state.draft[slot];
    const crop = state.crops[slot];
    if (crop && code === uploaded(crop.digest)) return crop.png;
    const saved = state.shop.images?.[slot];
    return saved && code === uploaded(saved.digest) ? saved.png : undefined;
  }
  const picture = visibleImage('profileBall'), banner = visibleImage('banner');
  const badge = profile.badges.find(b => b.equipped);
  function finish(destination: 'profile' | 'shop') {
    if (editor.get().busy || editor.get().pending) return;
    editor.discard();
    if (destination === 'shop') shop(); else back();
  }
  function leave(destination: 'profile' | 'shop') {
    if (locked) return;
    open(null);
    if (dirty) setLeaveTo(destination); else finish(destination);
  }
  function picker(slot: Slot, handle?: number) {
    if (disabled) return;
    opener.current = handle ?? null;
    open(slot);
  }
  return <Modal visible animationType="none" onRequestClose={() => {
    if (leaveTo) setLeaveTo(null); else if (sheet) open(null); else leave('profile');
  }}>
    <SafeAreaView style={[styles.fill, { backgroundColor: c.background }]} accessibilityViewIsModal>
      <View style={styles.header}>
        <View style={styles.left}><IconButton label="Close edit profile" icon="close" disabled={locked} onPress={() => leave('profile')} /></View>
        <Copy accessibilityRole="header" variant="heading" style={styles.title}>Edit profile</Copy>
        <View style={styles.right}><Button label="Save" variant={dirty ? 'primary' : 'quiet'} disabled={!dirty || disabled}
          onPress={() => void editor.save(api, allowed)} /></View>
      </View>
      <MotionViewport revision={viewport.revision}>
        <ScrollView style={styles.fill} contentContainerStyle={styles.page} onScroll={viewport.onScroll} scrollEventThrottle={120}>
          <View>{banner ? <UploadedPicture banner png={banner} height={112} /> : <ProfileBanner code={appearance.banner} height={112} animate={!sheet && !leaveTo} />}
            <EditPencil disabled={disabled} onPress={handle => picker('banner', handle)} /></View>
          <View style={styles.avatarArea}>
            <View style={[styles.avatar, { backgroundColor: c.background, borderColor: c.background }]}>
              {picture ? <UploadedPicture banner={false} png={picture} height={72} /> : <ProfileAvatar ball={appearance.profileBall} size={72} animate={!sheet && !leaveTo} />}
            </View>
            <EditPencil avatar disabled={disabled} onPress={handle => picker('profileBall', handle)} />
          </View>
          <DecoratedName name={profile.name} appearance={appearance} large />
          {badge && <View style={styles.badge}><BadgeArtwork badge={badge} width={34} /><View style={styles.grow}>
            <Copy variant="label">{badge.name}</Copy><Copy variant="caption" tone="muted">Equipped badge · change it in Badge Collection</Copy>
          </View></View>}
          <View style={[styles.section, { borderColor: c.border }]}>
            <Copy accessibilityRole="header" variant="heading" style={styles.sectionTitle}>Personal information</Copy>
            <Copy variant="label">Display name</Copy>
            <View style={[styles.field, { backgroundColor: c.surface, borderColor: c.border }]}><Copy>{profile.name}</Copy></View>
            <Copy variant="caption" tone="muted">Shown to group members. Display name editing is unavailable.</Copy>
            <Copy variant="label">Bio</Copy><Copy variant="caption" tone="muted">Bios aren’t supported on student profiles yet.</Copy>
          </View>
          <View style={[styles.section, { borderTopWidth: 0 }]}>
            <Copy accessibilityRole="header" variant="heading" style={styles.sectionTitle}>Appearance</Copy>
            <Copy variant="caption" tone="muted">Choose from your owned name designs and nameplates.</Copy>
            {(['nameDesign', 'nameplate'] as const).map(slot => <AppearanceRow key={slot} slot={slot} appearance={appearance} disabled={disabled}
              open={handle => picker(slot, handle)} />)}
          </View>
        </ScrollView>
      </MotionViewport>
      {(state.message || state.needsRead || state.busy) && <ScrollView style={styles.status} contentContainerStyle={styles.statusContent}>
        <Copy accessibilityLiveRegion="polite" variant="caption">{state.message || (state.busy ? 'Loading appearance…' : 'Check your connection to load appearance.')}</Copy>
        {state.needsRead && !state.busy && <Button label={state.pending ? 'Check status (read-only)' : 'Refresh appearance'}
          variant="quiet" disabled={!allowed()} onPress={() => void editor.read(api, allowed)} />}
      </ScrollView>}
      {sheet && state.shop && <AppearanceSheet slot={sheet} shop={state.shop} appearance={appearance}
        crops={state.crops} selectedImage={sheet === 'banner' ? !!banner : sheet === 'profileBall' && !!picture}
        useImage={(slot, crop) => { if (!disabled) editor.selectImage(slot, crop); }} choose={code => { if (!disabled) editor.select(sheet, code); }} close={() => open(null)} goShop={() => leave('shop')} />}
      {leaveTo && <ProfileDialog centered title="Discard changes?" close={() => setLeaveTo(null)} footer={<>
        <Button label="Keep editing" onPress={() => setLeaveTo(null)} />
        <Button label="Discard changes" variant="secondary" style={{ borderColor: c.error }} onPress={() => finish(leaveTo)} />
      </>}><Copy tone="muted">Your unsaved appearance choices will be discarded.</Copy></ProfileDialog>}
    </SafeAreaView>
  </Modal>;
}
const styles = StyleSheet.create({
  fill: { flex: 1 }, header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 },
  title: { flex: 1, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  page: { paddingHorizontal: 14, paddingBottom: 28, maxWidth: 680, alignSelf: 'center', width: '100%' },
  left: { flex: 1, alignItems: 'flex-start' }, right: { flex: 1, alignItems: 'flex-end' },
  avatarArea: { width: 90, height: 90, marginTop: -40, marginLeft: 10 },
  avatar: { width: 80, height: 80, borderWidth: 4, borderRadius: 40, justifyContent: 'center', alignItems: 'center' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 2, marginTop: 3 },
  grow: { flex: 1, minWidth: 0 }, section: { marginHorizontal: 2, marginTop: 14, paddingTop: 12, gap: 6, borderTopWidth: StyleSheet.hairlineWidth },
  sectionTitle: { fontSize: 18, lineHeight: 25 }, field: { minHeight: 48, justifyContent: 'center', padding: 12, borderRadius: 12, borderWidth: 1 },
  status: { flexGrow: 0, maxHeight: '24%' }, statusContent: { paddingHorizontal: 16, paddingVertical: 6 },
});

