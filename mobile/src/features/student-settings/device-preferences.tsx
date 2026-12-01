import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { PropsWithChildren } from 'react';
import { deviceStore, initial } from './device-store';
import type { Flags } from './device-store';

const fallback = {...initial,owner:0,set:async (_kind:keyof Flags,_on:boolean)=>{}, load:async()=>{}};
const Context=createContext(fallback);
export function DevicePreferences({owner,children}:PropsWithChildren<{owner:number}>) {
  const store=useMemo(()=>deviceStore(owner,AsyncStorage),[owner]);
  const state=useSyncExternalStore(store.subscribe,store.snapshot,store.snapshot);
  useEffect(()=>{void store.load();},[store]);
  return <Context.Provider value={{...state,owner,set:store.set,load:store.load}}>{children}</Context.Provider>;
}
export function useDevicePreferences(){return useContext(Context);}
