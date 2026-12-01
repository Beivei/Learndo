const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const root = path.resolve(__dirname, '../src');
const { createFocusApi, parseFocus, focusRemaining } = load(path.join(root, 'features/student-focus/api.ts'));
const session = { id: '12', status: 'running', activeSeconds: 300, remainingSeconds: 1200, startedAt: '2026-11-05T00:00:00Z', lastStateChangedAt: '2026-11-05T00:00:00Z', lastResumedAt: '2026-11-05T00:00:00Z', endedAt: null, expiresAt: '2026-11-05T02:00:00Z', expiredNoticeSeenAt: null };
const workspace = (s = session) => ({ session: s, expiredNotices: [], serverNow: '2026-11-05T00:05:00Z', pointsBalance: 20, focusPointsThisPeriod: 0, notice: null });
const response = (body, status = 200) => ({ ok: status === 200, status, text: async () => JSON.stringify(body) });
test('Focus API sends server-controlled actions with no client time, duration, points or owner', async () => {
  const calls = [], api = createFocusApi('https://example.invalid', action => action('fixture-token'), async (url, options) => { calls.push({ url, options }); return response(workspace()); });
  await api.list(); await api.start(); for (const action of ['pause', 'resume', 'complete', 'reset', 'dismiss-expiry']) await api.act('12', action);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer fixture-token'); assert.equal(calls[0].options.cache, 'no-store'); assert.equal(calls[0].options.redirect, 'error');
  assert.ok(calls.every(c => c.options.body === undefined)); assert.equal(calls[1].url, 'https://example.invalid/api/focus/start'); assert.throws(() => api.act('../other', 'complete'));
});
test('Focus display advances only running time from the received server snapshot', () => {
  const data = { ...parseFocus(workspace()), receivedAt: 1000 };
  assert.equal(focusRemaining(data, 11000), 1190); assert.equal(focusRemaining(data, 999), 1200); assert.equal(focusRemaining(data, 9e9), 0);
  assert.equal(focusRemaining({ ...data, session: { ...session, status: 'paused', lastResumedAt: null } }, 9e9), 1200);
});
test('Focus accepts authoritative empty state without a fabricated session or balance', () => {
  const data = parseFocus({ ...workspace(null), pointsBalance: 0 }); assert.equal(data.session, null); assert.equal(data.pointsBalance, 0); assert.equal(focusRemaining(data, performance.now()), 1500);
});
for (const [name, value] of [
  ['negative active time', { ...session, activeSeconds: -1 }], ['inflated duration', { ...session, activeSeconds: 1600, remainingSeconds: 0 }],
  ['inconsistent remaining', { ...session, remainingSeconds: 0 }], ['untracked running state', { ...session, lastResumedAt: null }],
  ['invalid status', { ...session, status: 'rewarded' }], ['invalid clock', { ...session, startedAt: 'today' }],
]) test('Focus refuses ' + name, () => assert.throws(() => parseFocus(workspace(value))));
test('Focus refuses cap inflation and arbitrary notice entries', () => {
  assert.throws(() => parseFocus({ ...workspace(), focusPointsThisPeriod: 40 })); assert.throws(() => parseFocus({ ...workspace(), expiredNotices: [session] }));
});
test('early completion and active-session refusal are meaningful and cannot look successful', async () => {
  const api = createFocusApi('https://example.invalid', action => action('token'), async () => response({ code: 'focus_too_early', message: 'untrusted detail' }, 409));
  await assert.rejects(api.act('12', 'complete'), e => e.status === 409 && e.message.includes('planned active Focus time') && !e.message.includes('untrusted'));
});
test('Focus transport errors and expired sessions remain errors', async () => {
  const api = createFocusApi('https://example.invalid', action => action('token'), async () => { throw Error('private native detail'); });
  await assert.rejects(api.start(), e => e.code === 'network' && !e.message.includes('private'));
  const expired = createFocusApi('https://example.invalid', action => action('token'), async () => response({ code: 'invalid_session' }, 401));
  await assert.rejects(expired.list(), e => e.status === 401);
});
test('custom Focus requests only a validated duration and counts against its saved plan', async () => {
  const calls = [], view = { ...session, plannedMinutes: 300, activeSeconds: 600, remainingSeconds: 17400 };
  const api = createFocusApi('https://example.invalid', action => action('token'), async (url, options) => {
    calls.push({ url, options }); return response(workspace(view));
  });
  const data = await api.start(300);
  assert.equal(calls[0].url, 'https://example.invalid/api/focus/start/300');
  assert.equal(calls[0].options.body, undefined);
  assert.equal(focusRemaining(data, data.receivedAt + 1001), 17399);
  const paused = parseFocus(workspace({ ...view, status: 'paused', lastResumedAt: null }));
  assert.equal(focusRemaining(paused, paused.receivedAt + 9000), 17400);
  for (const input of [14, 301, 15.5]) {
    assert.throws(() => api.start(input));
    assert.throws(() => parseFocus(workspace({ ...view, plannedMinutes: input })));
  }
  assert.throws(() => parseFocus(workspace({ ...view, remainingSeconds: 1200 })));
});
test('idle timer starts at 25 minutes and offers all five presets and Custom', () => {
  const html = render('screen', { ...workspace(null), receivedAt: performance.now() });
  for (const label of ['25:00','15m','25m','30m','45m','60m','Custom']) assert.ok(html.includes(label), label);
});
const { React, native, createRenderer, renderToStaticMarkup } = require('./helpers/render-ui.cjs');
function render(name, data) {
  const r = createRenderer({ files: {
    [path.join(root, 'features/student-focus/provider.tsx')]: { useStudentFocus: () => ({ data, busy: false, error: null, refresh() {}, change() {} }) },
    [path.join(root, 'features/student-tasks/provider.tsx')]: { useStudentWorkspace: () => ({ refresh() {} }) },
    [path.join(root, 'features/shop/audio-player-provider.tsx')]: { useCompletionAudio: () => ({ completed() {} }) },
  }, modules: { 'expo-router': { useFocusEffect() {}, useRouter: () => ({ push() {}, back() {} }) }, 'expo-keep-awake': { activateKeepAwakeAsync() {}, deactivateKeepAwake() {} },
    'react-native': { ...native, Switch: ({ value }) => React.createElement('span', null, 'Awake=' + value) }, 'react-native-safe-area-context': { SafeAreaView: native.View }, 'expo-status-bar': { StatusBar: () => null } } });
  const file = name === 'home' ? 'home-entry.tsx' : 'focus-screen.tsx', Component = r.loadComponent(path.join(root, 'features/student-focus', file))[name === 'home' ? 'StudentFocusEntry' : 'StudentFocusScreen'];
  return renderToStaticMarkup(React.createElement(Component));
}
test('Home offers a saved unfinished Focus session without exposing prototype state', () => {
  const html = render('home', { ...workspace(), receivedAt: performance.now() }); assert.ok(html.includes('Resume your Focus session')); assert.equal(html.includes('Demo'), false);
});
test('Home shows an expired notice until explicit dismissal', () => {
  const expired = { ...session, status: 'expired', lastResumedAt: null, endedAt: session.expiresAt };
  const html = render('home', { ...workspace(expired), expiredNotices: [expired], receivedAt: performance.now() }); assert.ok(html.includes('previous Focus session expired')); assert.ok(html.includes('Dismiss Focus notice'));
});
test('actual Focus screen keeps pause/reset and awake OFF without the rules disclosure', () => {
  const html = render('screen', { ...workspace(), receivedAt: performance.now() }); assert.ok(html.includes('Pause')); assert.ok(html.includes('Reset')); assert.ok(html.includes('Awake=false')); assert.ok(html.includes('focus-v41')); assert.doesNotMatch(html,/Focus points and session rules/); assert.equal(html.includes('Local demo'), false);
});
test('completed Focus screen offers optional five-minute break and another session', () => {
  const html = render('screen', { ...workspace({ ...session, status: 'completed', activeSeconds: 1500, remainingSeconds: 0, lastResumedAt: null, endedAt: '2026-11-05T00:25:00Z' }), receivedAt: performance.now() });
  assert.ok(html.includes('Start break')); assert.ok(html.includes('Done')); assert.equal(html.includes('How did that feel?'), false);
});
test('duration wheel only offers valid whole minutes at both boundaries and the active countdown retains hours', () => {
  const { durationInMinutes, durationMinuteRange, focusCountdown } = load(path.join(root, 'features/student-focus/focus-duration.ts'));
  const offered = [];
  for (let hour = 0; hour <= 5; hour++) {
    const { min, max } = durationMinuteRange(hour);
    for (let minute = min; minute <= max; minute++) offered.push(durationInMinutes(hour, minute));
  }
  assert.deepEqual(offered, Array.from({ length: 286 }, (_, index) => 15 + index));
  assert.equal(durationInMinutes(0, 0), 15);
  assert.equal(durationInMinutes(5, 59), 300);
  assert.equal(focusCountdown(3599, true), '00:59:59');
  assert.equal(focusCountdown(1500), '25:00');
  const longSession = { ...session, status: 'paused', lastResumedAt: null, plannedMinutes: 300, activeSeconds: 2, remainingSeconds: 17998 };
  const html = render('screen', { ...workspace(longSession), receivedAt: performance.now() });
  assert.match(html, /04:59:58/);
  assert.doesNotMatch(html, /299:58/);
  assert.match(html, /data-testid="native-progress-ring"[^>]*264/);
});
test('custom duration renders only Hours and Minutes in equal columns with one separator', () => {
  const motion = path.join(root, 'features/student-profile/motion.tsx');
  const r=createRenderer({files:{[motion]:{useAccessibleMotion:()=>({reduced:true})}},
    modules:{'react-native-safe-area-context':{SafeAreaView:native.View}}});
  const {DurationWheel}=r.loadComponent(path.join(root,'features/student-focus/duration-wheel.tsx'));
  const html=renderToStaticMarkup(React.createElement(DurationWheel,{value:300,onCancel(){},onConfirm(){}}));
  assert.match(html,/Hours.*Minutes/);
  assert.doesNotMatch(html,/Seconds/);
  assert.equal((html.match(/>:</g)??[]).length,1);
  assert.match(html,/&quot;maxWidth&quot;:300/);
});
