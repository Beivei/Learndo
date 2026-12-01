const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const { createPreferencesRepository, DEMO_PREFERENCES_KEY, defaultPreferences, validateProfile } = load(path.resolve(__dirname, '../src/features/profile/preferences-repository.ts'));
const { taskStatistics, equipmentLabels, initials, badgeGroups } = load(path.resolve(__dirname, '../src/features/profile/model.ts'));
const { createProfileReader } = load(path.resolve(__dirname, '../src/features/profile/reader.ts'));
const { createDemoShopRepository, DEMO_SHOP_KEY } = load(path.resolve(__dirname, '../src/features/shop/repository.ts'));
const { shouldKeepAwake } = load(path.resolve(__dirname, '../src/features/focus/model.ts'));

function setup() {
  const data = new Map([['@learndo/demo-tasks:v1', 'preserved tasks'], ['@learndo/demo-classes:v1', 'preserved classes'], ['@learndo/demo-focus:v1', 'preserved focus']]);
  const writes = []; let fail = false;
  const storage = { getItem: async key => data.get(key) ?? null, setItem: async (key, raw) => { if (fail) throw Error('Storage full'); writes.push(key); data.set(key, raw); } };
  return { data, writes, storage, repo: createPreferencesRepository(storage), fail: value => { fail = value; } };
}
const profile = { fullName: '  Demo Learner  ', course: '  BSIT  ', section: '  1A  ' };
test('First preference read is honest, awake OFF and performs no writes', async () => {
  const s = setup(); assert.deepEqual(await s.repo.get(), defaultPreferences()); assert.deepEqual(s.writes, []);
});
test('Local profile persists trimmed optional fields across repository reopening', async () => {
  const s = setup(); await s.repo.saveProfile(profile);
  assert.deepEqual((await createPreferencesRepository(s.storage).get()).profile, { fullName: 'Demo Learner', course: 'BSIT', section: '1A' });
});
test('Blank display name and overlong text are refused without truncation or a write', async () => {
  const s = setup(); for (const input of [{ ...profile, fullName: ' \n ' }, { ...profile, course: 'a'.repeat(51) }, { ...profile, section: 'x'.repeat(21) }, { ...profile, fullName: 'x'.repeat(151) }]) await assert.rejects(s.repo.saveProfile(input));
  assert.equal(s.data.has(DEMO_PREFERENCES_KEY), false); assert.equal(s.writes.length, 0);
});
test('Profile limits count Unicode characters, optional fields may be empty', async () => {
  const s = setup(); const input = { fullName: '💙'.repeat(150), course: '', section: '' };
  assert.deepEqual(validateProfile(input), {}); assert.deepEqual((await s.repo.saveProfile(input)).profile, input);
});
test('Keep Screen Awake persists ON and OFF and never changes saved profile', async () => {
  const s = setup(); const saved = await s.repo.saveProfile(profile);
  await s.repo.setKeepScreenAwake(true); assert.equal((await createPreferencesRepository(s.storage).get()).keepScreenAwake, true);
  await s.repo.setKeepScreenAwake(false); const reopened = await s.repo.get(); assert.equal(reopened.keepScreenAwake, false); assert.deepEqual(reopened.profile, saved.profile);
});
test('Queued profile and awake changes merge the latest state without lost writes', async () => {
  const s = setup(); await Promise.all([s.repo.saveProfile(profile), s.repo.setKeepScreenAwake(true), s.repo.saveProfile({ ...profile, course: 'BSCS' })]);
  const result = await s.repo.get(); assert.equal(result.keepScreenAwake, true); assert.equal(result.profile.course, 'BSCS');
});
test('Failed save preserves prior bytes and a later save can recover', async () => {
  const s = setup(); await s.repo.saveProfile(profile); const before = s.data.get(DEMO_PREFERENCES_KEY); s.fail(true);
  await assert.rejects(s.repo.setKeepScreenAwake(true)); assert.equal(s.data.get(DEMO_PREFERENCES_KEY), before);
  s.fail(false); assert.equal((await s.repo.setKeepScreenAwake(true)).keepScreenAwake, true);
});
test('Malformed, incomplete and newer-version preferences are never overwritten', async () => {
  for (const raw of ['{broken', JSON.stringify({ version: 2 }), JSON.stringify({ version: 1, profile: {}, keepScreenAwake: false }), JSON.stringify({ ...defaultPreferences(), keepScreenAwake: 'yes' })]) {
    const s = setup(); s.data.set(DEMO_PREFERENCES_KEY, raw); await assert.rejects(s.repo.get()); await assert.rejects(s.repo.saveProfile(profile)); await assert.rejects(s.repo.setKeepScreenAwake(true)); assert.equal(s.data.get(DEMO_PREFERENCES_KEY), raw); assert.deepEqual(s.writes, []);
  }
});
test('Profile and Focus preferences cannot overwrite Tasks, Schedule, Focus or wallet inventory', async () => {
  const s = setup(), shop = createDemoShopRepository(s.storage);
  await shop.get(); await shop.purchase('sound_bubble_pop'); await shop.equip('sound_bubble_pop'); await shop.purchase('theme_mint_breeze'); await shop.equip('theme_mint_breeze');
  const before = new Map(s.data); await s.repo.saveProfile(profile); await s.repo.setKeepScreenAwake(true);
  for (const [key, raw] of before) assert.equal(s.data.get(key), raw, key);
});
test('Settings uses the Shop sound preference without changing balance, owned items or equipment', async () => {
  const s = setup(), shop = createDemoShopRepository(s.storage); await shop.get(); await shop.purchase('sound_gentle_chimes'); await shop.equip('sound_gentle_chimes'); const before = await shop.get();
  await shop.setSoundEffects(false); const reopened = await createDemoShopRepository(s.storage).get();
  assert.deepEqual(reopened, { ...before, soundEffectsEnabled: false }); assert.equal(JSON.parse(s.data.get(DEMO_SHOP_KEY)).soundEffectsEnabled, false);
  await shop.setSoundEffects(true); assert.deepEqual(await shop.get(), before);
});
test('Equipment labels reflect saved purchases and free null defaults without writes', async () => {
  const s = setup(), shop = createDemoShopRepository(s.storage); assert.deepEqual(equipmentLabels(await shop.get()), { theme: 'Classic Blue', sound: 'Classic Ding' });
  await shop.purchase('theme_cosmic_galaxy'); await shop.equip('theme_cosmic_galaxy'); await shop.purchase('sound_cosmic_echo'); await shop.equip('sound_cosmic_echo');
  const before = s.data.get(DEMO_SHOP_KEY); assert.deepEqual(equipmentLabels(await shop.get()), { theme: 'Cosmic Galaxy', sound: 'Cosmic Echo' }); assert.equal(s.data.get(DEMO_SHOP_KEY), before);
});
test('Persistent awake intent still activates only for running, visible, foreground Focus', async () => {
  const s = setup(); await s.repo.setKeepScreenAwake(true); const intent = (await s.repo.get()).keepScreenAwake;
  const now = new Date('2026-10-29T01:00:00Z'); const running = { status: 'running', activeSeconds: 0, lastResumedAt: now.toISOString(), lastStateChangedAt: now.toISOString() };
  assert.equal(shouldKeepAwake(intent, true, true, running, now), true);
  for (const [visible, active, session] of [[false, true, running], [true, false, running], [true, true, { ...running, status: 'paused' }], [true, true, { ...running, status: 'completed' }], [true, true, null]]) assert.equal(shouldKeepAwake(intent, visible, active, session, now), false);
});
test('Task counts use current undeleted records, not first-completion or earned rewards', () => {
  const task = (status, completedAt, deletedAt = null) => ({ status, completedAt, deletedAt });
  assert.deepEqual(taskStatistics([task('completed', '2026-10-29T01:00:00Z'), task('pending', null), task('inProgress', null), task('completed', '2026-10-29T01:00:00Z', '2026-10-29T02:00:00Z')], new Date('2026-10-29T03:00:00Z')), { saved: 3, completed: 1, unfinished: 2, completedThisMonth: 1 });
  assert.deepEqual(taskStatistics([], new Date()), { saved: 0, completed: 0, unfinished: 0, completedThisMonth: 0 });
});
test('Monthly task count uses Manila month boundary and latest current completion', () => {
  const task = date => ({ status: 'completed', completedAt: date, deletedAt: null });
  const result = taskStatistics([task('2026-09-30T15:59:59Z'), task('2026-09-30T16:00:00Z'), task('2026-10-31T15:59:59Z'), task('2026-10-31T16:00:00Z')], new Date('2026-10-01T00:00:00Z'));
  assert.equal(result.completedThisMonth, 2);
});
test('Activity reader distinguishes source failures from empty data and keeps independent success', async () => {
  let result; const reader = createProfileReader({ tasks: { list: async () => { throw Error('unreadable'); } }, schedule: { list: async () => [{}, {}] } }, value => { result = value; });
  await reader.refresh(); assert.equal(result.tasks.status, 'error'); assert.deepEqual(result.meetings, { status: 'ready', data: 2 });
});
test('Cancelled activity read cannot publish a late profile summary', async () => {
  let release; const values = []; const reader = createProfileReader({ tasks: { list: () => new Promise(resolve => { release = resolve; }) }, schedule: { list: async () => [] } }, value => values.push(value));
  const pending = reader.refresh(); await Promise.resolve(); reader.cancel(); release([]); await pending; assert.equal(values.length, 1); assert.equal(values[0].tasks.status, 'loading');
});
test('New activity refresh wins over a slower previous read', async () => {
  let release, calls = 0, result; const reader = createProfileReader({ tasks: { list: () => ++calls === 1 ? new Promise(resolve => { release = resolve; }) : Promise.resolve([{ status: 'pending', deletedAt: null, completedAt: null }]) }, schedule: { list: async () => [] } }, value => { result = value; });
  const first = reader.refresh(); await Promise.resolve(); await reader.refresh(); release([]); await first; assert.equal(result.tasks.data.saved, 1);
});
test('Badge presentation is the approved twenty milestone names, not invented earned states', () => {
  assert.equal(badgeGroups.flatMap(group => group.tiers).length, 20);
  assert.deepEqual(badgeGroups.map(group => group.tiers.map(tier => tier[0])), [[7,30,100,200], [10,50,100,250], [10,25,50,100], [1,5,10,20], [10,20,50,100]]);
  assert.equal(badgeGroups[1].tiers[1][1], 'Task Master'); assert.equal(badgeGroups[1].tiers[2][1], 'Task Expert');
  assert.equal(initials(' Demo Student '), 'DS'); assert.equal(initials('  Alex  '), 'A'); assert.equal(initials('💙 Learner'), '💙L');
});
