import { createContext, useContext } from 'react';
import type { PropsWithChildren } from 'react';
import { authenticatedRequest } from '../auth/provider';
import { authBaseUrl } from '../auth/config';
import { createFocusApi } from './api';
import type { FocusWorkspace } from './api';
import { useRemote } from '../student-services/use-remote';
const api = createFocusApi(authBaseUrl, authenticatedRequest);
function useValue() { return useRemote<FocusWorkspace, typeof api>(api); }
const Context = createContext<ReturnType<typeof useValue> | null>(null);
export function StudentFocusProvider({ children }: PropsWithChildren) { const state = useValue(); return <Context.Provider value={state}>{children}</Context.Provider>; }
export function useStudentFocus() { const state = useContext(Context); if (!state) throw Error('Focus provider is missing.'); return state; }
