import { AuthError, isSessionToken } from './contracts';
import type { AccountProfile, AuthApi, CodeReceipt, LoginResponse, RecoveryGrantReceipt } from './contracts';

const errors: Record<string, string> = {
  invalid_email: 'Enter a valid email address without surrounding spaces.', invalid_name: 'Enter your full name (up to 150 characters).',
  invalid_code: 'The code or request is invalid, expired, or already used. Try again or request a new code.',
  invalid_recovery: 'This recovery request is unavailable. Restart password recovery.',
  recovery_expired: 'This password reset request has expired. Restart password recovery.',
  invalid_login: 'The email or password is incorrect, or your email has not been verified.',
  invalid_session: 'Your session ended. Please sign in again.',
  password_confirmation: 'The passwords do not match.',
  password_rejected: 'Choose a 15–128 character passphrase that is not common or compromised. If screening is unavailable, try again shortly.',
  authentication_unavailable: 'LearnDO could not complete this action. Check your connection and try again.',
  email_unavailable: 'Email delivery is unavailable. Please try again shortly.',
  resend_cooldown: 'Please wait before requesting another code.', too_many_requests: 'Too many attempts. Please wait and try again.',
};
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function profile(v: unknown): AccountProfile {
  if (!record(v) || !Number.isSafeInteger(v.id) || (v.id as number) < 1 || typeof v.email !== 'string'
    || typeof v.fullName !== 'string' || typeof v.timeZoneId !== 'string') throw invalidResponse();
  return { id: v.id as number, email: v.email, fullName: v.fullName, timeZoneId: v.timeZoneId };
}
function invalidResponse() { return new AuthError('invalid_response', 'LearnDO returned an unexpected response. Please try again.'); }
function receipt(v: unknown): CodeReceipt {
  if (!record(v) || !isSessionToken(v.requestToken) || !Number.isSafeInteger(v.generation) || (v.generation as number) < 1
    || v.expiresInSeconds !== 600) throw invalidResponse();
  return { requestToken: v.requestToken, generation: v.generation as number, expiresInSeconds: 600,
    message: 'If this address is eligible, a code has been sent. Check your inbox and Spam folder.' };
}
function recoveryUtc(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?(?:Z|\+00:00)$/.test(v) || !Number.isFinite(Date.parse(v))) return false;
  return new Date(v).toISOString().slice(0, 19) === v.slice(0, 19);
}
function recoveryGrant(v: unknown): RecoveryGrantReceipt {
  if (!record(v) || typeof v.recoveryToken !== 'string' || !/^ldr1_[A-Za-z0-9_-]{110,152}$/.test(v.recoveryToken)
    || !recoveryUtc(v.serverNow)
    || !recoveryUtc(v.expiresAt)
    || Date.parse(v.expiresAt) <= Date.parse(v.serverNow) || Date.parse(v.expiresAt) - Date.parse(v.serverNow) > 300_000) throw invalidResponse();
  return { recoveryToken: v.recoveryToken, serverNow: v.serverNow, expiresAt: v.expiresAt };
}
export function createAuthApi(baseUrl: string, send: typeof fetch = fetch): AuthApi {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash)
    throw new AuthError('unsafe_endpoint', 'A trusted HTTPS backend is required.');
  async function request(path: string, body?: object, token?: string): Promise<unknown> {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 35_000);
    try {
      const response = await send(base.origin + '/api/auth/' + path, { method: body === undefined ? 'GET' : 'POST',
        headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal, credentials: 'omit', cache: 'no-store', redirect: 'error' });
      const text = await response.text(); if (text.length > 65_536) throw invalidResponse();
      let data: unknown = null; try { data = text ? JSON.parse(text) : null; } catch { throw invalidResponse(); }
      if (!response.ok) {
        const code = record(data) && typeof data.code === 'string' ? data.code : response.status === 429 ? 'too_many_requests' : 'authentication_unavailable';
        const seconds = Number(response.headers.get('Retry-After'));
        throw new AuthError(code, errors[code] ?? 'The action could not be completed. Please try again.', response.status,
          Number.isFinite(seconds) ? Math.max(0, Math.min(3600, Math.ceil(seconds))) : 0);
      }
      return data;
    } catch (e) {
      if (e instanceof AuthError) throw e;
      throw new AuthError('network', 'Cannot reach LearnDO securely. Check Wi-Fi and that the backend is running, then try again.');
    } finally { clearTimeout(timer); }
  }
  return {
    register: async (fullName, email, password) => receipt(await request('register', { fullName, email, password })),
    verify: async value => profile(await request('register/verify', value)),
    resend: async (value, recovery) => receipt(await request(recovery ? 'password/resend' : 'register/resend', value)),
    forgot: async email => receipt(await request('password/forgot', { email })),
    verifyRecovery: async value => recoveryGrant(await request('password/verify', value)),
    resetVerified: async value => { const v = await request('password/reset-verified', value); if (!record(v) || v.result !== 'password_reset') throw invalidResponse(); },
    login: async (email, password) => {
      const v = await request('login', { email, password });
      if (!record(v) || !isSessionToken(v.token) || typeof v.idleExpiresAt !== 'string' || !Number.isFinite(Date.parse(v.idleExpiresAt))
        || typeof v.absoluteExpiresAt !== 'string' || !Number.isFinite(Date.parse(v.absoluteExpiresAt))) throw invalidResponse();
      return { token: v.token, idleExpiresAt: v.idleExpiresAt, absoluteExpiresAt: v.absoluteExpiresAt, user: profile(v.user) } satisfies LoginResponse;
    },
    me: async token => profile(await request('me', undefined, token)),
    logout: async token => { await request('logout', {}, token); },
  };
}
