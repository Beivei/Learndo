export type WheelValues = { hour: number; minute: number; period: number };
export function initialWheelValue(value: string): WheelValues {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  const hour = match ? Number(match[1]) : 9;
  return { hour: (hour + 11) % 12, minute: match ? Number(match[2]) : 0, period: hour < 12 ? 0 : 1 };
}
export function wheelTime(value: WheelValues): string {
  return `${String((value.hour + 1) % 12 + value.period * 12).padStart(2,'0')}:${String(value.minute).padStart(2,'0')}`;
}
// Programmatic scroll events never overwrite a targeted tap. A new drag explicitly
// takes ownership; timestamps reject queued events from before that drag.
export function createWheelSelection(initial: number, maximum: number, rowHeight: number) {
  let selected = initial, user = false, boundary = -Infinity;
  const index = (offset: number) => Math.max(0, Math.min(maximum, Math.round(offset / rowHeight)));
  return {
    current: () => selected,
    tap(value: number) { selected = Math.max(0, Math.min(maximum, value)); user = false; },
    drag(offset: number, stamp: number) { user = true; boundary = stamp; selected = index(offset); },
    scroll(offset: number, stamp: number) { if (user && stamp >= boundary) selected = index(offset); },
    adjust(delta: number) { selected = Math.max(0, Math.min(maximum, selected + delta)); user = false; return selected; },
  };
}
