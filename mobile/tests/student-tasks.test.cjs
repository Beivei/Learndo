const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const { createStudentTasksApi, parseWorkspace } = load(path.resolve(__dirname, '../src/features/student-tasks/api.ts'));
const { createSession } = load(path.resolve(__dirname, '../src/features/auth/session.ts'));
const { AuthError } = load(path.resolve(__dirname, '../src/features/auth/contracts.ts'));
const token = 'ld1_' + 'A'.repeat(43), user = { id: 71, email: 'student@example.invalid', fullName: 'Test Student', timeZoneId: 'Asia/Manila' };
const task = { id: '123', title: 'Server assignment', description: null, subjectCode: 'OOP', subjectName: null, priority: 'normal', status: 'pending',
  timeZone: 'Asia/Manila', dueAt: '2026-11-06T15:59:00Z', dueTimeIsDefault: true, originalDueAt: '2026-11-06T15:59:00Z', originalDueWeekStart: '2026-11-02',
  completedAt: null, deletedAt: null, createdAt: '2026-11-04T12:00:00Z', updatedAt: '2026-11-04T12:00:00Z' };
const workspace = (tasks = [task]) => ({ tasks, pointsBalance: 20, taskPointsThisPeriod: 20, rewardDate: '2026-11-04', serverNow: '2026-11-04T12:00:00Z', notice: null });
const input = { title: 'My task', description: '', subjectCode: '', subjectName: '', dueDate: '2026-11-06', dueTime: null, priority: 'normal', status: 'pending' };
function response(data, status = 200) { return { ok: status === 200, status, text: async () => JSON.stringify(data) }; }
test('student API reads the real server workspace with an authenticated HTTPS request', async () => {
  let sent;
  const api = createStudentTasksApi('https://192.168.0.3:7443', action => action(token), async (url, options) => { sent = { url, options }; return response(workspace()); });
  assert.equal((await api.list()).tasks[0].title, 'Server assignment');
  assert.equal(sent.url, 'https://192.168.0.3:7443/api/tasks'); assert.equal(sent.options.headers.Authorization, 'Bearer ' + token);
  assert.equal(sent.options.cache, 'no-store'); assert.equal(sent.options.redirect, 'error');
});
test('task writes send fields and task ID but no chosen account owner', async () => {
  const calls = [];
  const api = createStudentTasksApi('https://example.invalid', action => action(token), async (url, options) => { calls.push({ url, options }); return response(workspace()); });
  await api.create(input); await api.update('123', input); await api.complete('123', true); await api.remove('123');
  assert.deepEqual(calls.map(c => c.options.method), ['POST', 'PUT', 'POST', 'DELETE']);
  assert.deepEqual(JSON.parse(calls[0].options.body), input); assert.equal('userId' in JSON.parse(calls[0].options.body), false);
  assert.deepEqual(JSON.parse(calls[2].options.body), { completed: true }); assert.equal(calls[3].options.body, undefined);
  assert.throws(() => api.update('../someone-else', input));
});
test('student API refuses unsafe connection configuration', () => {
  for (const endpoint of ['http://192.168.0.3:7443', 'https://test-user:fixture-only@example.invalid', 'https://example.invalid/path'])
    assert.throws(() => createStudentTasksApi(endpoint, () => {}));
});
for (const [name, broken] of [
  ['duplicate IDs', () => workspace([task, task])], ['deleted record', () => workspace([{ ...task, deletedAt: '2026-11-04T12:00:00Z' }])],
  ['invalid status', () => workspace([{ ...task, status: 'imaginary' }])], ['invalid due time', () => workspace([{ ...task, dueAt: 'today' }])],
  ['fabricated balance', () => ({ ...workspace(), pointsBalance: '6000' })], ['impossible cap', () => ({ ...workspace(), taskPointsThisPeriod: 201 })],
]) test('student workspace rejects ' + name, () => assert.throws(() => parseWorkspace(broken())));
test('transport failure does not invent a successful task write', async () => {
  const api = createStudentTasksApi('https://example.invalid', action => action(token), async () => { throw Error('sensitive transport internals'); });
  await assert.rejects(api.create(input), e => e.code === 'network' && !e.message.includes('sensitive'));
});
test('cross-account or missing task is a safe not-available response', async () => {
  const api = createStudentTasksApi('https://example.invalid', action => action(token), async () => response({ code: 'task_unavailable', message: 'not trusted' }, 404));
  await assert.rejects(api.remove('123'), e => e.status === 404 && !e.message.includes('not trusted'));
});
function sessionFixture() {
  let stored = token;
  const state = { user, token };
  const storage = { get: async () => stored, set: async value => { stored = value; }, remove: async () => { stored = null; } };
  const api = { login: async () => ({ token: state.token, user: state.user }), me: async () => state.user, logout: async () => {} };
  return { session: createSession(api, storage), stored: () => stored, state };
}
test('expired Tasks request clears the account and secure credential', async () => {
  const f = sessionFixture(); await f.session.restore();
  await assert.rejects(f.session.request(async () => { throw new AuthError('invalid_session', 'Sign in', 401); }));
  assert.equal(f.session.getState().stage, 'signedOut'); assert.equal(f.stored(), null);
});
test('offline Tasks request hides account and retains its credential for Retry', async () => {
  const f = sessionFixture(); await f.session.restore();
  await assert.rejects(f.session.request(async () => { throw new AuthError('network', 'Offline'); }));
  assert.equal(f.session.getState().stage, 'unavailable'); assert.equal(f.session.getState().user, null); assert.equal(f.stored(), token);
  await f.session.restore(); assert.equal(f.session.getState().stage, 'ready');
});
test('late data from a previous account cannot replace the next account or clear its credential', async () => {
  const f = sessionFixture(); await f.session.restore();
  let finish; const pending = f.session.request(() => new Promise(resolve => { finish = resolve; }));
  await new Promise(resolve => setImmediate(resolve)); await f.session.logout();
  f.state.user = { ...user, id: 72 }; f.state.token = 'ld1_' + 'B'.repeat(43); await f.session.login('second@example.invalid', 'not logged');
  finish(workspace()); await assert.rejects(pending, /account changed/);
  assert.equal(f.session.getState().user.id, 72); assert.equal(f.stored(), f.state.token);
});
test('Tasks request while signed out sends no credential or data request', async () => {
  const f = sessionFixture(); await f.session.restore(); await f.session.logout(); let called = false;
  await assert.rejects(f.session.request(async () => { called = true; })); assert.equal(called, false);
});
test('unavailable secure storage sends no task request and hides the account', async () => {
  let broken = false, sent = false;
  const session = createSession({ me: async () => user }, { get: async () => { if (broken) throw Error('private native detail'); return token; }, set: async () => {}, remove: async () => {} });
  await session.restore(); broken = true;
  await assert.rejects(session.request(async () => { sent = true; }), error => error.code === 'storage' && !error.message.includes('private native'));
  assert.equal(sent, false); assert.equal(session.getState().stage, 'unavailable'); assert.equal(session.getState().user, null);
});

