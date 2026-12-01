import { AuthError } from '../auth/contracts';
export type AuthorizedRequest = <T>(send: (token: string) => Promise<T>) => Promise<T>;
export const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const isId = (v: unknown): v is string => typeof v === 'string' && /^[1-9]\d*$/.test(v);
export const isUtc = (v: unknown): v is string => typeof v === 'string' && v.endsWith('Z') && Number.isFinite(Date.parse(v));
export function studentTransport(baseUrl: string, authorize: AuthorizedRequest, messages: Record<string, string>, send: typeof fetch = fetch, extraHeaders: Record<string, string> = {}) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash) throw Error('Trusted HTTPS is required.');
  return async function request<T>(path: string, method: string, parse: (value: unknown) => T, input?: object, operationId?: string, responseLimit = 2_000_000): Promise<T> {
    if (!/^\/[a-z0-9/-]+$/.test(path)) throw Error('Invalid API path.');
    return authorize(async token => {
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 35_000);
      try {
        const response = await send(base.origin + '/api' + path, { method, headers: { ...extraHeaders, Accept: 'application/json', 'X-LearnDO-Stress-Catalog': '2', Authorization: 'Bearer ' + token,
          ...(input ? { 'Content-Type': 'application/json' } : {}), ...(operationId ? { 'X-LearnDO-Operation-Id': operationId } : {}) }, body: input ? JSON.stringify(input) : undefined,
          cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal });
        const raw = await response.text(); if (raw.length > responseLimit) throw new AuthError('invalid_response', "That couldn't load. Refresh and try again.");
        let data: unknown; try { data = JSON.parse(raw); } catch { throw new AuthError('invalid_response', "That couldn't load. Refresh and try again."); }
        if (!response.ok) {
          const code = isObject(data) && typeof data.code === 'string' ? data.code : 'feature_unavailable';
          throw new AuthError(code, messages[code] ?? (response.status === 401 ? 'Your session ended. Please sign in again.' : "We couldn't confirm that change. Refresh before trying again."), response.status);
        }
        try { return parse(data); } catch { throw new AuthError('invalid_response', "That couldn't load. Refresh and try again."); }
      } catch (e) { if (e instanceof AuthError) throw e; throw new AuthError('network', "Couldn't connect. Check your Wi-Fi and try again."); }
      finally { clearTimeout(timer); }
    });
  };
}
