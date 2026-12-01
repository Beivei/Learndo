import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { authenticatedRequest } from '../auth/provider';
import { authBaseUrl } from '../auth/config';
import { createPersonalScheduleApi } from './personal-api';
import type { PersonalSubject, ScheduleOperation } from './personal-api';
import { pendingScheduleOperations } from './pending-operations';
export const personalScheduleApi=createPersonalScheduleApi(authBaseUrl,authenticatedRequest);
export function usePersonalSchedule(owner:string){
 const [subjects,setSubjects]=useState<PersonalSubject[]>([]),[error,setError]=useState<string|null>(null),[,redraw]=useState(0);const revision=useRef(0),mounted=useRef(true);
 const refresh=useCallback(async()=>{const ticket=++revision.current;try{const next=await personalScheduleApi.subjects();if(mounted.current&&ticket===revision.current){setSubjects(next);setError(null);}}catch(e){if(mounted.current&&ticket===revision.current){setSubjects([]);setError(e instanceof Error?e.message:'Subjects could not load.');}}},[owner]);
 useEffect(()=>{mounted.current=true;const stop=pendingScheduleOperations.subscribe(()=>{if(mounted.current)redraw(n=>n+1);});return()=>{mounted.current=false;revision.current++;stop();};},[owner]);
 useFocusEffect(useCallback(()=>{void refresh();},[refresh]));
 const pending=pendingScheduleOperations.get(owner);
 async function submit(input:ScheduleOperation){const result=await pendingScheduleOperations.submit(owner,input,personalScheduleApi.operate);if(result&&mounted.current)void refresh();return result;}
 async function reconcile(){await pendingScheduleOperations.reconcile(owner,personalScheduleApi.receipt);if(mounted.current)await refresh();}
 return{subjects,error,refresh,submit,reconcile,pending,blocked:pending?.state==='saving'||pending?.state==='unconfirmed'};
}
