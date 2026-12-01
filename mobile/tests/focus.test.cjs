const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const model = load(path.resolve(__dirname, '../src/features/focus/model.ts'));
const { createDemoFocusRepository, DEMO_FOCUS_KEY } = load(path.resolve(__dirname, '../src/features/focus/repository.ts'));
const { createAwakeController } = load(path.resolve(__dirname, '../src/features/focus/keep-awake.ts'));

function setup() {
  let ms = Date.parse('2026-10-28T08:00:00.000Z');
  let fail = false;
  const data = new Map([['@learndo/demo-tasks:v1', 'task bytes'], ['@learndo/demo-classes:v1', 'class bytes']]);
  const writes = [];
  const storage = {
    getItem: async key => data.get(key) ?? null,
    setItem: async (key, value) => { if (fail) throw Error('storage full'); writes.push(key); data.set(key, value); },
  };
  const clock = () => new Date(ms);
  return { data, writes, storage, clock, repo: createDemoFocusRepository(storage, clock),
    advance: delta => { ms += delta; }, fail: value => { fail = value; },
    reopen: () => createDemoFocusRepository(storage, clock) };
}
async function completed(f) {
  const s = (await f.repo.start()).session;
  f.advance(1500000);
  return f.repo.complete(s.id);
}

test('Focus starts at 25 minutes, saves immediately and refuses a second active session', async () => {
  const f = setup();
  assert.equal((await f.repo.get()).session, null);
  assert.equal(f.writes.length, 0);
  const state = await f.repo.start();
  assert.equal(state.session.plannedMinutes, 25);
  assert.equal(model.remainingSeconds(state.session, f.clock()), 1500);
  await assert.rejects(f.repo.start(), /already have/);
  assert.equal((await f.repo.get()).session.id, state.session.id);
});

test('Focus running elapsed time is calculated from timestamps without storage ticks', async () => {
  const f = setup(); const { session } = await f.repo.start();
  f.advance(17250);
  assert.equal(model.runningSeconds(session, f.clock()), 17.25);
  assert.equal(model.remainingSeconds(session, f.clock()), 1483);
  await f.repo.get(); await f.repo.get();
  assert.equal(f.writes.length, 1);
});

test('Focus pause/resume excludes paused time and preserves fractional running intervals', async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  f.advance(10250); let state = await f.repo.pause(s.id);
  assert.equal(state.session.activeSeconds, 10.25);
  assert.equal(state.session.lastResumedAt, null);
  f.advance(45 * 60000);
  assert.equal(model.runningSeconds((await f.repo.get()).session, f.clock()), 10.25);
  state = await f.repo.resume(s.id);
  f.advance(750); state = await f.repo.pause(s.id);
  assert.equal(state.session.activeSeconds, 11);
});

test('Focus early Complete refuses, exactly 1500 running seconds completes once', async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  f.advance(1499999);
  await assert.rejects(f.repo.complete(s.id), /Finish 25/);
  assert.equal((await f.repo.get()).session.status, 'running');
  f.advance(1);
  const result = await f.repo.complete(s.id);
  assert.equal(result.session.status, 'completed');
  assert.equal(result.session.activeSeconds, 1500);
  assert.deepEqual(result.break, { status: 'ready', endsAt: null });
  await assert.rejects(f.repo.complete(s.id), /changed/);
  for (let n = 0; n < 3; n++) assert.deepEqual(await f.reopen().get(), result);
  assert.equal(f.writes.length, 2);
  assert.equal('rewardProcessedAt' in result.session, false);
});

test('Focus requires total running time, not 25 wall-clock minutes', async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  f.advance(600000); await f.repo.pause(s.id);
  f.advance(1800000); await f.repo.resume(s.id);
  f.advance(899999); await assert.rejects(f.repo.complete(s.id), /Finish 25/);
  f.advance(1); assert.equal((await f.repo.complete(s.id)).session.status, 'completed');
});

test('Focus reset records cancellation and a later start is a different session', async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  f.advance(30000); const state = await f.repo.reset(s.id);
  assert.equal(state.session.status, 'cancelled');
  assert.equal(state.session.activeSeconds, 30);
  assert.equal(state.session.endedAt, f.clock().toISOString());
  assert.equal(state.break, null);
  const next = await f.repo.start();
  assert.notEqual(next.session.id, s.id);
  await assert.rejects(f.repo.reset(s.id), /changed/);
  assert.equal((await f.repo.get()).session.id, next.session.id);
});

