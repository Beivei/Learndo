export type Flags = { sound:boolean; haptics:boolean; reduceAnimations:boolean };
const defaults:Flags = { sound:false,haptics:false,reduceAnimations:false };
type State = Flags & {ready:boolean; busy:boolean; error:string|null};
export const initial:State = {...defaults,ready:false,busy:false,error:null};
interface Storage { getItem(key:string):Promise<string|null>; setItem(key:string,value:string):Promise<unknown> }

// Order an owner's final save before another mount's initial read, including a quick sign-out/sign-in.
let queued = Promise.resolve();
function ordered<T>(work:()=>Promise<T>) {
  const result = queued.then(work);
  queued = result.then(()=>{},()=>{});
  return result;
}
export function deviceStore(owner:number,storage:Storage) {
  if (!Number.isSafeInteger(owner) || owner<=0) throw Error('Expected a signed-in account.');
  const key = 'learndo:stress-feedback:v1:'+owner;
  let state = initial, record:Record<string,unknown> = {};
  const listeners = new Set<()=>void>();
  function update(next:Partial<State>) { state = {...state,...next}; listeners.forEach(fn=>fn()); }
  return {
    snapshot:()=>state,
    subscribe(fn:()=>void) { listeners.add(fn); return ()=>{listeners.delete(fn);}; },
    async load() {
      if (state.busy) return;
      update({busy:true,error:null});
      try {
        const raw=await ordered(()=>storage.getItem(key));
        const saved=raw===null ? defaults : JSON.parse(raw);
        if (!saved || typeof saved.sound!=='boolean' || typeof saved.haptics!=='boolean' ||
          (saved.reduceAnimations!==undefined && typeof saved.reduceAnimations!=='boolean')) throw Error('Invalid preferences');
        record=saved;
        update({sound:saved.sound,haptics:saved.haptics,reduceAnimations:saved.reduceAnimations??false,ready:true,busy:false});
      } catch { update({busy:false,ready:false,error:'Device preferences could not be read. Try again.'}); }
    },
    async set(kind:keyof Flags, value:boolean) {
      if (!state.ready || state.busy || state[kind]===value) return;
      const next = {...record,[kind]:value};
      update({busy:true,error:null});
      try { await ordered(()=>storage.setItem(key,JSON.stringify(next))); record=next; update({[kind]:value,busy:false}); }
      catch { update({ready:false,busy:false,error:'The change could not be confirmed. Reload your device preferences.'}); }
    },
  };
}
