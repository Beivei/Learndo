export function newScheduleId(): string {
  // Existing Expo core native UUID generator. No new package or insecure fallback.
  const id: string = require('expo-modules-core').uuid.v4();
  if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)) throw Error('A safe operation identifier is unavailable.');
  return id.toLowerCase();
}
