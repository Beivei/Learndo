import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState } from 'react';
import { findNodeHandle, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Copy, useUiColors } from '../../components/ui';
import type { ShopWorkspace } from '../student-features/api';
import { DecoratedName, ProfileAvatar, ProfileBanner } from './appearance';
import type { Appearance } from './catalog';
import { cosmetic } from './catalog';
import type { Slot } from './edit-state';
import { ownedChoices } from './edit-state';
import { ProfileDialog } from './v1-ui';

import { ImageChooser } from './image-picker';
import { imageSlot, type ImageCrop, type ImageSlot } from './profile-images';
export const slotLabels: Record<Slot, string> = { profileBall: 'Profile picture', banner: 'Banner', nameDesign: 'Name design', nameplate: 'Nameplate' };
const choiceName = (code: string | null) => cosmetic(code)?.name ?? 'Classic default';

export function EditPencil({ avatar, disabled, onPress }: { avatar?: boolean; disabled: boolean; onPress(handle?: number): void }) {
  const ref = useRef<View>(null);
  const c = useUiColors(), [focused, focus] = useState(false);
  const size = avatar ? 29 : 31;
  return <Pressable accessibilityRole="button" accessibilityLabel={avatar ? 'Change profile picture' : 'Change banner'}
    accessibilityState={{ disabled }} disabled={disabled} onFocus={() => focus(true)} onBlur={() => focus(false)}
    ref={ref} onPress={() => onPress(findNodeHandle(ref.current) ?? undefined)} style={[styles.target, { opacity: disabled ? 0.5 : 1 }]}>
    <View style={[styles.focusRing, { borderColor: focused ? c.action : 'transparent' }]}>
      <View style={[styles.circle, { width: size, height: size, backgroundColor: c.primary }]}>
        <Ionicons name="pencil" size={14} color={c.onPrimary} />
      </View>
    </View>
  </Pressable>;
}

function Swatch({ slot, appearance, animate, large = false }: { slot: Slot; appearance: Appearance; animate: boolean; large?: boolean }) {
  if (slot === 'profileBall') return <ProfileAvatar ball={appearance.profileBall} size={large ? 34 : 24} animate={animate} />;
  if (slot === 'banner') return <View style={{ width: large ? '100%' : 64 }}><ProfileBanner code={appearance.banner} height={large ? 38 : 30} animate={animate} /></View>;
  return <DecoratedName name="Aa" appearance={{ ...appearance, nameplate: slot === 'nameplate' ? appearance.nameplate : null,
    nameDesign: slot === 'nameDesign' ? appearance.nameDesign : null }} />;
}
export function AppearanceRow({ slot, appearance, disabled, open }: { slot: Slot; appearance: Appearance; disabled: boolean; open(handle?: number): void }) {
  const ref = useRef<View>(null);
  const c = useUiColors(), label = slotLabels[slot], value = choiceName(appearance[slot]);
  return <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + value} disabled={disabled}
    accessibilityState={{ disabled }} ref={ref} onPress={() => open(findNodeHandle(ref.current) ?? undefined)} style={[styles.row, { borderColor: c.border }]}>
    <View style={styles.grow}><Copy variant="label">{label}</Copy><Copy variant="caption" tone="muted">{value}</Copy></View>
    {(slot === 'profileBall' || slot === 'banner') && <Swatch slot={slot} appearance={appearance} animate={false} />}
    <Ionicons name="chevron-forward" size={17} color={c.muted} />
  </Pressable>;
}
export function AppearanceSheet({ slot, shop, appearance, choose, close, goShop, crops, selectedImage, useImage }: {
  crops?: Partial<Record<ImageSlot, ImageCrop>>; selectedImage?: boolean; useImage?(slot: ImageSlot, crop?: ImageCrop): void;
  slot: Slot; shop: ShopWorkspace; appearance: Appearance; choose(code: string | null): void; close(): void; goShop(): void;
}) {
  const c = useUiColors(), { width, fontScale } = useWindowDimensions();
  const [photoTab, setPhotoTab] = useState(!!selectedImage);
  const options = [null, ...ownedChoices(shop, slot).map(i => i.code)];
  const columns = Math.max(1, Math.min(3, Math.floor((width - 52) / (94 * fontScale))));
  return <ProfileDialog title={slotLabels[slot]} close={close} footer={<Button label="Done" onPress={close} />}>
    {imageSlot(slot) && shop.images && <View style={styles.grid}>
      <Button label={slot === 'banner' ? 'Uploaded banner' : 'Uploaded photo'} variant={photoTab ? 'primary' : 'secondary'} onPress={() => setPhotoTab(true)} />
      <Button label={slot === 'banner' ? 'Cosmetic banner' : 'Profile Ball'} variant={!photoTab ? 'primary' : 'secondary'} onPress={() => setPhotoTab(false)} />
    </View>}
    {imageSlot(slot) && !shop.images && <Copy tone="muted">Uploads require the updated LearnDO server.</Copy>}
    {photoTab && imageSlot(slot) && shop.images ? <ImageChooser slot={slot} saved={shop.images[slot]} staged={crops?.[slot]}
      active={!!selectedImage} select={crop => useImage?.(slot, crop)} /> : <>
    {slot === 'banner' && <ProfileBanner code={appearance.banner} height={78} />}
    <View accessibilityRole="radiogroup" accessibilityLabel={slotLabels[slot]} style={styles.grid}>
      {options.map(code => {
        const selected = !selectedImage && appearance[slot] === code;
        const name = choiceName(code);
        return <Pressable key={code ?? 'classic'} accessibilityRole="radio" accessibilityLabel={name}
          accessibilityState={{ checked: selected }} onPress={() => choose(code)}
          style={[styles.choice, { width: columns === 3 ? '31%' : columns === 2 ? '48%' : '100%',
            borderColor: selected ? c.primary : c.border, backgroundColor: selected ? c.subtle : c.surface }]}>
          <Swatch slot={slot} appearance={{ ...appearance, [slot]: code }} animate large />
          <Copy variant="caption" style={{ textAlign: 'center' }}>{name}</Copy>
          {selected && <View style={styles.check}><Ionicons name="checkmark" size={14} color={c.action} /></View>}
        </Pressable>;
      })}
    </View>
    {options.length === 1 && <Copy tone="muted">Classic default is your only owned choice here.</Copy>}
    </>}
    <Copy variant="caption" tone="muted">Changes apply when you tap Save.</Copy>
    <Button label="Get more in Shop" variant="quiet" onPress={goShop} />
  </ProfileDialog>;
}
const styles = StyleSheet.create({
  target: { position: 'absolute', right: 0, bottom: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  focusRing: { borderRadius: 25, borderWidth: 2, padding: 1 },
  circle: { borderRadius: 22, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  row: { minHeight: 56, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  grow: { flex: 1, minWidth: 0 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderRadius: 14, padding: 8, gap: 4, minHeight: 80 },
  check: { position: 'absolute', top: 4, right: 4 },
});