test('Focus running session survives repository recreation / app close and locked elapsed time', async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  f.advance(600000);
  const restored = await f.reopen().get();
  assert.equal(restored.session.id, s.id);
  assert.equal(restored.session.status, 'running');
  assert.equal(model.remainingSeconds(restored.session, f.clock()), 900);
  f.advance(900000);
  const ready = await f.reopen().get();
  assert.equal(model.remainingSeconds(ready.session, f.clock()), 0);
  assert.equal(ready.session.status, 'running'); // Complete remains deliberate, not an automatic award.
});

test('Focus paused session restores paused with no locked/background progress', async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  f.advance(60000); await f.repo.pause(s.id); f.advance(3600000);
  const saved = await f.reopen().get();
  assert.equal(saved.session.status, 'paused');
  assert.equal(model.remainingSeconds(saved.session, f.clock()), 1440);
});

for (const paused of [false, true]) test(`Focus ${paused ? 'paused' : 'running'} expires at exactly two hours from its last state change`, async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  if (paused) { f.advance(10000); await f.repo.pause(s.id); }
  const anchor = (await f.repo.get()).session.lastStateChangedAt;
  f.advance(model.EXPIRY_MS - 1);
  assert.notEqual((await f.reopen().get()).session.status, 'expired');
  f.advance(1);
  const expired = await f.reopen().get();
  assert.equal(expired.session.status, 'expired');
  assert.equal(expired.session.endedAt, new Date(Date.parse(anchor) + model.EXPIRY_MS).toISOString());
  assert.equal(expired.session.expiredNoticeSeenAt, null);
});

test('Focus timely Pause/Resume refreshes expiry; get/read/return does not refresh it', async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  f.advance(1000); await f.repo.pause(s.id);
  f.advance(model.EXPIRY_MS - 1); const result = await f.repo.resume(s.id);
  const anchor = result.session.lastStateChangedAt;
  f.advance(5000);
  assert.equal((await f.repo.get()).session.lastStateChangedAt, anchor);
  f.advance(model.EXPIRY_MS - 5000);
  assert.equal((await f.repo.get()).session.status, 'expired');
});

test('Focus late discovery uses exact expiry moment; only explicit dismissal acknowledges notice', async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  f.advance(model.EXPIRY_MS + 3600000);
  let state = await f.reopen().get();
  assert.equal(state.session.endedAt, new Date(Date.parse(s.startedAt) + model.EXPIRY_MS).toISOString());
  const writes = f.writes.length;
  state = await f.reopen().get();
  assert.equal(state.session.expiredNoticeSeenAt, null);
  assert.equal(f.writes.length, writes);
  await assert.rejects(f.repo.start(), /dismiss/);
  await f.repo.dismissExpired(s.id);
  assert.ok((await f.reopen().get()).session.expiredNoticeSeenAt);
  await f.repo.start();
  await assert.rejects(f.repo.dismissExpired(s.id), /changed/);
});

test('Focus expiry takes precedence over late completion/resume and cleanup survives refusal', async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  f.advance(model.EXPIRY_MS);
  await assert.rejects(f.repo.complete(s.id), /expired/);
  assert.equal(JSON.parse(f.data.get(DEMO_FOCUS_KEY)).session.status, 'expired');
  await assert.rejects(f.repo.resume(s.id), /changed/);
  assert.equal((await f.repo.get()).break, null);
});

test('Focus break is optional, five elapsed minutes, persistent and never creates another focus session', async () => {
  const f = setup(); const state = await completed(f); const id = state.session.id;
  let b = await f.repo.startBreak(id);
  assert.equal(model.breakRemaining(b, f.clock()), 300);
  await assert.rejects(f.repo.startBreak(id), /already/);
  await assert.rejects(f.repo.start(), /break/);
  f.advance(299999); b = await f.reopen().get();
  assert.equal(b.break.status, 'running');
  assert.equal(model.breakRemaining(b, f.clock()), 1);
  f.advance(1); b = await f.reopen().get();
  assert.equal(b.break.status, 'completed');
  assert.equal(b.session.id, id); assert.equal(b.session.status, 'completed');
  const writes = f.writes.length;
  assert.deepEqual(await f.reopen().get(), b);
  assert.equal(f.writes.length, writes);
  assert.equal((await f.repo.start()).session.status, 'running');
});

test('Focus can skip an unstarted or running break with no focus time or mood change', async () => {
  for (const started of [false, true]) {
    const f = setup(); const s = (await completed(f)).session;
    if (started) await f.repo.startBreak(s.id);
    const state = await f.repo.skipBreak(s.id);
    assert.equal(state.break.status, 'skipped'); assert.equal(state.break.endsAt, null);
    assert.deepEqual(state.session, s);
  }
});

