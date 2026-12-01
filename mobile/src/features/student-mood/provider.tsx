import { createContext, useContext } from 'react';
import type { PropsWithChildren } from 'react';
import { authenticatedRequest } from '../auth/provider';
import { authBaseUrl } from '../auth/config';
import { useRemote } from '../student-services/use-remote';
import { createMoodApi } from './api';
import type { MoodWorkspace } from './api';
const api = createMoodApi(authBaseUrl, authenticatedRequest);
function useValue() { return useRemote<MoodWorkspace, typeof api>(api); }
const Context = createContext<ReturnType<typeof useValue> | null>(null);
export function StudentMoodProvider({ children }: PropsWithChildren) { const value = useValue(); return <Context.Provider value={value}>{children}</Context.Provider>; }
export function useStudentMood() { const value = useContext(Context); if (!value) throw Error('Study Mood provider is missing.'); return value; }
