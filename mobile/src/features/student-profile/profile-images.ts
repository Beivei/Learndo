export type ImageSlot = 'profileBall' | 'banner';
export type SavedImage = { digest: string; png: string; active: boolean };
export type ImageCrop = { digest: string; png: string; pixels: string };
export type ProfileImages = Partial<Record<ImageSlot, SavedImage>>;
export const imageSlot = (slot: string): slot is ImageSlot => slot === 'profileBall' || slot === 'banner';
export const uploaded = (digest: string) => 'upload:' + digest;
export function validImages(value: unknown): value is ProfileImages {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([slot, item]) => imageSlot(slot) && item && typeof item.digest === 'string'
    && /^[A-F0-9]{64}$/.test(item.digest) && typeof item.active === 'boolean' && typeof item.png === 'string'
    && item.png.length < 350000 && item.png.startsWith('iVBORw0KGgo') && /^[a-zA-Z0-9+/]+=*$/.test(item.png));
}
