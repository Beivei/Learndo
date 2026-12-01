const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const root = path.resolve(__dirname, '../src');
const { createStudentFeaturesApi, parseSchedule, parseShop } = load(path.join(root, 'features/student-features/api.ts'));
const { createRemoteStore } = load(path.join(root, 'features/student-features/remote-store.ts'));
const { ScheduleConflictError } = load(path.join(root, 'features/schedule/conflict.ts'));
const { createSession } = load(path.join(root, 'features/auth/session.ts'));
const { AuthError } = load(path.join(root, 'features/auth/contracts.ts'));
const meeting = { id: '42', courseCode: 'OOP', courseName: 'Programming', professorName: null, dayOfWeek: 1, startTime: '08:00', endTime: '09:00', room: null, source: 'manual', createdAt: '2026-11-04T12:00:00Z' };
const schedule = () => ({ classes: [meeting], timeZone: 'Asia/Manila' });
const input = { courseCode: 'OOP', courseName: 'Programming', professorName: '', dayOfWeek: 1, startTime: '08:00', endTime: '09:00', room: '' };
const item = { id: '5', code: 'sound_bubble_pop', name: 'Bubble Pop', description: null, kind: 'sound', price: 100, isDefault: false, isActive: true, owned: false, equipped: false };
const shop = () => ({ items: [item], balance: 20, equippedTheme: null, equippedSound: null, soundEffectsEnabled: true });
const response = (value, status = 200) => ({ status, ok: status === 200, text: async () => JSON.stringify(value) });
const api = (send) => createStudentFeaturesApi('https://example.invalid', action => action('private-test-token'), send);

