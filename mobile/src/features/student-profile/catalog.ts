export type CosmeticKind = 'nameDesign' | 'nameplate' | 'profileBall' | 'banner' | 'stressObject';
export type ShopKind = 'theme' | 'sound' | CosmeticKind;
export interface Appearance { nameDesign: string | null; nameplate: string | null; profileBall: string | null; banner: string | null; stressObject: string | null; badgeCode: string }
export const defaultAppearance: Appearance = { nameDesign: null, nameplate: null, profileBall: null, banner: null, stressObject: null, badgeCode: 'badge_learner' };
export const DEFAULT_STRESS_OBJECT = 'stress_slime';
// Compatibility export name; the active default is now Slime.
export const COFFEE_CUP = DEFAULT_STRESS_OBJECT;
export const collections = ['Midnight', 'Cozy', '8-Bit'] as const;
export const cosmetics = [
  { code: 'name_starlight', name: 'Starlight Name Design', kind: 'nameDesign', collection: 'Midnight' },
  { code: 'nameplate_crescent', name: 'Crescent Nameplate', kind: 'nameplate', collection: 'Midnight' },
  { code: 'ball_lunar_orbit', name: 'Lunar Orbit Profile Ball', kind: 'profileBall', collection: 'Midnight' },
  { code: 'banner_night_sky', name: 'Night Sky Banner', kind: 'banner', collection: 'Midnight' },
  { code: 'name_pastel', name: 'Pastel Name Design', kind: 'nameDesign', collection: 'Cozy' },
  { code: 'nameplate_notebook', name: 'Notebook Nameplate', kind: 'nameplate', collection: 'Cozy' },
  { code: 'ball_bubble_halo', name: 'Bubble Halo Profile Ball', kind: 'profileBall', collection: 'Cozy' },
  { code: 'banner_floating_clouds', name: 'Floating Clouds Banner', kind: 'banner', collection: 'Cozy' },
  { code: 'name_pixel', name: 'Pixel Name Design', kind: 'nameDesign', collection: '8-Bit' },
  { code: 'nameplate_arcade', name: 'Arcade Nameplate', kind: 'nameplate', collection: '8-Bit' },
  { code: 'ball_pixel_pulse', name: 'Pixel Pulse Profile Ball', kind: 'profileBall', collection: '8-Bit' },
  { code: 'banner_pixel_garden', name: 'Pixel Garden Banner', kind: 'banner', collection: '8-Bit' },
  { code: 'stress_slime', name: 'Slime', kind: 'stressObject', collection: 'Stress Break' },
  { code: 'stress_pancake', name: 'Pancake', kind: 'stressObject', collection: 'Stress Break' },
  { code: 'stress_marshmallow', name: 'Marshmallow', kind: 'stressObject', collection: 'Stress Break' },
  { code: 'stress_pop_it', name: 'Pop It', kind: 'stressObject', collection: 'Stress Break' },
] as const;
export const slotNames: Record<CosmeticKind, string> = { nameDesign: 'Name design', nameplate: 'Nameplate', profileBall: 'Profile Ball', banner: 'Banner', stressObject: 'Stress Break object' };
export function cosmetic(code: unknown) { return cosmetics.find(c => c.code === code); }
export function knownAppearance(value: unknown): value is Appearance {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const a = value as Record<string, unknown>;
  return ['nameDesign', 'nameplate', 'profileBall', 'banner', 'stressObject'].every(kind => a[kind] === null || cosmetic(a[kind])?.kind === kind)
    && typeof a.badgeCode === 'string' && /^badge_[a-z0-9_]{1,44}$/.test(a.badgeCode);
}
// A preview is an isolated value. It never changes account equipment or ownership.
export function previewAppearance(current: Appearance, code: string): Appearance {
  const item = cosmetic(code); return item && item.kind !== 'stressObject' ? { ...current, [item.kind]: item.code } : { ...current };
}
export function displayNameStyle(design: string | null, plate: string | null, darkTheme: boolean) {
  const dark = plate === 'nameplate_crescent' || plate === 'nameplate_arcade' || !plate && darkTheme;
  const ink = design === 'name_starlight' ? dark ? '#E2D4FF' : '#49329A'
    : design === 'name_pastel' ? dark ? '#FFD4E5' : '#8D3257'
      : design === 'name_pixel' ? dark ? '#ADF0CB' : '#17623C' : dark ? '#F5F0FF' : '#17283D';
  return { color: ink, fontFamily: design === 'name_pixel' ? 'monospace' : undefined, fontWeight: '700' as const };
}
