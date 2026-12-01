export const DEMO_TIME_ZONE = 'Asia/Manila';

function calendarParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value ?? '';
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
}

export function dateKey(date: Date, timeZone = DEMO_TIME_ZONE) {
  const p = calendarParts(date, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

export function timeKey(date: Date, timeZone = DEMO_TIME_ZONE) {
  const p = calendarParts(date, timeZone);
  return `${p.hour}:${p.minute}`;
}

export function calendarTimestamp(date: string, time = '00:00') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [y = 0, m = 0, d = 0] = date.split('-').map(Number);
  const [h = -1, minute = -1] = time.split(':').map(Number);
  if (y < 1 || m < 1 || m > 12 || d < 1 || h < 0 || h > 23 || minute < 0 || minute > 59) return null;
  const value = new Date(0);
  value.setUTCFullYear(y, m - 1, d);
  value.setUTCHours(h, minute, 0, 0);
  if (value.getUTCFullYear() !== y || value.getUTCMonth() !== m - 1 || value.getUTCDate() !== d) return null;
  return value.getTime();
}

export function deadlineUtc(date: string, time: string | null, timeZone = DEMO_TIME_ZONE) {
  const selectedTime = time ?? '23:59';
  const target = calendarTimestamp(date, selectedTime);
  if (target === null) return null;
  let instant = target;
  // Find the UTC instant matching the selected calendar date/time in the named zone.
  for (let i = 0; i < 3; i++) {
    const represented = calendarTimestamp(dateKey(new Date(instant), timeZone), timeKey(new Date(instant), timeZone));
    if (represented === null) return null;
    const difference = target - represented;
    instant += difference;
    if (difference === 0) break;
  }
  const result = new Date(instant);
  if (dateKey(result, timeZone) !== date || timeKey(result, timeZone) !== selectedTime) return null;
  return result.toISOString();
}

