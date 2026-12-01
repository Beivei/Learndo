import { requireOptionalNativeModule } from 'expo-modules-core';
import type { OcrWord } from './parser';
type CorNative = { recognize(uri: string): Promise<{ words: OcrWord[]; pdfWords?: OcrWord[]; pages: number }>; cancel(): Promise<void>; discard(uri: string): Promise<void> };
const native = requireOptionalNativeModule<CorNative>('LearnDOCor');
export const corAvailable = !!native;
export async function recognizeCor(uri: string) {
  if (!native) throw Error('Scan COR needs the updated LearnDO Student app. Manual class entry remains available.');
  return native.recognize(uri);
}
export function cancelCor() { void native?.cancel().catch(() => {}); }
export function discardCor(uri: string) { void native?.discard(uri).catch(() => {}); }
