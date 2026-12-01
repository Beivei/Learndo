const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { load } = require('./helpers/load-typescript.cjs');
const src = name => path.resolve(__dirname, '../src/features/auth', name + '.ts');
const { createSession } = load(src('session'));
const { createAuthApi } = load(src('api'));
const { AuthError } = load(src('contracts'));
const { passwordError, emailError, codeError, remainingSeconds } = load(src('validation'));
const token = 'ld1_' + 'A'.repeat(43), user = { id: 71, email: 'student@example.invalid', fullName: 'Test Student', timeZoneId: 'Asia/Manila' };
function fixture(saved = null, overrides = {}) {
  let value = saved; const calls = [];
  const storage = { get: async () => value, set: async v => { calls.push('save'); value = v; }, remove: async () => { calls.push('remove'); value = null; }, ...overrides.storage };
  const api = { login: async () => ({ token, user }), me: async () => user, logout: async () => { calls.push('logout'); }, ...overrides.api };
  return { session: createSession(api, storage), calls, value: () => value };
}
function deferred() { let resolve; const promise = new Promise(r => resolve = r); return { promise, resolve }; }
test('new install has no fabricated identity or demo balance', async () => {
  const f = fixture(); assert.equal(await f.session.restore(), true);
  assert.deepEqual(f.session.getState(), { stage: 'signedOut', user: null, busy: false, error: null });
  assert.deepEqual(f.calls, []);
});
test('login confirms /me before securely saving and revealing account', async () => {
  const d = deferred(), f = fixture(null, { api: { me: () => d.promise } });
  const p = f.session.login(user.email, 'a private passphrase');
  await new Promise(r => setImmediate(r)); assert.equal(f.value(), null); assert.equal(f.session.getState().user, null);
  d.resolve(user); assert.equal(await p, true); assert.equal(f.value(), token); assert.equal(f.session.getState().user.id, 71);
  assert.equal(JSON.stringify(f.session.getState()).includes(token), false);
});
test('normal restart restores stored session only through server /me', async () => {
  const f = fixture(token); await f.session.restore(); assert.deepEqual(f.session.getState().user, user); assert.equal(f.value(), token);
});

test('picker foreground revalidation preserves the same screen but blocks requests until server confirmation', async () => {
  let warm = false; const wait = deferred(), f = fixture(token, { api: { me: () => warm ? wait.promise : Promise.resolve(user) } });
  await f.session.restore(); warm = true; const states = []; f.session.subscribe(s => states.push(s));
  const checking = f.session.restore(true); await new Promise(r => setImmediate(r));
  assert.equal(f.session.getState().stage, 'ready'); assert.equal(f.session.getState().user.id, user.id); assert.equal(f.session.getState().busy, true);
  let sent = false; await assert.rejects(f.session.request(async () => { sent = true; }), e => e.code === 'session_busy'); assert.equal(sent, false);
  wait.resolve(user); assert.equal(await checking, true); assert.ok(states.every(s => s.stage === 'ready' && s.user.id === user.id));
  assert.equal(f.session.getState().busy, false); assert.equal(f.value(), token);
});

test('warm foreground network/storage failures still hide identity and deny account actions', async () => {
  for (const kind of ['network', 'storage']) {
    let warm = false; const f = fixture(token, {
      api: { me: async () => { if (warm && kind === 'network') throw new AuthError('network', 'Offline'); return user; } },
      storage: { get: async () => { if (warm && kind === 'storage') throw Error('secure read failed'); return token; } },
    });
    await f.session.restore(); warm = true; assert.equal(await f.session.restore(true), false);
    assert.equal(f.session.getState().stage, 'unavailable'); assert.equal(f.session.getState().user, null);
    await assert.rejects(f.session.request(async () => true), e => e.code === 'session_busy');
  }
});

