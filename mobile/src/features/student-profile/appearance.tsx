import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Copy, useUiColors } from '../../components/ui';
import { defaultAppearance, displayNameStyle } from './catalog';
import type { Appearance } from './catalog';
import { useSceneMotion } from './motion';

const stars = [[8, 19], [20, 64], [31, 29], [44, 78], [57, 13], [69, 51], [82, 25], [93, 72]] as const;
const fill = { position: 'absolute' as const, top: 0, right: 0, bottom: 0, left: 0 };
const pct = (n: number): `${number}%` => `${n}%`;
export function ProfileBanner({ code, animate = true, compact = false, height }: { code: string | null; animate?: boolean; compact?: boolean; height?: number }) {
  const colors = useUiColors(), ref = useRef<View>(null), motion = useSceneMotion(ref, animate && code !== null, 12000);
  const night = code === 'banner_night_sky', cozy = code === 'banner_floating_clouds', pixel = code === 'banner_pixel_garden';
  const bannerHeight = height ?? (compact ? 86 : 132);
  return <View ref={ref} onLayout={motion.onLayout} accessible accessibilityLabel={night ? 'Night Sky animated banner' : cozy ? 'Floating Clouds animated banner' : pixel ? 'Pixel Garden animated banner' : 'Classic LearnDO banner'}
    style={[styles.banner, { height: bannerHeight, backgroundColor: night ? '#19172F' : cozy ? '#DBEEF0' : pixel ? '#202644' : colors.subtle }]}>
    {night && <><View style={[styles.skyGlow, { backgroundColor: '#39305D' }]} /><View style={styles.moon}><View style={styles.moonMask} /></View>
      <Animated.View style={[fill, { transform: [{ translateX: motion.value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-5, 5, -5] }) }] }]}>
        {stars.map(([x, y], i) => <View key={i} style={[styles.star, { left: pct(x), top: pct(y), width: i % 3 === 0 ? 4 : 2, height: i % 3 === 0 ? 4 : 2 }]} />)}
      </Animated.View></>}
    {cozy && <><View style={[styles.skyGlow, { backgroundColor: '#E8D8EA' }]} /><View style={styles.sun} />
      <Animated.View style={[styles.cloud, { left: '10%', top: '32%', transform: [{ translateX: motion.value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-12, 14, -12] }) }] }]}><View style={styles.cloudPuff} /><View style={[styles.cloudPuff, { left: 25, width: 45, height: 40, top: -19 }]} /></Animated.View>
      <Animated.View style={[styles.cloud, { right: '8%', top: '64%', opacity: 0.8, transform: [{ translateX: motion.value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [14, -12, 14] }) }, { scale: 0.8 }] }]}><View style={styles.cloudPuff} /></Animated.View></>}
    {pixel && <><View style={styles.pixelMoon} />{[10, 24, 39, 55, 73, 90].map((x, i) => <View key={x} style={[styles.pixelStar, { left: pct(x), top: i % 2 ? 22 : 44 }]} />)}
      <View style={styles.pixelGround} /><Animated.View style={[styles.garden, { transform: [{ translateX: motion.value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-2, 2, -2] }) }] }]}>{[12, 31, 56, 79, 94].map((x, i) => <View key={x} style={[styles.flower, { left: pct(x), height: i % 2 ? 29 : 39 }]}><View style={[styles.pixelPetal, { backgroundColor: i % 2 ? '#F0B5D0' : '#FFE3A3' }]} /><View style={styles.leaf} /></View>)}</Animated.View></>}
    {!code && <><View style={[styles.defaultDisc, { backgroundColor: colors.primary, opacity: 0.07 }]} /><View style={[styles.defaultDisc, { right: -35, top: -65, width: 200, height: 200, backgroundColor: colors.primary, opacity: 0.06 }]} /></>}
  </View>;
}
export function ProfileAvatar({ ball, size = 52, animate = true }: { ball: string | null; size?: number; animate?: boolean }) {
  const colors = useUiColors(), ref = useRef<View>(null), motion = useSceneMotion(ref, animate && ball !== null, ball === 'ball_pixel_pulse' ? 4000 : 10000);
  const outer = size + 20;
  return <View ref={ref} onLayout={motion.onLayout} style={{ width: outer, height: outer, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel={ball ? `${ball === 'ball_lunar_orbit' ? 'Lunar Orbit' : ball === 'ball_bubble_halo' ? 'Bubble Halo' : 'Pixel Pulse'} around profile icon` : 'Profile icon'}>
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.subtle }}><Ionicons name="person" size={size * 0.58} color={colors.action} /></View>
    {ball === 'ball_lunar_orbit' && <Animated.View style={[styles.orbit, { borderColor: '#9183C4', transform: [{ rotate: motion.value.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}><View style={styles.lunarDot} /><View style={styles.orbitStar} /></Animated.View>}
    {ball === 'ball_bubble_halo' && <Animated.View style={[fill, { transform: [{ translateY: motion.value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -4, 0] }) }] }]}>{[[4, 13, '#D5A9C7'], [outer - 16, 5, '#86BEAD'], [outer - 10, outer - 22, '#C5B6E6'], [1, outer - 20, '#86BEAD']].map(([x, y, color], i) => <View key={i} style={[styles.bubble, { left: Number(x), top: Number(y), borderColor: String(color), backgroundColor: colors.surface }]} />)}</Animated.View>}
    {ball === 'ball_pixel_pulse' && <Animated.View style={[fill, { opacity: motion.value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.65, 1, 0.65] }) }]}>{[[2, 8], [outer - 10, 8], [2, outer - 16], [outer - 10, outer - 16]].map(([x, y], i) => <View key={i} style={[styles.pixelLight, { left: x, top: y, backgroundColor: i % 2 ? '#D68DB8' : '#58A588' }]} />)}</Animated.View>}
  </View>;
}
export function DecoratedName({ name, appearance = defaultAppearance, large = false, centered = false }: { name: string; appearance?: Appearance; large?: boolean; centered?: boolean }) {
  const colors = useUiColors(), plate = appearance.nameplate, ink = displayNameStyle(appearance.nameDesign, plate, colors.dark);
  const bg = plate === 'nameplate_crescent' ? '#211B45' : plate === 'nameplate_notebook' ? '#FFF1DA' : plate === 'nameplate_arcade' ? '#1A2548' : 'transparent';
  return <View style={[styles.nameplate, centered && styles.centeredPlate, { backgroundColor: bg, borderRadius: plate === 'nameplate_arcade' ? 3 : 10, borderWidth: plate === 'nameplate_arcade' ? 2 : 0, borderColor: '#719A8E' }]}>
    {plate && <Ionicons name={plate === 'nameplate_crescent' ? 'moon' : plate === 'nameplate_notebook' ? 'bookmark' : 'game-controller'} size={16} color={ink.color} />}
    <Text accessibilityLabel={name} style={[styles.name, ink, centered && styles.centeredName, { fontSize: large ? 22 : 16, lineHeight: large ? 30 : 24 }]}>{name}</Text>
  </View>;
}
export function MemberIdentity({ name, role, appearance = defaultAppearance, compact = false, animate = true }: { name: string; role?: string; appearance?: Appearance; compact?: boolean; animate?: boolean }) {
  return <View style={styles.identity}><ProfileAvatar ball={appearance.profileBall} size={compact ? 40 : 52} animate={animate} /><View style={styles.identityText}>
    <DecoratedName name={name} appearance={appearance} />{role && <Copy variant="caption" tone="muted">{role}</Copy>}
  </View></View>;
}
export function ProfileCardHeader({ name, role, appearance = defaultAppearance, animate = true }: { name: string; role?: string; appearance?: Appearance; animate?: boolean }) {
  return <View style={styles.profileCard}><ProfileBanner code={appearance.banner} animate={animate} /><View style={styles.cardIdentity}><ProfileAvatar ball={appearance.profileBall} size={66} animate={animate} /><View style={styles.identityText}><DecoratedName name={name} appearance={appearance} large />{role && <Copy tone="muted">{role}</Copy>}</View></View></View>;
}
const styles = StyleSheet.create({
  centeredPlate: { alignSelf: 'center' }, centeredName: { textAlign: 'center' },
  banner: { width: '100%', borderRadius: 14, overflow: 'hidden' }, skyGlow: { position: 'absolute', bottom: -70, left: -40, right: -40, height: 140, borderRadius: 200, opacity: 0.7 },
  moon: { position: 'absolute', width: 38, height: 38, right: '17%', top: 23, borderRadius: 30, backgroundColor: '#F3E5B9', overflow: 'hidden' }, moonMask: { width: 37, height: 37, borderRadius: 30, backgroundColor: '#19172F', marginLeft: 12, marginTop: -7 },
  star: { position: 'absolute', backgroundColor: '#EFE6D5', borderRadius: 2 }, sun: { position: 'absolute', width: 38, height: 38, borderRadius: 25, backgroundColor: '#FFE5B4', right: '21%', top: 18 },
  cloud: { position: 'absolute', width: 92, height: 24, backgroundColor: '#FFFAF4', borderRadius: 24 }, cloudPuff: { position: 'absolute', left: 10, top: -14, width: 34, height: 31, borderRadius: 24, backgroundColor: '#FFFAF4' },
  pixelMoon: { position: 'absolute', right: '15%', top: 22, width: 23, height: 23, backgroundColor: '#FFE3A3' }, pixelStar: { width: 3, height: 3, position: 'absolute', backgroundColor: '#EAD8E7' },
  pixelGround: { position: 'absolute', bottom: 0, height: 25, backgroundColor: '#345B4A', width: '100%' }, garden: { position: 'absolute', bottom: 20, width: '100%', height: 40 }, flower: { position: 'absolute', bottom: 0, width: 5, backgroundColor: '#79B17D' }, pixelPetal: { position: 'absolute', left: -6, top: -5, width: 17, height: 12 }, leaf: { position: 'absolute', left: 4, top: 18, width: 10, height: 5, backgroundColor: '#9BC49A' },
  defaultDisc: { position: 'absolute', left: -30, bottom: -90, height: 180, width: 180, borderRadius: 100 }, orbit: { ...fill, borderRadius: 100, borderWidth: 1 }, lunarDot: { position: 'absolute', width: 10, height: 10, borderRadius: 8, backgroundColor: '#E4CEA2', alignSelf: 'center', top: -4 }, orbitStar: { position: 'absolute', width: 4, height: 4, borderRadius: 2, backgroundColor: '#9F8ACB', bottom: 3, left: 9 },
  bubble: { position: 'absolute', width: 12, height: 12, borderRadius: 10, borderWidth: 2 }, pixelLight: { position: 'absolute', width: 8, height: 8 }, nameplate: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 7, maxWidth: '100%', alignSelf: 'flex-start' }, name: { flexShrink: 1 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 72 }, identityText: { flex: 1, minWidth: 0, gap: 4 }, profileCard: { gap: 8 }, cardIdentity: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
