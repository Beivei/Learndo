import type { PropsWithChildren } from 'react';
import { useShop } from './shop-provider';
import { CompletionAudioEngine } from './audio-player-provider';
export { useCompletionAudio } from './audio-player-provider';
export function CompletionAudioProvider({ children }: PropsWithChildren) {
  const { state } = useShop();
  return <CompletionAudioEngine settings={state}>{children}</CompletionAudioEngine>;
}
