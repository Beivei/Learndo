import type { createStudentFeaturesApi, ServerShopItem, ShopWorkspace } from '../student-features/api';
import { AuthError } from '../auth/contracts';

export type ShopAction = 'purchase' | 'equip' | 'reset';
export type Quote = Readonly<Pick<ServerShopItem, 'id' | 'code' | 'kind' | 'name' | 'price' | 'isDefault'> & { action: ShopAction }>;
export function quote(item: ServerShopItem, action: ShopAction): Quote {
  const { id, code, kind, name, price, isDefault } = item;
  return Object.freeze({ id, code, kind, name, price, isDefault, action });
}
export function matches(item: ServerShopItem, q: Quote) {
  return item.id === q.id && item.code === q.code && item.kind === q.kind;
}
export function canSend(data: ShopWorkspace, q: Quote) {
  const item = data.items.find(i => matches(i, q));
  if (!item || !item.isActive || item.price !== q.price || item.isDefault !== q.isDefault) return false;
  if (q.action === 'purchase') return !item.owned && data.balance >= q.price;
  if (q.action === 'reset') return item.owned && item.equipped && isCosmeticSlot(item);
  return item.owned && !item.equipped;
}
export function isCosmeticSlot(item: Pick<ServerShopItem,'kind'>) {
  return ['nameDesign','nameplate','profileBall','banner'].includes(item.kind);
}
export function reflected(data: ShopWorkspace, q: Quote) {
  const item = data.items.find(i => matches(i, q));
  if (!item) return false;
  if (q.action === 'purchase') return item.owned;
  if (q.action === 'reset') {
    if ((q.kind === 'profileBall' || q.kind === 'banner') && data.activeImageSlots?.includes(q.kind)) return false;
    return !item.equipped && q.kind in data.appearance && data.appearance[q.kind as keyof typeof data.appearance] === null;
  }
  return item.equipped;
}
export function certainRefusal(e: unknown) {
  if (!(e instanceof AuthError)) return false;
  const statuses: Record<string, number> = { price_changed:409, insufficient_points:409, shop_history_unavailable:409, item_unavailable:404, item_not_owned:403, invalid_equipment:400, invalid_session:401, session_busy:0 };
  return statuses[e.code] === e.status;
}
type Entry = Readonly<{ q: Quote; pending: boolean }>;
export function blocks(entry: Entry, item: Pick<ServerShopItem,'id'|'kind'>) {
  return entry.q.id === item.id || (entry.q.action !== 'purchase' && entry.q.kind === item.kind);
}
const empty: readonly Entry[] = [];
export function createShopOperations() {
  let owner: number | undefined, entries = empty;
  const listeners = new Set<() => void>();
  function publish(next: readonly Entry[]) { entries = next; listeners.forEach(fn => fn()); }
  return {
    sync(stage: string, id: number | undefined) {
      if (stage === 'signedOut' || (stage === 'ready' && owner !== id)) {
        owner = stage === 'ready' ? id : undefined;
        publish(empty);
      }
    },
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    get(id?: number) { return id === owner ? entries : empty; },
    begin(id: number, q: Quote) {
      if (id !== owner || entries.some(e => e.pending || blocks(e, q))) return null;
      const entry = { q, pending:true };
      publish([...entries, entry]); return entry;
    },
    settle(id: number, entry: Entry, uncertain: boolean) {
      if (owner !== id || !entries.includes(entry)) return false;
      publish(entries.flatMap(e => e !== entry ? [e] : uncertain ? [{ q:e.q, pending:false }] : []));
      return true;
    },
    reconcile(id: number, entry: Entry, current: ShopWorkspace) {
      if (entry.pending || !reflected(current, entry.q)) return false;
      return this.settle(id, entry, false);
    },
  };
}
export const shopOperations = createShopOperations();

type ShopApi = ReturnType<typeof createStudentFeaturesApi>['shop'];
type Change = (send:(api:ShopApi)=>Promise<ShopWorkspace>)=>Promise<boolean>;
type Result = {status:'ignored'} | {status:'refused'|'unconfirmed';message:string} | {status:'confirmed';data:ShopWorkspace};
export async function runShopAction(owner:number, q:Quote, data:ShopWorkspace, change:Change, ledger = shopOperations):Promise<Result> {
  if (!canSend(data,q)) return {status:'ignored'};
  const entry = ledger.begin(owner,q);
  if (!entry) return {status:'ignored'};
  let sent = false, response:ShopWorkspace|undefined;
  try {
    const applied = await change(async api=>{
      sent = true;
      response = q.action === 'purchase' ? await api.purchase(q.id,q.price)
        : await api.equip(q.kind,q.action === 'reset' || q.isDefault ? null : q.id);
      return response;
    });
    const confirmed = response !== undefined && reflected(response,q);
    if (!ledger.settle(owner,entry,sent && !confirmed) || !sent || !applied) return {status:'ignored'};
    if (confirmed && response) return {status:'confirmed',data:response};
  } catch (e) {
    const refused = certainRefusal(e);
    if (!ledger.settle(owner,entry,sent && !refused)) return {status:'ignored'};
    if (refused && e instanceof AuthError) return {status:'refused',message:e.message};
  }
  return {status:'unconfirmed',message:'Check your Shop status before taking further action. No second request was sent.'};
}