test('Schedule API uses authenticated HTTPS and sends fields, exact acknowledgment and record ID only', async () => {
  const calls = []; const a = api(async (url, options) => { calls.push({ url, options }); return response(schedule()); });
  await a.schedule.list(); await a.schedule.create(input); await a.schedule.update('42', input, 'A'.repeat(64)); await a.schedule.remove('42');
  assert.deepEqual(calls.map(c => c.options.method), ['GET', 'POST', 'PUT', 'DELETE']);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer private-test-token');
  assert.equal(calls[0].options.cache, 'no-store'); assert.equal(calls[0].options.redirect, 'error');
  assert.equal(JSON.parse(calls[2].options.body).acceptedConflicts, 'A'.repeat(64));
  assert.equal('userId' in JSON.parse(calls[1].options.body), false);
  assert.throws(() => a.schedule.remove('../42'));
});
test('Shop requests never send a price, balance or user ID', async () => {
  const calls = []; const a = api(async (url, options) => { calls.push({ url, options }); return response(shop()); });
  await a.shop.list(); await a.shop.purchase('5'); await a.shop.equip('sound', '5'); await a.shop.equip('theme', null); await a.shop.setSoundEffects(false);
  assert.equal(calls[1].options.body, undefined); assert.deepEqual(JSON.parse(calls[2].options.body), { kind: 'sound', itemId: 5 });
  assert.deepEqual(JSON.parse(calls[3].options.body), { kind: 'theme', itemId: null });
  assert.deepEqual(JSON.parse(calls[4].options.body), { enabled: false });
  assert.throws(() => a.shop.purchase('0')); assert.throws(() => a.shop.equip('theme', 'not-an-id'));
});
test('Shop uses server prices and actual wallet rather than the demo seed or client catalog price', () => {
  const s = parseShop({ ...shop(), items: [{ ...item, price: 1234 }] }); assert.equal(s.balance, 20); assert.equal(s.items[0].price, 1234);
});
test('Schedule preserves COR and repeated subject meeting identities', () => {
  const s = parseSchedule({ ...schedule(), classes: [meeting, { ...meeting, id: '43', source: 'cor', dayOfWeek: 6 }] });
  assert.equal(s.classes.length, 2); assert.equal(s.classes[1].source, 'cor');
});
for (const [name, value] of [
  ['Sunday', { ...meeting, dayOfWeek: 0 }], ['impossible time', { ...meeting, startTime: '24:00' }],
  ['reversed time', { ...meeting, endTime: '07:00' }], ['missing name', { ...meeting, courseName: '' }],
]) test('Schedule response refuses ' + name, () => assert.throws(() => parseSchedule({ ...schedule(), classes: [value] })));
test('Schedule response rejects duplicate IDs and invalid timezone', () => {
  assert.throws(() => parseSchedule({ ...schedule(), classes: [meeting, meeting] })); assert.throws(() => parseSchedule({ ...schedule(), timeZone: 'invalid/zone' }));
});
for (const [name, mutate] of [
  ['negative balance', () => ({ ...shop(), balance: -1 })], ['fabricated string balance', () => ({ ...shop(), balance: '6000' })],
  ['negative price', () => ({ ...shop(), items: [{ ...item, price: -1 }] })], ['unowned equipment', () => ({ ...shop(), items: [{ ...item, equipped: true }] })],
  ['wrong equipment type', () => ({ ...shop(), equippedTheme: 'sound_bubble_pop' })], ['duplicate inventory IDs', () => ({ ...shop(), items: [item, item] })],
]) test('Shop response refuses ' + name, () => assert.throws(() => parseShop(mutate())));
test('server overlap response reaches the actual class form conflict model', async () => {
  const a = api(async () => response({ code: 'class_overlap', conflicts: [meeting], reviewToken: 'B'.repeat(64) }, 409));
  await assert.rejects(a.schedule.create(input), e => e instanceof ScheduleConflictError && e.conflicts[0].id === '42' && e.reviewToken === 'B'.repeat(64));
});
test('insufficient points is a clear refusal, never a successful local purchase', async () => {
  const a = api(async () => response({ code: 'insufficient_points', message: 'untrusted text' }, 409));
  await assert.rejects(a.shop.purchase('5'), e => e.status === 409 && e.message.includes('No points were spent') && !e.message.includes('untrusted'));
});
test('transport errors reveal no internal values and never fabricate saved features', async () => {
  const a = api(async () => { throw Error('private native details'); });
  await assert.rejects(a.schedule.list(), e => e.code === 'network' && !e.message.includes('private'));
  await assert.rejects(a.shop.purchase('5'), e => e.code === 'network');
});
test('unsafe endpoints are refused', () => {
  for (const url of ['http://example.invalid', 'https://test-user:fixture-only@example.invalid', 'https://example.invalid/subpath'])
    assert.throws(() => createStudentFeaturesApi(url, () => {}));
});
test('remote store allows one mutation at a time and only publishes the confirmed server result', async () => {
  const s = createRemoteStore({ list: async () => shop() }); await s.refresh(); let finish, calls = 0;
  const pending = s.change(() => { calls++; return new Promise(resolve => { finish = resolve; }); });
  assert.equal(await s.change(async () => { calls++; return shop(); }), false); assert.equal(calls, 1); assert.equal(s.getState().data.balance, 20);
  finish({ ...shop(), balance: 0 }); assert.equal(await pending, true); assert.equal(s.getState().data.balance, 0);
});
test('late previous-account responses are discarded after provider disposal', async () => {
  let finish; const s = createRemoteStore({ list: () => new Promise(resolve => { finish = resolve; }) });
  const pending = s.refresh(); s.dispose(); finish(shop()); await pending; assert.equal(s.getState().data, null);
});
test('uncertain purchase failure requires a fresh read before retry and does not alter inventory', async () => {
  const s = createRemoteStore({ list: async () => shop() }); await s.refresh();
  await assert.rejects(s.change(async () => { throw Error('Refresh before retry'); })); assert.equal(s.getState().data, null);
  assert.equal(await s.change(async () => shop()), false); await s.refresh(); assert.equal(s.getState().data.balance, 20); assert.equal(s.getState().data.items[0].owned, false);
});
test('expected overlap refusal preserves the schedule for explicit review', async () => {
  const s = createRemoteStore({ list: async () => schedule() }); await s.refresh();
  await assert.rejects(s.change(async () => { throw new ScheduleConflictError([meeting], 'A'.repeat(64)); }));
  assert.equal(s.getState().data.classes.length, 1); assert.equal(s.getState().busy, false); assert.equal(s.getState().error, null);
});
test('failed refresh hides stale classes rather than displaying a successful empty or demo schedule', async () => {
  let fail = false; const s = createRemoteStore({ list: async () => { if (fail) throw Error('Offline'); return schedule(); } });
  await s.refresh(); fail = true; await s.refresh(); assert.equal(s.getState().data, null); assert.equal(s.getState().error, 'Offline');
});
for (const feature of ['schedule', 'shop']) test(feature + ' uses current session expiry and offline/retry protection', async () => {
  let stored = 'ld1_' + 'A'.repeat(43); const user = { id: 71, email: 'student@example.invalid', fullName: 'Fixture', timeZoneId: 'Asia/Manila' };
  const session = createSession({ me: async () => user }, { get: async () => stored, set: async v => { stored = v; }, remove: async () => { stored = null; } });
  await session.restore(); let offline = true;
  const a = createStudentFeaturesApi('https://example.invalid', session.request, async () => { if (offline) throw Error('offline'); return response(feature === 'shop' ? shop() : schedule()); });
  await assert.rejects(a[feature].list()); assert.equal(session.getState().stage, 'unavailable'); assert.ok(stored);
  offline = false; await session.restore(); await a[feature].list();
  const expired = createStudentFeaturesApi('https://example.invalid', session.request, async () => response({ code: 'invalid_session' }, 401));
  await assert.rejects(expired[feature].list(), e => e instanceof AuthError && e.status === 401); assert.equal(stored, null);
});

