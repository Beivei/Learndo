import type { CorDraft } from '../student-cor/parser';
// Reviewed fields/selection only, memory-only. No images, URI, OCR evidence or auth tokens.
const corDrafts=new Map<string,CorDraft[]>();
export const scheduleDraftMemory={
 readCor:(owner:string)=>corDrafts.get(owner)??[],
 saveCor(owner:string,drafts:CorDraft[]){corDrafts.set(owner,drafts.map(d=>({...d,input:{...d.input},evidence:''})));},
 clear(){corDrafts.clear();},
};
