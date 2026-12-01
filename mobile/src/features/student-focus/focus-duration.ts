const pad = (part: number) => String(part).padStart(2, '0');

export function durationMinuteRange(hour: number) {
  return { min: hour === 0 ? 15 : 0, max: hour === 5 ? 0 : 59 };
}

export function durationInMinutes(hour: number, minute: number) {
  const hours = Math.min(5, Math.max(0, Math.round(hour)));
  const { min, max } = durationMinuteRange(hours);
  return hours * 60 + Math.min(max, Math.max(min, Math.round(minute)));
}

export function focusCountdown(seconds: number, useHours = false) {
  const remaining = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(remaining / 60);
  const tail = pad(remaining % 60);
  return useHours || minutes >= 60 ? `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:${tail}` : `${pad(minutes)}:${tail}`;
}