test('warm foreground revocation clears only the current credential and changed identity is never published', async () => {
  for (const kind of ['revoked', 'identity']) {
    let warm = false; const f = fixture(token, { api: { me: async () => {
      if (!warm) return user;
      if (kind === 'revoked') throw new AuthError('invalid_session', 'Expired', 401);
      return { ...user, id: 72 };
    } } });
    await f.session.restore(); const ids = []; f.session.subscribe(s => { if (s.user) ids.push(s.user.id); }); warm = true;
    await f.session.restore(true); assert.equal(f.session.getState().user, null); assert.ok(ids.every(id => id === user.id));
    assert.equal(f.session.getState().stage, kind === 'revoked' ? 'signedOut' : 'unavailable');
    assert.equal(f.value(), kind === 'revoked' ? null : token);
  }
});

test('a late warm refusal never clears a replaced credential', async () => {
  let warm = false, credential = token; const wait = deferred();
  const f = fixture(token, { storage: { get: async () => credential }, api: { me: () => warm ? wait.promise.then(() => { throw new AuthError('invalid_session', 'Expired', 401); }) : Promise.resolve(user) } });
  await f.session.restore(); warm = true; const checking = f.session.restore(true); await new Promise(r => setImmediate(r));
  credential = 'ld1_' + 'B'.repeat(43); wait.resolve(); await checking;
  assert.equal(f.calls.includes('remove'), false); assert.equal(f.session.getState().stage, 'unavailable'); assert.equal(f.session.getState().user, null);
});

