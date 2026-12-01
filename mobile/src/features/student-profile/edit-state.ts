import { AuthError } from '../auth/contracts';
import type { ShopWorkspace } from '../student-features/api';

import { imageSlot, uploaded, type ImageCrop, type ImageSlot } from './profile-images';
export const slots = ['profileBall', 'banner', 'nameDesign', 'nameplate'] as const;
export type Slot = typeof slots[number];
type Draft = Partial<Record<Slot, string | null>>;
type Selection = { slot: Slot; code: string | null };
type Api = {
  list(): Promise<ShopWorkspace>;
  image?(slot: ImageSlot, expected: string | null, pixels?: string): Promise<ShopWorkspace>;
  equip(slot: Slot, id: string | null): Promise<ShopWorkspace>;
};
type State = {
  crops: Partial<Record<ImageSlot, ImageCrop>>; shop: ShopWorkspace | null; draft: Draft; pending: Selection | null;
  busy: boolean; needsRead: boolean; message: string;
};
const initial = (): State => ({ crops: {}, shop: null, draft: {}, pending: null, busy: false, needsRead: true, message: '' });
export function ownedChoices(shop: ShopWorkspace, slot: Slot) {
  return shop.items.filter(item => item.kind === slot && item.owned && !item.isDefault);
}
function itemId(shop: ShopWorkspace, slot: Slot, code: string | null) {
  return code === null ? null : ownedChoices(shop, slot).find(item => item.code === code)?.id;
}
export function effective(shop: ShopWorkspace, slot: Slot) {
  const media = imageSlot(slot) ? shop.images?.[slot] : undefined;
  return media?.active ? uploaded(media.digest) : shop.appearance[slot];
}
function refused(error: unknown) {
  return error instanceof AuthError && ((error.code === 'image_changed' && error.status === 409)
    || (error.code === 'invalid_profile_image' && error.status === 400)
    || (error.code === 'item_not_owned' && error.status === 403)
    || (error.code === 'item_unavailable' && error.status === 404)
    || (error.code === 'invalid_equipment' && error.status === 400)
    || (error.code === 'session_busy' && error.status === 0));
}
// Drafts and ambiguous writes survive a temporary disconnect, only in this account's memory.
export function createEditSession() {
  let state = initial();
  const listeners = new Set<() => void>();
  function update(patch: Partial<State>) {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  }
  function matched(shop: ShopWorkspace) {
    const draft = { ...state.draft };
    for (const slot of slots) if (draft[slot] === effective(shop, slot)) delete draft[slot];
    return draft;
  }
  return {
    get: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    discard() { if (!state.busy && !state.pending) update(initial()); },
    selectImage(slot: ImageSlot, crop?: ImageCrop) {
      if (state.busy || state.pending || state.needsRead || !state.shop?.images) return;
      const digest = crop?.digest ?? state.shop.images[slot]?.digest;
      if (!digest) return;
      const draft = { ...state.draft, [slot]: uploaded(digest) };
      if (draft[slot] === effective(state.shop, slot)) delete draft[slot];
      update({ draft, crops: { ...state.crops, [slot]: crop }, message: '' });
    },
    select(slot: Slot, code: string | null) {
      if (state.busy || state.pending || !state.shop || state.needsRead || itemId(state.shop, slot, code) === undefined) return;
      const draft = { ...state.draft, [slot]: code };
      if (code === effective(state.shop, slot)) delete draft[slot];
      update({ draft, message: '' });
    },
    async read(api: Api, allowed: () => boolean) {
      if (state.busy || !allowed()) return;
      update({ busy: true });
      try {
        const shop = await api.list();
        if (!allowed()) throw Error();
        const pending = state.pending;
        if (pending && effective(shop, pending.slot) !== pending.code) {
          update({ shop, needsRead: true, message: 'The earlier change is still unconfirmed. Saving is locked. Check again later.' });
        } else {
          const draft = matched(shop);
          update({ shop, draft, pending: null, needsRead: false, message: pending
            ? 'Your selected appearance is now on your account.' + (Object.keys(draft).length ? ' Other edits still need saving.' : '') : '' });
        }
      } catch { update({ needsRead: true, message: 'Couldn’t read your appearance. Reconnect and check again.' }); }
      finally { update({ busy: false }); }
    },
    async save(api: Api, allowed: () => boolean) {
      if (state.busy || state.pending || state.needsRead || !state.shop || !allowed() || !Object.keys(state.draft).length) return;
      const original = state.shop, submitted = { ...state.draft };
      let confirmed = 0;
      update({ busy: true, message: 'Saving changes…' });
      try {
        let latest = await api.list();
        if (!allowed()) throw Error();
        update({ shop: latest, draft: matched(latest) });
        for (const slot of slots) {
          const code = submitted[slot];
          if (code === undefined || effective(latest, slot) === code) continue;
          if (!allowed()) throw Error();
          const id = itemId(latest, slot, code);
          const image = imageSlot(slot) && code?.startsWith('upload:');
          if (image && imageSlot(slot)) {
            const target = state.crops[slot]?.digest ?? latest.images?.[slot]?.digest;
            if (!api.image || !target || uploaded(target) !== code) {
              update({ message: 'The selected image changed. Choose your image again before saving.' });
              return;
            }
          }
          if ((!image && id === undefined) || effective(original, slot) !== effective(latest, slot)
              || (image && imageSlot(slot) && original.images?.[slot]?.digest !== latest.images?.[slot]?.digest)) {
            update({ message: 'Your available appearance changed. Review your remaining choices before saving.' });
            return;
          }
          update({ pending: { slot, code } });
          if (image && imageSlot(slot) && api.image) {
            const crop = state.crops[slot];
            latest = await api.image(slot, latest.images?.[slot]?.digest ?? null, crop?.pixels);
          } else if (id !== undefined) latest = await api.equip(slot, id);
          else throw Error();

          if (!allowed() || effective(latest, slot) !== code) throw Error();
          confirmed++;
          const crops = { ...state.crops };
          if (imageSlot(slot)) delete crops[slot];
          update({ shop: latest, pending: null, draft: matched(latest), crops });
        }
        update({ message: 'Profile updated.' });
      } catch (error) {
        const pending = refused(error) ? null : state.pending;
        update({ pending, needsRead: true, message: (confirmed ? 'Earlier changes were saved. ' : '')
          + (pending ? 'Change unconfirmed. Check status before continuing.' : 'Remaining edits were kept. Refresh your appearance before saving.') });
      } finally { update({ busy: false }); }
    },
  };
}
export type EditSession = ReturnType<typeof createEditSession>;
let activeOwner: number | undefined;
let editor = createEditSession();
export function syncEditOwner(stage: string, id: number | undefined) {
  if (stage === 'signedOut' || (stage === 'ready' && id !== activeOwner)) {
    activeOwner = stage === 'ready' ? id : undefined;
    editor = createEditSession();
  }
}
export function editorFor(id: number) { return activeOwner === id ? editor : null; }

