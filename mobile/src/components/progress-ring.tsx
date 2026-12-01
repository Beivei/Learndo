import type { PropsWithChildren } from 'react';
import { View } from 'react-native';
import { ringPieces } from './progress-ring-model';
import type { RingArc } from './progress-ring-model';

// Native circular borders clipped by two half planes: no tessellated rectangular dots.
// Each intersection draws an exact clockwise arc of at most 180 degrees from twelve o'clock.
export function ProgressRing({ size, stroke, arcs, track, dotted = false, round = false, children }: PropsWithChildren<{
  size: number; stroke: number; arcs: RingArc[]; track?: string; dotted?: boolean; round?: boolean;
}>) {
  const half = size / 2, circle = { width: size, height: size, borderRadius: half, borderWidth: stroke };
  return <View testID="native-progress-ring" pointerEvents="none" style={{ width: size, height: size }}>
    {track && <View testID="ring-track" style={{ ...circle, position: 'absolute', borderColor: track, borderStyle: dotted ? 'dotted' : 'solid' }} />}
    {ringPieces(arcs).map((a, i) => a.sweep === 360 ? <View key={i} testID="ring-full" style={{ ...circle, position: 'absolute', borderColor: a.color }} /> :
      <View key={i} testID="ring-arc" style={{ width: size, height: size, position: 'absolute', transform: [{ rotate: `${a.start}deg` }] }}>
        <View style={{ left: half, width: half, height: size, overflow: 'hidden' }}>
          <View style={{ left: -half, width: size, height: size, transform: [{ rotate: `${a.sweep}deg` }] }}>
            <View style={{ width: half, height: size, overflow: 'hidden' }}><View style={{ ...circle, borderColor: a.color }} /></View>
          </View>
        </View>
      </View>)}
    {round && arcs.filter(a => a.sweep > 0 && a.sweep < 360).flatMap((a, i) => [a.start, a.start + a.sweep].map((deg, n) => {
      const rad = deg * Math.PI / 180, radius = half - stroke / 2;
      return <View key={`cap-${i}-${n}`} style={{ position: 'absolute', width: stroke, height: stroke, borderRadius: stroke / 2,
        left: half + radius * Math.sin(rad) - stroke / 2, top: half - radius * Math.cos(rad) - stroke / 2, backgroundColor: a.color }} />;
    }))}
    <View style={{ position: 'absolute', inset: stroke + 4, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
  </View>;
}
