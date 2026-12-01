import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import motionSpec from '../../../assets/stress-break-approved/stress_break_motion_final.json';
import anchors from '../../../assets/stress-break-approved/derived-anchors.json';
import { useAccessibleMotion } from './motion';
import { useUiColors } from '../../components/ui';
const A = {
  slime_body: require('../../../assets/stress-break-approved/slime_body.png'), slime_shadow: require('../../../assets/stress-break-approved/slime_shadow.png'),
  slime_face_neutral: require('../../../assets/stress-break-approved/slime_face_neutral.png'), slime_face_squish: require('../../../assets/stress-break-approved/slime_face_squish.png'),
  pancake_plate: require('../../../assets/stress-break-approved/pancake_plate.png'), pancake_layer1: require('../../../assets/stress-break-approved/pancake_layer1.png'),
  pancake_layer2: require('../../../assets/stress-break-approved/pancake_layer2.png'), pancake_layer3: require('../../../assets/stress-break-approved/pancake_layer3.png'),
  pancake_syrup: require('../../../assets/stress-break-approved/pancake_syrup.png'), pancake_butter: require('../../../assets/stress-break-approved/pancake_butter.png'),
  pancake_face_neutral: require('../../../assets/stress-break-approved/pancake_face_neutral.png'), pancake_face_squish: require('../../../assets/stress-break-approved/pancake_face_squish.png'),
} satisfies Record<string, ImageSourcePropType>;
type K = keyof typeof A;
type Group = { delay: number; kf: number[][] };
const identity = [1, 1, 0, 0, 0, 0];
export function ApprovedStressArt({ code, interactive, disabled, onTap, size = 188, enabled = true }: {
  code: 'stress_slime' | 'stress_pancake'; interactive: boolean; disabled: boolean; onTap?(): void; size?: number; enabled?: boolean;
}) {
  const motion = useAccessibleMotion(), c = useUiColors(), slime = code === 'stress_slime', spec = slime ? motionSpec.objects.slime : motionSpec.objects.pancake;
  const groups = useRef<Record<string, Animated.Value[]>>({}), face = useRef(new Animated.Value(0)).current, dip = useRef(new Animated.Value(1)).current;
  const animations = useRef<Animated.CompositeAnimation[]>([]), delays = useRef<ReturnType<typeof setTimeout>[]>([]), lastTap = useRef(-Infinity);
  const [pops, setPops] = useState<{ id: number; x: number; y: number }[]>([]), next = useRef(0), alive = useRef(true);
  const idle = useRef(new Animated.Value(0)).current;
  for (const group of Object.keys(spec.groups)) if (!groups.current[group]) groups.current[group] = identity.map(n => new Animated.Value(n));
  function stop() {
    animations.current.forEach(a => a.stop()); animations.current = []; delays.current.forEach(clearTimeout); delays.current = [];
    Object.values(groups.current).forEach(values => values.forEach((v, i) => { v.stopAnimation(); v.setValue(identity[i]!); }));
    face.stopAnimation(); face.setValue(0); dip.stopAnimation(); dip.setValue(1); setPops([]);
  }
  useEffect(() => { alive.current = true; return () => { alive.current = false; animations.current.forEach(a => a.stop()); delays.current.forEach(clearTimeout); }; }, []);
  useEffect(() => { stop(); }, [code, motion.active, motion.reduced, disabled, enabled]);
  useEffect(() => {
    idle.setValue(0); if (!slime || !motion.active || motion.reduced || !enabled || disabled) return;
    const loop = Animated.loop(Animated.sequence([Animated.timing(idle, { toValue: 1, duration: 2750, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }), Animated.timing(idle, { toValue: 0, duration: 2750, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false })]));
    loop.start(); return () => { loop.stop(); idle.stopAnimation(); idle.setValue(0); };
  }, [slime, motion.active, motion.reduced, enabled, disabled, idle]);
  function tap(x: number, y: number) {
    const now = performance.now(); if (!interactive || disabled || !enabled || !motion.active || now - lastTap.current < 140) return;
    lastTap.current = now; onTap?.();
    animations.current.forEach(a => a.stop()); animations.current = [];
    if (motion.reduced) {
      const a = Animated.sequence([Animated.timing(dip, { toValue: .8, duration: 150, useNativeDriver: true }), Animated.timing(dip, { toValue: 1, duration: 150, useNativeDriver: true })]); animations.current.push(a); a.start();
    } else {
      Object.entries(spec.groups).forEach(([name, raw]) => {
        const group = raw as Group, values = groups.current[name]!; values.forEach(v => v.stopAnimation());
        const sequence = Animated.sequence([Animated.delay(group.delay), ...group.kf.slice(1).map((frame, i) => Animated.parallel(values.map((v, n) => Animated.timing(v, {
          toValue: frame[n + 1]!, duration: Math.round((frame[0]! - group.kf[i]![0]!) * spec.dur), easing: i === 0 ? Easing.out(Easing.cubic) : Easing.inOut(Easing.cubic), useNativeDriver: true,
        }))))]); animations.current.push(sequence); sequence.start();
      });
      const a = Animated.sequence([Animated.timing(face, { toValue: 1, duration: 70, useNativeDriver: true }), Animated.delay(spec.faceHoldMs), Animated.timing(face, { toValue: 0, duration: 70, useNativeDriver: true })]); animations.current.push(a); a.start();
    }
    const id = ++next.current; setPops(p => [...p, { id, x, y: y - 14 }].slice(-3));
    delays.current.push(setTimeout(() => { if (alive.current) setPops(p => p.filter(v => v.id !== id)); }, motion.reduced ? 500 : 720));
  }
  function image(name: K) { return <Image key={name} source={A[name]} accessible={false} style={s.layer} resizeMode="contain" />; }
  function group(name: string, anchor: K, children: React.ReactNode) {
    const values = groups.current[name]!, [sx, sy, x, y, rot, skew] = values as [Animated.Value, Animated.Value, Animated.Value, Animated.Value, Animated.Value, Animated.Value], pivot = anchors[anchor].pivot;
    return <Animated.View key={name} style={[s.layer, { transformOrigin: [pivot[0]!, pivot[1]!, 0], transform: [{ translateX: x }, { translateY: y }, { rotate: rot.interpolate({ inputRange: [-180, 180], outputRange: ['-180deg', '180deg'] }) }, { skewX: skew.interpolate({ inputRange: [-90, 90], outputRange: ['-90deg', '90deg'] }) }, { scaleX: sx }, { scaleY: sy }] }]}>{children}</Animated.View>;
  }
  const faces = (prefix: 'slime' | 'pancake') => <><Animated.View style={[s.layer, { opacity: face.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>{image(`${prefix}_face_neutral`)}</Animated.View><Animated.View style={[s.layer, { opacity: face }]}>{image(`${prefix}_face_squish`)}</Animated.View></>;
  const art = <><Animated.View pointerEvents="none" style={{ width: 240, height: 240, position: 'absolute', left: (size - 240) / 2, top: (size - 240) / 2, opacity: dip, transform: [{ scale: size / 240 }] }}>
    {slime ? <>{group('sh', 'slime_shadow', image('slime_shadow'))}<Animated.View style={[s.layer, { transformOrigin: [anchors.slime_body.pivot[0]!, anchors.slime_body.pivot[1]!, 0], transform: [{ scaleX: idle.interpolate({ inputRange: [0, 1], outputRange: [1, 1.014] }) }, { scaleY: idle.interpolate({ inputRange: [0, 1], outputRange: [1, .986] }) }] }]}>{group('body', 'slime_body', <>{image('slime_body')}{faces('slime')}</>)}</Animated.View></>
      : <>{image('pancake_plate')}{group('l1', 'pancake_layer1', image('pancake_layer1'))}{group('l2', 'pancake_layer2', image('pancake_layer2'))}{group('l3', 'pancake_layer3', image('pancake_layer3'))}{group('top', 'pancake_syrup', <>{image('pancake_syrup')}{faces('pancake')}</>)}{group('bt', 'pancake_butter', image('pancake_butter'))}</>}
  </Animated.View>{pops.map(p => <DecorativePop key={p.id} x={p.x} y={p.y} reduced={motion.reduced} color={c.action} />)}</>;
  return <Pressable accessibilityRole={interactive ? 'button' : 'image'} accessibilityLabel={`${slime ? 'Slime' : 'Pancake'}${interactive ? '. Tap gently. No score or points.' : ' preview'}`} disabled={!interactive || disabled || !enabled}
    onPress={e => tap(e.nativeEvent.locationX ?? size / 2, e.nativeEvent.locationY ?? size / 2)} style={{ width: size, height: size }}>{art}</Pressable>;
}
export function DecorativePop({ x, y, reduced, color }: { x: number; y: number; reduced: boolean; color: string }) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => { const a = Animated.timing(value, { toValue: 1, duration: reduced ? 500 : 720, easing: Easing.out(Easing.cubic), useNativeDriver: true }); a.start(); return () => a.stop(); }, [value, reduced]);
  return <Animated.Text accessible={false} importantForAccessibility="no" pointerEvents="none" style={{ position: 'absolute', left: x - 12, top: y - 16, color, fontSize: 22, fontWeight: '800', opacity: value.interpolate({ inputRange: [0, reduced ? .25 : .16, .32, 1], outputRange: [0, 1, 1, 0] }), transform: reduced ? [] : [{ translateY: value.interpolate({ inputRange: [0, .32, 1], outputRange: [0, -14, -42] }) }, { scale: value.interpolate({ inputRange: [0, .16, .32, 1], outputRange: [.6, 1.18, 1, 1] }) }] }}>+1</Animated.Text>;
}
const s = StyleSheet.create({ layer: { width: 240, height: 240, position: 'absolute', left: 0, top: 0 } });
