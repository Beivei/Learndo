import { AuthError } from '../auth/contracts';
import { validateClassInput } from './model';
import { ScheduleConflictError } from './conflict';
import { CorReviewChangedError, parseCorReview } from '../student-cor/contracts';
import type { ClassInput } from './model';
export type SubjectFields={code:string;name:string;professor:string|null};
export type MeetingFields={clientRowId:string;dayOfWeek:number;startTime:string;endTime:string;room:string|null};
export type PersonalMeeting={id:string;version:number;dayOfWeek:number;startTime:string;endTime:string;room:string|null;source:'manual'|'cor'};
export type PersonalSubject={id:number;code:string;name:string;professor:string|null;version:number;meetings:PersonalMeeting[]};
export type ScheduleOperation={operationId:string;kind:'createSubject'|'addMeeting'|'editSubject'|'editMeeting'|'deleteMeeting'|'deleteSubject'|'importCor';subjectId:number|null;meetingId:number|null;expectedSubjectVersion:number|null;expectedMeetingVersion:number|null;subject:SubjectFields|null;meetings:MeetingFields[]|null;acceptedConflicts?:string;reviewToken?:string;corMeetings?:ClassInput[]};
export type OperationResult={operationId:string;kind:string;subjectId:number|null;meetingIds:number[];createdMeetings:Record<string,number>;added:number;skipped:number;committedAt:string};
export type ReceiptStatus={operationId:string;state:'unknown'|'committed';result:OperationResult|null};
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const positive=(x:unknown):x is number=>Number.isSafeInteger(x)&&(x as number)>0;
const guid=(x:unknown):x is string=>typeof x==='string'&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(x);
export function parseSubjects(value:unknown):PersonalSubject[]{
 if(!Array.isArray(value))throw Error('Invalid subjects');const subjects=new Set<number>(),meetings=new Set<string>();
 for(const s of value){if(!object(s)||!positive(s.id)||subjects.has(s.id)||!positive(s.version)||typeof s.code!=='string'||typeof s.name!=='string'||!(s.professor===null||typeof s.professor==='string')||!Array.isArray(s.meetings)||!s.meetings.length)throw Error('Invalid subject');subjects.add(s.id);
  for(const m of s.meetings){if(!object(m)||typeof m.id!=='string'||!/^\d+$/.test(m.id)||!positive(Number(m.id))||meetings.has(m.id)||!positive(m.version)||!['manual','cor'].includes(String(m.source))||!(m.room===null||typeof m.room==='string')||Object.keys(validateClassInput({courseCode:s.code,courseName:s.name,professorName:s.professor??'',dayOfWeek:m.dayOfWeek,startTime:m.startTime,endTime:m.endTime,room:m.room??''} as ClassInput)).length)throw Error('Invalid meeting');meetings.add(m.id);}
 }return value as PersonalSubject[];
}
export function parseOperationResult(value:unknown):OperationResult{
 if(!object(value)||!guid(value.operationId)||typeof value.kind!=='string'||!(value.subjectId===null||positive(value.subjectId))||!Array.isArray(value.meetingIds)||!value.meetingIds.every(positive)||new Set(value.meetingIds).size!==value.meetingIds.length||!object(value.createdMeetings)||!Object.values(value.createdMeetings).every(positive)||!Number.isSafeInteger(value.added)||!Number.isSafeInteger(value.skipped)||(value.added as number)<0||(value.skipped as number)<0||typeof value.committedAt!=='string'||!value.committedAt.endsWith('Z')||!Number.isFinite(Date.parse(value.committedAt)))throw Error('Invalid operation result');if(!object(value)||!['createSubject','addMeeting','editSubject','editMeeting','deleteMeeting','deleteSubject','importCor'].includes(String(value.kind))||!(value.subjectId===null||positive(value.subjectId))||new Set(value.meetingIds as number[]).size!==(value.meetingIds as number[]).length||Object.keys(value.createdMeetings as object).length!==value.added||Object.values(value.createdMeetings as Record<string,number>).some(id=>!(value.meetingIds as number[]).includes(id)))throw Error('Invalid operation identity');return value as OperationResult;
}
export function parseReceipt(value:unknown):ReceiptStatus{
 if(!object(value)||!guid(value.operationId)||!['unknown','committed'].includes(String(value.state))||value.state==='unknown'&&value.result!==null)throw Error('Invalid receipt');
 if(value.result!==null){const r=parseOperationResult(value.result);if(r.operationId!==value.operationId)throw Error('Mismatched receipt');}return value as ReceiptStatus;
}
export function createPersonalScheduleApi(origin:string,authorize:<T>(run:(token:string)=>Promise<T>)=>Promise<T>,send:typeof fetch=fetch){
 const base=new URL(origin);if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw Error('Trusted HTTPS required');
 async function request<T>(path:string,method:string,parse:(v:unknown)=>T,input?:ScheduleOperation):Promise<T>{return authorize(async token=>{
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),35000);
  try{const response=await send(base.origin+'/api/schedule/'+path,{method,headers:{Accept:'application/json',Authorization:'Bearer '+token,...(input?{'Content-Type':'application/json'}:{})},body:input?JSON.stringify(input):undefined,cache:'no-store',credentials:'omit',redirect:'error',signal:abort.signal});const text=await response.text();if(text.length>2000000)throw Error();const data:unknown=JSON.parse(text);
   if(!response.ok){if(response.status===409&&object(data)&&data.code==='class_overlap'&&typeof data.reviewToken==='string'&&/^[A-F\d]{64}$/.test(data.reviewToken)&&Array.isArray(data.conflicts))throw new ScheduleConflictError(parseCorReview({reviewToken:data.reviewToken,rows:[{index:0,duplicate:false,conflicts:data.conflicts}],newMeetings:1,duplicates:0}).rows[0]!.conflicts,data.reviewToken);if(response.status===409&&object(data)&&data.code==='cor_review_changed')throw new CorReviewChangedError(parseCorReview(data.review));throw new AuthError(object(data)&&typeof data.code==='string'?data.code:'schedule_unavailable',object(data)&&data.code==='operation_result_retired'?'This operation was already committed. Check your latest schedule.':response.status===409?'Your schedule changed. Refresh and review before saving.':'Your change was not accepted. Check your fields and connection.',response.status);}
   try{return parse(data);}catch{throw new AuthError('invalid_response','Your change could not be confirmed.');}
  }catch(error){if(error instanceof AuthError||error instanceof ScheduleConflictError||error instanceof CorReviewChangedError)throw error;throw new AuthError('network','Could not reach LearnDO securely.');}finally{clearTimeout(timer);}
 });}
 return{subjects:()=>request('subjects','GET',parseSubjects),operate:(input:ScheduleOperation)=>request(input.kind==='addMeeting'?`subjects/${input.subjectId}/meetings`:'operations','POST',parseOperationResult,input),receipt:(id:string)=>{if(!guid(id))throw Error('Invalid operation');return request('operations/'+id,'GET',parseReceipt);}};
}
