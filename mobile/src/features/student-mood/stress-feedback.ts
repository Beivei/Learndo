import { soundOffsets, stressSound } from './stress-catalog';
import type { StressSound } from './stress-catalog';
export interface StressVoice { play(): void; stop(): void; fadeOut(milliseconds: number): void }
export interface StressAudioAdapter { create(code: StressSound): Promise<StressVoice>; later(action: () => void, milliseconds: number): unknown; cancel(handle: unknown): void }
// Bounded pending + active voices; generation invalidates asynchronous loading after exit/background.
export function createStressFeedback(adapter: StressAudioAdapter, onError: () => void) {
  let generation = 0, slots: { voice?: StressVoice; handles: unknown[]; disposed: boolean }[] = [];
  function dispose(slot: typeof slots[number], fade = false) {
    slot.disposed = true; slot.handles.forEach(h => adapter.cancel(h));
    try { if (fade) slot.voice?.fadeOut(10); else slot.voice?.stop(); } catch { onError(); } slots = slots.filter(s => s !== slot);
  }
  return {
    tap(code: string, enabled: boolean, direction: 'inward'|'outward'='inward') {
      const sound=stressSound(code,direction);
      if (!enabled || !sound) return;
      if (slots.length >= 3) dispose(slots[0]!, true);
      const slot: typeof slots[number] = { handles: [], disposed: false }, ticket = generation; slots.push(slot);
      slot.handles.push(adapter.later(() => {
        void adapter.create(sound).then(voice => {
          if (ticket !== generation || slot.disposed) { voice.stop(); return; }
          slot.voice = voice; voice.play(); slot.handles.push(adapter.later(() => dispose(slot), 900));
        }).catch(() => { if (ticket === generation && !slot.disposed) { dispose(slot); onError(); } });
      }, soundOffsets[sound]));
    },
    stop() { generation++; [...slots].forEach(s => dispose(s)); },
  };
}
