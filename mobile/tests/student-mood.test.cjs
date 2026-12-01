const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const root = path.resolve(__dirname, '../src');
const { parseMood, stressSeconds, cooldownSeconds, createMoodApi } = load(path.join(root, 'features/student-mood/api.ts'));
const { moodRecommendation, moodChoices } = load(path.join(root, 'features/student-mood/recommendations.ts'));
const state = { localDate: '2026-11-05', choice: null, dismissed: false, serverNow: '2026-11-05T00:00:00Z', stressBreakStartedAt: null, stressAvailableAt: null, cooldownSeconds: 0, notice: null };
test('four exact optional daily moods have no invented medical category', () => assert.deepEqual(moodChoices.map(x => x.code), ['focused', 'tired', 'stressed', 'unmotivated']));
test('Mood API carries no owner, day, points, cooldown or client time', async () => {
 const calls = [], api = createMoodApi('https://example.invalid', f => f('token'), async (url, options) => { calls.push({ url, options }); return { ok: true, status: 200, text: async () => JSON.stringify(state) }; });
 await api.list(); await api.choose('stressed'); for (const a of ['dismiss', 'reopen', 'stress-start', 'stress-cancel', 'stress-complete']) await api.act(a);
 assert.deepEqual(JSON.parse(calls[1].options.body), { choice: 'stressed' }); assert.equal(calls[0].options.headers.Authorization, 'Bearer token'); assert.ok(calls.slice(2).every(x => x.options.body === undefined));
});
test('Coffee Cup and cooldown display use server snapshot plus monotonic elapsed time', () => {
 const data = { ...parseMood({ ...state, choice: 'stressed', stressBreakStartedAt: state.serverNow, cooldownSeconds: 1800 }), receivedAt: 1000 };
 assert.equal(stressSeconds(data, 11000), 5); assert.equal(stressSeconds(data, 21000), 0); assert.equal(cooldownSeconds(data, 61000), 1740); assert.equal(cooldownSeconds(data, 1), 1800); assert.equal(stressSeconds(parseMood(state), 2000), null);
});
for (const bad of [{ choice: 'diagnosis' }, { cooldownSeconds: -1 }, { cooldownSeconds: 1801 }, { stressBreakStartedAt: 'tomorrow' }]) test('Mood refuses malformed server values ' + JSON.stringify(bad), () => assert.throws(() => parseMood({ ...state, ...bad })));
test('recommendation uses only real unfinished tasks and does not invent assignment instructions', () => {
 const t = { id: '1', title: 'Actual reading', dueAt: '2026-11-06T12:00:00Z', priority: 'high', status: 'pending', deletedAt: null };
 const text = moodRecommendation('tired', [{ ...t, id: '2', status: 'completed', title: 'Already completed' }, t], new Date('2026-11-05T01:00:00Z'));
 assert.ok(text.includes('Actual reading')); assert.ok(text.includes('High priority')); assert.ok(text.includes('short rest')); assert.equal(text.includes('Already completed'), false);
 assert.ok(moodRecommendation('focused', [], new Date()).includes('no unfinished saved tasks'));
});
const { React, native, createRenderer, renderToStaticMarkup } = require('./helpers/render-ui.cjs');
function render(data) {
 const animated = native.Animated;
 const r = createRenderer({ files: {
  [path.join(root, 'features/student-mood/provider.tsx')]: { useStudentMood: () => ({ data, busy: false, error: null, refresh() {}, change() {} }) },
  [path.join(root, 'features/student-tasks/provider.tsx')]: { useStudentWorkspace: () => ({ data: { tasks: [] } }) },
  [path.join(root, 'features/student-features/provider.tsx')]: { useStudentFeatures: () => ({ shop: { data: { appearance: { stressObject: null }, items: [] } } }) },
  [path.join(root, 'features/auth/provider.tsx')]: { useAuth: () => ({ state: { user: { timeZoneId: 'Asia/Manila' } } }) },
 }, modules: { 'expo-router': { useFocusEffect() {} }, 'react-native-safe-area-context': { SafeAreaView: native.View }, 'react-native': { ...native, Animated: animated, Vibration: { vibrate() {} }, Switch: () => null } } });
 return renderToStaticMarkup(React.createElement(r.loadComponent(path.join(root, 'features/student-mood/mood-panel.tsx')).StudentMoodPanel));
}
// The old inline panel is superseded by the approved continuous modal. Controller effects are tested separately.
function renderDialog(props = {}) {
 const r = createRenderer({ modules: { 'expo-router': { useFocusEffect() {} }, 'react-native-safe-area-context': { SafeAreaView: native.View } } });
 const Component = r.loadComponent(path.join(root, 'features/student-mood/mood-dialog.tsx')).MoodDialog;
 return renderToStaticMarkup(React.createElement(Component, { stage:'select', selected:null, choice:null, result:null, cooldown:0, busy:false, error:null, now:new Date('2026-11-19T00:00:00Z'), onSelect(){}, onContinue(){}, onClose(){}, onSuggest(){}, onTask(){}, onTasks(){}, onBreak(){}, onRetry(){}, ...props }));
}
test('daily selection is one centered modal with four radio choices and explicit Continue', () => {
 const html=renderDialog();for(const name of ['Energized','Tired','Stressed','Unmotivated','Continue','Dismiss']) assert.ok(html.includes(name));
 assert.equal((html.match(/study-mood-dialog/g)||[]).length,1); assert.equal(html.includes('Reopen Study Mood'),false);
});
test('recommendations retain one dialog and do not mention points or streaks', () => {
 for(const mood of ['focused','tired','stressed','unmotivated']) { const html=renderDialog({stage:'recommend',choice:mood});assert.equal((html.match(/study-mood-dialog/g)||[]).length,1);assert.equal(/points|streak/i.test(html),false); }
 assert.ok(renderDialog({stage:'recommend',choice:'tired'}).includes('It’s okay to rest.'));
});
test('cooldown is explained without a bypass and no unfinished tasks has honest copy',()=>{
 assert.ok(renderDialog({stage:'recommend',choice:'stressed',cooldown:61}).includes('01:01'));
 assert.ok(renderDialog({stage:'result',choice:'focused',result:{kind:'empty'}}).includes('You’re all caught up'));
 assert.ok(renderDialog({stage:'result',choice:'focused',result:{kind:'unavailable'}}).includes('Tasks couldn’t load'));
});
