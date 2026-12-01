export interface RingArc { start: number; sweep: number; color: string }
export function ringPieces(arcs: RingArc[]) {
  return arcs.flatMap(a => {
    const sweep = Math.max(0, Math.min(360, a.sweep));
    if (!Number.isFinite(a.start) || !Number.isFinite(sweep) || sweep <= 0) return [];
    if (sweep === 360) return [{ ...a, sweep }];
    return sweep <= 180 ? [{ ...a, sweep }] : [{ ...a, sweep: 180 }, { ...a, start: a.start + 180, sweep: sweep - 180 }];
  });
}
export function taskRingArcs(completed: number, total: number, done: string, pending: string): RingArc[] {
  if (total <= 0) return [];
  const part = Math.max(0, Math.min(1, completed / total));
  if (part === 0 || part === 1) return [{ start: 0, sweep: 360, color: part === 1 ? done : pending }];
  const gap = Math.min(5, 360 * Math.min(part, 1 - part) / 3);
  return [{ start: gap / 2, sweep: 360 * part - gap, color: done }, { start: 360 * part + gap / 2, sweep: 360 * (1 - part) - gap, color: pending }];
}