test('a cold start still hides identity even when the warm option is requested', async () => {
  const wait = deferred(), f = fixture(token, { api: { me: () => wait.promise } });
  const checking = f.session.restore(true); await new Promise(r => setImmediate(r));
  assert.equal(f.session.getState().stage, 'loading'); assert.equal(f.session.getState().user, null);
  wait.resolve(user); await checking; assert.equal(f.session.getState().stage, 'ready');
});
test('expired or revoked session removes credential and account identity', async () => {
  const f = fixture(token, { api: { me: async () => { throw new AuthError('invalid_session', 'Sign in', 401); } } });
  await f.session.restore(); assert.equal(f.value(), null); assert.equal(f.session.getState().stage, 'signedOut'); assert.equal(f.session.getState().user, null);
});
test('offline restore hides account and retains credential for a retry', async () => {
  const f = fixture(token, { api: { me: async () => { throw new AuthError('network', 'Offline'); } } });
  assert.equal(await f.session.restore(), false); assert.equal(f.value(), token); assert.equal(f.session.getState().stage, 'unavailable'); assert.equal(f.session.getState().user, null);
});
test('logout revokes remotely before deleting local credential', async () => {
  const f = fixture(token); await f.session.restore(); await f.session.logout();
  assert.deepEqual(f.calls, ['logout', 'remove']); assert.equal(f.value(), null); assert.equal(f.session.getState().stage, 'signedOut');
});
test('offline logout never falsely claims server revocation', async () => {
  const f = fixture(token, { api: { logout: async () => { throw new Error('private untrusted payload'); } } });
  await f.session.restore(); assert.equal(await f.session.logout(), false);
  assert.equal(f.value(), token); assert.equal(f.session.getState().stage, 'ready'); assert.equal(f.session.getState().error.includes('private'), false);
});
test('already revoked token can finish local logout', async () => {
  const f = fixture(token, { api: { logout: async () => { throw new AuthError('invalid_session', 'Expired', 401); } } });
  await f.session.logout(); assert.equal(f.value(), null); assert.equal(f.session.getState().stage, 'signedOut');
});
test('failed secure save revokes issued token and never signs user in', async () => {
  const f = fixture(null, { storage: { set: async () => { throw new Error('native secure store unavailable'); } } });
  assert.equal(await f.session.login(user.email, 'private'), false); assert.deepEqual(f.calls, ['logout']); assert.equal(f.session.getState().user, null);
});
test('native secure read failure is fail closed and retryable', async () => {
  const f = fixture(null, { storage: { get: async () => { throw new Error('native failure'); } } });
  await f.session.restore(); assert.equal(f.session.getState().stage, 'unavailable'); assert.equal(f.session.getState().user, null);
});
test('native secure removal failure hides account and does not declare logout complete', async () => {
  const f = fixture(token, { storage: { remove: async () => { throw new Error('native failure'); } } });
  await f.session.restore(); assert.equal(await f.session.logout(), false); assert.equal(f.session.getState().stage, 'unavailable'); assert.equal(f.session.getState().user, null);
});
test('malformed stored credentials are cleared without authenticating', async () => {
  let calls = 0; const f = fixture('not a token', { api: { me: async () => { calls++; return user; } } });
  await f.session.restore(); assert.equal(calls, 0); assert.equal(f.value(), null);
});
test('simultaneous taps cannot create overlapping session operations', async () => {
  const d = deferred(); let calls = 0;
  const f = fixture(null, { api: { login: async () => { calls++; return d.promise; } } });
  const first = f.session.login('one@example.invalid', 'private');
  assert.equal(await f.session.login('two@example.invalid', 'private'), false); assert.equal(await f.session.restore(), false);
  d.resolve({ token, user }); await first; assert.equal(calls, 1); assert.equal(f.session.getState().user.id, 71);
});
test('identity mismatch between login and /me is refused and revoked', async () => {
  const f = fixture(null, { api: { me: async () => ({ ...user, id: 72 }) } });
  assert.equal(await f.session.login('one@example.invalid', 'private'), false); assert.equal(f.value(), null); assert.deepEqual(f.calls, ['logout']);
});
test('two separate sessions never share account identity', async () => {
  const a = fixture(token), b = fixture(token, { api: { me: async () => ({ ...user, id: 72, email: 'second@example.invalid' }) } });
  await Promise.all([a.session.restore(), b.session.restore()]); await a.session.logout();
  assert.equal(a.session.getState().user, null); assert.equal(b.session.getState().user.id, 72);
});
test('password length counts Unicode code points after NFC, preserving spaces', () => {
  assert.equal(passwordError('😀'.repeat(15)), null); assert.equal(passwordError('a'.repeat(128)), null);
  assert.ok(passwordError('a'.repeat(129))); assert.ok(passwordError('a'.repeat(14)));
  assert.equal(passwordError('é'.repeat(15)), passwordError('e\u0301'.repeat(15)));
  assert.equal(passwordError(' a long passphrase '), null); assert.ok(passwordError('\ud800'.repeat(15)));
});
test('email and code validation and resend clock boundaries', () => {
  assert.equal(emailError('student+tag@example.com'), null); assert.ok(emailError(' student@example.com'));
  assert.ok(emailError('a@éxample.com')); assert.equal(codeError('012345'), null); assert.ok(codeError('12345'));
  assert.equal(remainingSeconds(1000, 999), 1); assert.equal(remainingSeconds(1000, 1000), 0); assert.equal(remainingSeconds(1000, 1001), 0);
});
function response(data, status = 200, headers = {}) { return new Response(data === null ? null : JSON.stringify(data), { status, headers }); }
test('API rejects insecure origins and embedded credentials', () => {
  for (const url of ['http://192.168.0.2:7443', 'https://test-user:fixture-only@example.com', 'https://example.com/path']) assert.throws(() => createAuthApi(url));
});
test('typed login and /me use HTTPS contracts without putting secrets in URL', async () => {
  const calls = [], api = createAuthApi('https://example.invalid', async (url, options) => {
    calls.push([url, options]); return url.endsWith('/login') ? response({ token, user, idleExpiresAt: '2026-11-05T00:00:00Z', absoluteExpiresAt: '2026-11-11T00:00:00Z' }) : response(user);
  });
  const login = await api.login(user.email, 'private passphrase'); await api.me(login.token);
  assert.equal(calls[0][0], 'https://example.invalid/api/auth/login'); assert.equal(calls[0][0].includes('private'), false);
  assert.equal(calls[0][1].credentials, 'omit'); assert.equal(calls[0][1].redirect, 'error');
  assert.equal(calls[1][1].headers.Authorization, 'Bearer ' + token); assert.equal(calls[1][1].body, undefined);
});
test('API never surfaces untrusted server messages or native exceptions', async () => {
  for (const send of [async () => response({ code: 'unknown_code', message: 'PRIVATE-CODE-123456' }, 503), async () => { throw new Error('PRIVATE-TOKEN'); }]) {
    const api = createAuthApi('https://example.invalid', send);
    await assert.rejects(api.forgot(user.email), e => e instanceof AuthError && !e.message.includes('PRIVATE'));
  }
});
test('all code actions preserve receipt and generation, reset includes confirmation', async () => {
  const calls = [], receipt = { requestToken: token, generation: 2, expiresInSeconds: 600 };
  const api = createAuthApi('https://example.invalid', async (url, options) => { calls.push([url, JSON.parse(options.body)]); return response(url.endsWith('/reset-verified') ? { result: 'password_reset' } : receipt); });
  await api.register(user.fullName, user.email, 'private'); await api.forgot(user.email);
  const request = { email: user.email, requestToken: token, generation: 2 };
  await api.resend(request, false); await api.resend(request, true);
  await api.resetVerified({ ...request, recoveryToken: 'fixture-ticket', newPassword: 'new private', confirmNewPassword: 'new private' });
  assert.ok(calls[2][0].endsWith('/register/resend')); assert.ok(calls[3][0].endsWith('/password/resend'));
  assert.equal(calls[4][1].confirmNewPassword, 'new private'); assert.equal(calls[4][1].generation, 2);
});
test('resend rate-limit metadata is bounded and available for countdown', async () => {
  const api = createAuthApi('https://example.invalid', async () => response({ code: 'too_many_requests' }, 429, { 'Retry-After': '60' }));
  await assert.rejects(api.resend({ email: user.email, requestToken: token, generation: 1 }, false), e => e.retryAfter === 60 && e.status === 429);
});
test('malformed success responses never create a signed-in user or challenge', async () => {
  const api = createAuthApi('https://example.invalid', async () => response({ token: 'bad', requestToken: 'bad', user }));
  await assert.rejects(api.login(user.email, 'private')); await assert.rejects(api.forgot(user.email));
});
test('204 logout does not require a JSON body', async () => {
  const api = createAuthApi('https://example.invalid', async () => response(null, 204)); await api.logout(token);
});
test('build selection preserves original Expo Go config and separate account storage', () => {
  const config = require('../app.config.cjs'), old = process.env.LEARNDO_AUTH_BUILD;
  try { delete process.env.LEARNDO_AUTH_BUILD; assert.deepEqual(config(), require('../app.json').expo);
    process.env.LEARNDO_AUTH_BUILD = '1'; const native = config(); assert.equal(native.android.package, 'com.learndo.studentdemo'); assert.equal(native.android.allowBackup, false);
    assert.equal(native.extra.studentAuthenticationBuild, true); assert.ok(native.plugins.includes('expo-secure-store'));
  } finally { if (old === undefined) delete process.env.LEARNDO_AUTH_BUILD; else process.env.LEARNDO_AUTH_BUILD = old; }
});
test('account navigation excludes every demo route and never mounts demo storage providers', () => {
  const root = fs.readFileSync(path.resolve(__dirname, '../src/app/_layout.tsx'), 'utf8');
  const branch = root.slice(root.indexOf('if (studentBuild)'), root.indexOf('return ('));
  assert.ok(branch.includes('AuthProvider')); for (const name of ['ShopProvider', 'FocusProvider', 'PreferencesProvider']) assert.equal(branch.includes(name), false);
  const nav = fs.readFileSync(path.resolve(__dirname, '../src/features/auth/navigation.tsx'), 'utf8');
  for (const name of ['(tabs)', 'groups', 'profile', 'settings', 'focus', 'badges']) assert.ok(nav.includes("'" + name + "'"));
  assert.ok(nav.includes('guard={false}')); assert.ok(nav.includes("state.stage === 'ready'"));
});
test('return from Gmail does not reset signed-out code screen', () => {
  const provider = fs.readFileSync(path.resolve(__dirname, '../src/features/auth/provider.tsx'), 'utf8');
  assert.ok(provider.includes("session.getState().stage !== 'signedOut'"));
});
test('auth source has no AsyncStorage imports, console payload logs, or demo wallet imports', () => {
  for (const file of fs.readdirSync(path.resolve(__dirname, '../src/features/auth'))) {
    const source = fs.readFileSync(path.resolve(__dirname, '../src/features/auth', file), 'utf8');
    assert.equal(/from ['"].*(?:async-storage|demo-storage|shop\/repository)/.test(source), false, file);
    assert.equal(/console\.(?:log|warn|error)/.test(source), false, file);
  }
});
