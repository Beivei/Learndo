import { scheduleDraftMemory } from './draft-memory';
import { AuthError } from '../auth/contracts';
import { ScheduleConflictError } from './conflict';
import { CorReviewChangedError } from '../student-cor/contracts';
import type { OperationResult, ReceiptStatus, ScheduleOperation } from './personal-api';
export type PendingOperation={input:Readonly<ScheduleOperation>;state:'saving'|'unconfirmed'|'refused'|'committed';result:OperationResult|null;error:Error|null};
export function createPendingOperations(){
 const records=new Map<string,PendingOperation>(),listeners=new Set<()=>void>();let owner:string|null=null;
 const publish=()=>listeners.forEach(fn=>fn());
 function replace(id:string,expected:PendingOperation,next:PendingOperation){if(records.get(id)!==expected)return false;records.set(id,next);publish();return true;}
 return{
  get:(id:string)=>records.get(id)??null,
  acknowledge(id:string){if(records.get(id)?.state==='committed'){records.delete(id);publish();}},
  subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},
  syncOwner(stage:string,id?:string){if(stage==='signedOut'||stage==='ready'&&owner!==null&&owner!==id){records.clear();scheduleDraftMemory.clear();publish();}if(stage==='ready')owner=id??null;else if(stage==='signedOut')owner=null;},
  async submit(id:string,input:ScheduleOperation,send:(body:ScheduleOperation)=>Promise<OperationResult>){
   const prior=records.get(id);if(prior&&(prior.state==='saving'||prior.state==='unconfirmed'))return null;
   const frozen=JSON.parse(JSON.stringify(input)) as ScheduleOperation;const freeze=(value:unknown):void=>{if(value && typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}};freeze(frozen);
   const entry:PendingOperation={input:frozen,state:'saving',result:null,error:null};records.set(id,entry);publish();
   try{const result=await send(frozen);if(result.operationId!==input.operationId||result.kind!==input.kind||frozen.subjectId!==null&&result.subjectId!==frozen.subjectId||frozen.kind==='importCor'&&result.added+result.skipped!==frozen.corMeetings?.length||frozen.kind==='createSubject'&&result.added!==frozen.meetings?.length)throw new AuthError('invalid_response','The save could not be confirmed.');return replace(id,entry,{...entry,state:'committed',result})?result:null;}
   catch(error){const e=error instanceof Error?error:new Error('The save could not be confirmed.');const known=e instanceof ScheduleConflictError||e instanceof CorReviewChangedError||e instanceof AuthError&&[400,401,403,404,409,413,422].includes(e.status??0);replace(id,entry,{...entry,state:e instanceof AuthError&&e.code==='operation_result_retired'?'committed':known?'refused':'unconfirmed',error:e});throw e;}
  },
  async reconcile(id:string,read:(operationId:string)=>Promise<ReceiptStatus>){const entry=records.get(id);if(!entry||entry.state==='saving')return null;const receipt=await read(entry.input.operationId);if(receipt.operationId!==entry.input.operationId)throw Error('Mismatched reconciliation');if(receipt.state==='committed'){if(receipt.result&&receipt.result.kind!==entry.input.kind)throw Error('Mismatched operation');replace(id,entry,{...entry,state:'committed',result:receipt.result,error:null});}return receipt;},
 };
}
// Memory only; survives feature-provider unmount. Never persisted beside auth tokens or raw COR files.
export const pendingScheduleOperations=createPendingOperations();