const { React, native, createRenderer, renderToStaticMarkup } = require('./helpers/render-ui.cjs');
function renderHome(data) {
  const folder = path.resolve(__dirname, '../src/features');
  const renderer = createRenderer({ files: {
    [path.join(folder, 'student-focus/home-entry.tsx')]: { StudentFocusEntry: () => null },
    [path.join(folder, 'student-mood/mood-panel.tsx')]: { StudentMoodPanel: () => null },
    [path.join(folder, 'student-features/provider.tsx')]: { useStudentFeatures: () => ({ schedule: { data: { classes: [], timeZone: 'Asia/Manila' }, busy: false, error: null, refresh() {} } }) },
    [path.join(folder, 'student-tasks/use-home-profile.ts')]: { useHomeProfile: () => ({ data: null, busy: false, error: null, refresh() {} }) },
    [path.join(folder, 'student-tasks/provider.tsx')]: { useStudentWorkspace: () => ({ data, busy: false, error: null, refresh() {} }) },
    [path.join(folder, 'student-tasks/use-minute.ts')]: { useMinute: () => new Date('2026-11-04T12:00:00Z') },
    [path.join(folder, 'auth/provider.tsx')]: { useAuth: () => ({ state: { user } }) },
  }, modules: { 'react-native': { ...native, RefreshControl: () => null }, 'expo-router': { useRouter: () => ({ push() {}, navigate() {} }), useFocusEffect() {} },
    'react-native-safe-area-context': { SafeAreaView: native.View }, 'expo-status-bar': { StatusBar: () => null } } });
  const { StudentHomeScreen } = renderer.loadComponent(path.join(folder, 'student-tasks/home-screen.tsx'));
  return renderToStaticMarkup(React.createElement(StudentHomeScreen));
}
test('rendered student Home displays actual supplied server task and ledger balance', () => {
  const html = renderHome(workspace());
  assert.ok(html.includes('Server assignment')); assert.ok(html.includes('20 points')); assert.doesNotMatch(html,/Task rewards and current period/);
  assert.ok(html.includes('Welcome back, Test Student!')); assert.ok(html.includes('Open your profile'));
  assert.equal(html.includes('Demo Points'), false); assert.equal(html.includes('6000'), false);
});
test('empty real account Home keeps Tasks access without sample work', () => {
  const html = renderHome({ ...workspace([]), pointsBalance: 0, taskPointsThisPeriod: 0 });
  assert.ok(html.includes('No upcoming tasks')); assert.ok(html.includes('View all tasks')); assert.equal(html.includes('Add a task'), false); assert.equal(html.includes('Server assignment'), false);
});
