import type { LocalStorage } from '../../data/local-storage';
import { createSerialQueue } from '../../data/local-storage';

// Device-only display details; these are not a verified account or backend preferences.
export const DEMO_PREFERENCES_KEY = '@learndo/demo-preferences:v1';
export const profileLimits = { fullName: 150, course: 50, section: 20 } as const;
export interface ProfileInput { fullName: string; course: string; section: string }
export interface DemoPreferences { version: 1; profile: ProfileInput; keepScreenAwake: boolean }
export const defaultPreferences = (): DemoPreferences => ({ version: 1, profile: { fullName: 'Demo Student', course: '', section: '' }, keepScreenAwake: false });

export function validateProfile(input: ProfileInput): Partial<Record<keyof ProfileInput, string>> {
  const errors: Partial<Record<keyof ProfileInput, string>> = {};
  for (const key of Object.keys(profileLimits) as (keyof ProfileInput)[]) {
    if (typeof input[key] !== 'string') errors[key] = 'Please enter text.';
    else if ([...input[key].trim()].length > profileLimits[key]) errors[key] = `Please use ${profileLimits[key]} characters or fewer.`;
  }
  if (typeof input.fullName === 'string' && !input.fullName.trim()) errors.fullName = 'Please enter a display name.';
  return errors;
}
function valid(value: unknown): value is DemoPreferences {
  if (!value || typeof value !== 'object') return false;
  const s = value as DemoPreferences;
  return s.version === 1 && typeof s.keepScreenAwake === 'boolean' && !!s.profile
    && Object.keys(validateProfile(s.profile)).length === 0
    && Object.keys(profileLimits).every(key => { const text = s.profile[key as keyof ProfileInput]; return text === text.trim(); });
}
export interface PreferencesRepository {
  get(): Promise<DemoPreferences>;
  saveProfile(input: ProfileInput): Promise<DemoPreferences>;
  setKeepScreenAwake(enabled: boolean): Promise<DemoPreferences>;
}
export function createPreferencesRepository(storage: LocalStorage): PreferencesRepository {
  const serial = createSerialQueue();
  async function read() {
    const raw = await storage.getItem(DEMO_PREFERENCES_KEY);
    if (raw === null) return defaultPreferences(); // Viewing never seeds or rewrites data.
    try { const value: unknown = JSON.parse(raw); if (!valid(value)) throw Error(); return value; }
    catch { throw Error('Your local profile and preferences could not be read. They have been kept unchanged. Please try again.'); }
  }
  const change = (apply: (state: DemoPreferences) => DemoPreferences) => serial(async () => {
    const next = apply(await read());
    await storage.setItem(DEMO_PREFERENCES_KEY, JSON.stringify(next));
    return next;
  });
  return {
    get: () => serial(read),
    saveProfile: input => change(state => {
      const errors = validateProfile(input);
      if (Object.keys(errors).length) throw Error(Object.values(errors)[0]);
      return { ...state, profile: { fullName: input.fullName.trim(), course: input.course.trim(), section: input.section.trim() } };
    }),
    setKeepScreenAwake: enabled => change(state => {
      if (typeof enabled !== 'boolean') throw Error('Please choose On or Off.');
      return { ...state, keepScreenAwake: enabled };
    }),
  };
}