const { React, native, createRenderer, renderToStaticMarkup } = require('./helpers/render-ui.cjs');
function renderer(data = shop()) {
  return createRenderer({ files: {
    [path.join(root, 'features/student-features/provider.tsx')]: { useStudentFeatures: () => ({ shop: { data, refresh() {} }, schedule: { data: schedule(), refresh() {} } }) },
    [path.join(root, 'features/shop/audio-player-provider.tsx')]: { useCompletionAudio: () => ({ preview() {}, stop() {}, error: null }) },
    [path.join(root, 'features/schedule/class-form.tsx')]: { ClassForm: () => null },
    [path.join(root, 'features/schedule/use-personal-schedule.ts')]: { usePersonalSchedule: () => ({subjects:[], pending:null, blocked:false, error:null, refresh(){}}) },
    [path.join(root, 'features/auth/provider.tsx')]: { useAuth: () => ({ state: { user: { timeZoneId: 'Asia/Manila' } } }) },
  }, modules: { 'expo-router': { useFocusEffect() {}, useLocalSearchParams: () => ({ category: 'sounds' }), useRouter: () => ({ push() {} }) },
    'react-native': { ...native, Switch: () => null }, 'expo-status-bar': { StatusBar: () => null },
    'react-native-safe-area-context': { SafeAreaView: native.View } } });
}
test('rendered real Shop shows the actual wallet, quoted price and free sound preview without a card purchase action', () => {
  const r = renderer(), { StudentShopScreen } = r.loadComponent(path.join(root, 'features/student-features/shop-screen.tsx'));
  const html = renderToStaticMarkup(React.createElement(StudentShopScreen));
  assert.ok(html.includes('20 points')); assert.ok(html.includes('100 pts')); assert.ok(html.includes('Preview Bubble Pop'));
  assert.ok(html.includes('product details')); assert.equal(html.includes('Buy for'), false); assert.equal(html.includes('6,000'), false); assert.equal(html.includes('Demo Points'), false);
});
test('rendered real Schedule exposes the compact foundation and accessible day navigation', () => {
  const r = renderer(), { StudentScheduleScreen } = r.loadComponent(path.join(root, 'features/student-features/schedule-screen.tsx'));
  const html = renderToStaticMarkup(React.createElement(StudentScheduleScreen));
  for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) assert.ok(html.includes(day));
  assert.ok(html.includes('Schedule')); assert.ok(html.includes('List view')); assert.ok(html.includes('Add class')); assert.equal(html.includes('Open your profile'), false); assert.equal(html.includes('COR scanning'), false); assert.equal(html.includes('Demo schedule'), false);
});
test('actual signed-in tab layout renders exactly Home, Tasks, Schedule, Shop in order', () => {
  const Tabs = ({ children }) => React.createElement('nav', null, children);
  Tabs.Screen = ({ name, options }) => React.createElement('span', { 'data-route': name }, options.title);
  const r = createRenderer({ modules: { 'expo-router': { Tabs }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 24 }) } } });
  const Layout = r.loadComponent(path.join(root, 'app/(student)/_layout.tsx')).default;
  const html = renderToStaticMarkup(React.createElement(Layout));
  assert.deepEqual([...html.matchAll(/data-route="([^"]+)">([^<]+)</g)].map(m => [m[1], m[2]]), [['index', 'Home'], ['tasks', 'Tasks'], ['schedule', 'Schedule'], ['shop', 'Shop']]);
});
test('signed-in feature import graph has no demo storage or repository implementation', () => {
  const fs = require('node:fs'), seen = new Set();
  function visit(file) {
    if (seen.has(file)) return; seen.add(file);
    assert.equal(/demo-storage|shop\/repository|schedule\/repository/.test(file.replaceAll('\\', '/')), false, file);
    const text = fs.readFileSync(file, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      if (/^import type /.test(line)) continue;
      const m = line.match(/(?:from\s+|^import\s*)['"]([^'"]+)['"]/); if (!m || !m[1].startsWith('.')) continue;
      const base = path.resolve(path.dirname(file), m[1]); const next = ['.ts', '.tsx'].map(ext => base + ext).find(p => fs.existsSync(p)); if (next) visit(next);
    }
  }
  for (const name of ['provider.tsx', 'schedule-screen.tsx', 'shop-screen.tsx']) visit(path.join(root, 'features/student-features', name));
  assert.ok(seen.size > 20);
});