test('Focus optional approved moods are tied to completed session; skip and reopen retain result', async () => {
  for (const mood of [...model.MOODS, null]) {
    const f = setup(); const s = (await f.repo.start()).session;
    await assert.rejects(f.repo.setMood(s.id, mood), /changed/);
    f.advance(1500000); await f.repo.complete(s.id);
    await assert.rejects(f.repo.setMood(s.id, 'invented'), /Choose/);
    const saved = await f.repo.setMood(s.id, mood);
    assert.equal(saved.session.mood, mood); assert.equal(saved.moodHandled, true);
    assert.deepEqual(await f.reopen().get(), saved);
    assert.deepEqual(await f.repo.setMood(s.id, 'tired'), saved);
  }
});

test('Focus storage isolation: no Tasks/Schedule overwrites and no writes for display calculations', async () => {
  const f = setup(); const initial = new Map(f.data);
  const s = (await f.repo.start()).session;
  for (let i = 0; i < 100; i++) { f.advance(1000); model.remainingSeconds(s, f.clock()); }
  await f.repo.pause(s.id); await f.repo.resume(s.id); await f.repo.reset(s.id);
  for (const [key, bytes] of initial) assert.equal(f.data.get(key), bytes);
  assert.deepEqual([...new Set(f.writes)], [DEMO_FOCUS_KEY]);
});

test('Focus malformed/newer-version storage is refused without overwriting the saved bytes', async () => {
  for (const raw of ['bad json', '{"version":2}', '{"version":1,"session":null}', JSON.stringify({ ...model.emptyFocus(), session: {} })]) {
    const f = setup(); f.data.set(DEMO_FOCUS_KEY, raw);
    await assert.rejects(f.repo.get(), /kept unchanged/);
    await assert.rejects(f.repo.start(), /kept unchanged/);
    assert.equal(f.data.get(DEMO_FOCUS_KEY), raw); assert.equal(f.writes.length, 0);
  }
});

test('Focus failed persistence preserves previous data and queue recovers', async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  const bytes = f.data.get(DEMO_FOCUS_KEY);
  f.advance(10000); f.fail(true);
  await assert.rejects(f.repo.pause(s.id), /storage full/);
  assert.equal(f.data.get(DEMO_FOCUS_KEY), bytes);
  f.fail(false);
  assert.equal((await f.repo.pause(s.id)).session.activeSeconds, 10);
});

test('Focus double Start and double Complete are serialized and have one winner', async () => {
  const f = setup();
  const starts = await Promise.allSettled([f.repo.start(), f.repo.start()]);
  assert.equal(starts.filter(x => x.status === 'fulfilled').length, 1);
  const s = (await f.repo.get()).session; f.advance(1500000);
  const completes = await Promise.allSettled([f.repo.complete(s.id), f.repo.complete(s.id)]);
  assert.equal(completes.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(f.writes.length, 2);
});

test('Focus Keep Screen Awake applies only with opt-in, visible foreground screen and running unfinished timer', async () => {
  const f = setup(); const s = (await f.repo.start()).session;
  assert.equal(model.shouldKeepAwake(true, true, true, s, f.clock()), true);
  for (const flags of [[false,true,true], [true,false,true], [true,true,false]]) assert.equal(model.shouldKeepAwake(...flags, s, f.clock()), false);
  assert.equal(model.shouldKeepAwake(true, true, true, { ...s, status: 'paused' }, f.clock()), false);
  f.advance(1500000); assert.equal(model.shouldKeepAwake(true, true, true, s, f.clock()), false);
  f.advance(model.EXPIRY_MS); assert.equal(model.shouldKeepAwake(true, true, true, s, f.clock()), false);
});

test('Focus screen-awake release waits for in-flight activation, so exit cannot leave a late lock', async () => {
  let finish; const calls = [];
  const port = { activate: async tag => { calls.push('activate:' + tag); await new Promise(r => { finish = r; }); }, deactivate: async tag => { calls.push('release:' + tag); } };
  const c = createAwakeController(port, 'focus-test', () => assert.fail('unexpected native error'));
  const on = c.set(true); await Promise.resolve();
  const off = c.set(false); assert.equal(calls.length, 1);
  finish(); await on; await off;
  assert.deepEqual(calls, ['activate:focus-test', 'release:focus-test']);
});

test('Focus screen-awake native failure is reported and later release still runs', async () => {
  let errors = 0; let released = false;
  const c = createAwakeController({ activate: async () => { throw Error('native unavailable'); }, deactivate: async () => { released = true; } }, 'focus-test', () => { errors++; });
  await c.set(true); await c.set(false);
  assert.equal(errors, 1); assert.equal(released, true);
});
