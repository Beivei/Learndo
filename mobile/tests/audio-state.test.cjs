const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const { createSoundController, soundRequestAllowed } = load(path.resolve(__dirname, '../src/features/shop/audio-controller.ts'));

function nativePlayer({ loaded = false, reportsPlaying = true, playError = false } = {}) {
  let status = { isLoaded: loaded, playing: false, error: null, playbackState: loaded ? 'ready' : 'loading', duration: loaded ? 0.85 : 0 };
  const listeners = new Set();
  const calls = [];
  function emit(next) { status = { ...status, ...next }; for (const listener of [...listeners]) listener(status); }
  return {
    calls, emit,
    status: () => status,
    subscribe: listener => { listeners.add(listener); return { remove() { listeners.delete(listener); calls.push('unsubscribe'); } }; },
    play: () => { calls.push('play'); if (playError) throw Error('native play failure'); if (reportsPlaying) emit({ playing: true }); },
    pause: () => calls.push('pause'), remove: () => calls.push('remove'), listenerCount: () => listeners.size,
  };
}
function harness(create, configure = async () => {}) {
  let now = 0;
  const timers = new Set(), errors = [], events = [];
  const c = createSoundController({ configure, create }, e => errors.push(e.message), {
    report: e => events.push(e),
    schedule: (callback, ms) => { const timer = { at: now + ms, callback }; timers.add(timer); return () => timers.delete(timer); },
  });
  function advance(ms) { now += ms; for (const timer of [...timers].sort((a,b) => a.at - b.at)) if (timers.has(timer) && timer.at <= now) { timers.delete(timer); timer.callback(); } }
  return { c, errors, events, advance, timers };
}
const ready = p => p.emit({ isLoaded: true, duration: 0.85, playbackState: 'ready' });
const plays = p => p.calls.filter(x => x === 'play').length;

test('Audio never calls Play while native asset is loading, then plays once after readiness', async () => {
  const p = nativePlayer(); const h = harness(() => p);
  await h.c.play('sound_classic_ding'); assert.equal(plays(p), 0);
  p.emit({ isLoaded: false, playbackState: 'buffering' }); assert.equal(plays(p), 0);
  ready(p); assert.equal(plays(p), 1); assert.equal(h.errors.length, 0);
  assert.ok(h.events.some(e => e.phase === 'playing')); h.c.stop();
});

test('Audio handles native readiness reached before subscription and does not miss the start', async () => {
  const p = nativePlayer({ loaded: true }); const h = harness(() => p);
  await h.c.play('sound_classic_ding'); assert.equal(plays(p), 1); assert.equal(h.timers.size, 0); h.c.stop();
});

test('Audio repeated loaded/buffering events never issue duplicate playback', async () => {
  const p = nativePlayer(); const h = harness(() => p); await h.c.play('sound_bubble_pop');
  ready(p); p.emit({ playing: false, isLoaded: false }); ready(p); ready(p);
  p.emit({ playing: true }); p.emit({ playing: true });
  assert.equal(plays(p), 1);
  assert.equal(h.events.filter(e => e.phase === 'playing').length, 1);
  h.c.stop();
});

test('Audio observes asynchronous native load errors, reports them and releases the player', async () => {
  const p = nativePlayer(); const h = harness(() => p); await h.c.play('sound_cosmic_echo');
  p.emit({ error: 'WAV source could not load' });
  assert.deepEqual(h.errors, ['WAV source could not load']); assert.equal(plays(p), 0);
  assert.deepEqual(p.calls, ['unsubscribe','pause','remove']); assert.equal(h.timers.size, 0);
});

test('Audio observes native errors after Play, without leaving a playing handle', async () => {
  const p = nativePlayer({ loaded: true }); const h = harness(() => p); await h.c.play('sound_gentle_chimes');
  p.emit({ error: 'Audio decoder stopped' }); assert.deepEqual(h.errors, ['Audio decoder stopped']);
  assert.equal(p.listenerCount(), 0); assert.equal(p.calls.at(-1), 'remove');
});

test('Audio load timeout reports a failure and removes waiting listeners', async () => {
  const p = nativePlayer(); const h = harness(() => p); await h.c.play('sound_pixel_level_up');
  h.advance(14999); assert.equal(h.errors.length, 0); h.advance(1);
  assert.match(h.errors[0], /finish loading/); assert.equal(p.listenerCount(), 0); assert.equal(plays(p), 0);
});

test('Audio detects silently suppressed Play with a bounded start timeout and useful message', async () => {
  const p = nativePlayer({ loaded: true, reportsPlaying: false }); const h = harness(() => p); await h.c.play('sound_classic_ding');
  assert.equal(plays(p), 1); h.advance(2999); assert.equal(h.errors.length, 0); h.advance(1);
  assert.match(h.errors[0], /Sound mode and media volume/); assert.equal(p.calls.at(-1), 'remove');
});

test('Audio Stop during native loading prevents later readiness from starting playback', async () => {
  const p = nativePlayer(); const h = harness(() => p); await h.c.play('sound_classic_ding');
  h.c.stop(); ready(p); h.advance(15000); assert.equal(plays(p), 0); assert.equal(h.errors.length, 0); assert.equal(p.listenerCount(), 0);
});

test('Audio Stop during asset caching disposes a late-created handle without playing it', async () => {
  let finish; const p = nativePlayer({ loaded: true }); const h = harness(() => new Promise(resolve => { finish = resolve; }));
  const job = h.c.play('sound_victory_fanfare'); await Promise.resolve(); h.c.stop(); finish(p); await job;
  assert.deepEqual(p.calls, ['pause','remove']); assert.equal(h.errors.length, 0); assert.equal(h.timers.size, 0);
});

test('Audio asset timeout invalidates a delayed source; its eventual result cannot play', async () => {
  let finish; const p = nativePlayer({ loaded: true }); const h = harness(() => new Promise(resolve => { finish = resolve; }));
  const job = h.c.play('sound_classic_ding'); await Promise.resolve(); h.advance(15000); finish(p); await job;
  assert.match(h.errors[0], /finish loading/); assert.equal(plays(p), 0); assert.equal(p.calls.at(-1), 'remove');
});

test('Audio latest preview wins when older asset caching completes last', async () => {
  let finish; const old = nativePlayer({ loaded: true }), next = nativePlayer({ loaded: true });
  const h = harness(code => code === 'sound_classic_ding' ? new Promise(r => { finish = r; }) : next);
  const first = h.c.play('sound_classic_ding'); await Promise.resolve(); await h.c.play('sound_bubble_pop'); finish(old); await first;
  assert.equal(plays(old), 0); assert.equal(plays(next), 1); assert.ok(h.events.some(e => e.code === 'sound_bubble_pop' && e.phase === 'playing')); h.c.stop();
});

test('Audio switching sounds disposes the first before playing the second', async () => {
  const one = nativePlayer({ loaded: true }), two = nativePlayer({ loaded: true });
  const h = harness(code => code === 'sound_classic_ding' ? one : two);
  await h.c.play('sound_classic_ding'); await h.c.play('sound_cosmic_echo');
  assert.deepEqual(one.calls, ['play','unsubscribe','pause','remove']); assert.equal(plays(two), 1); h.c.stop();
});

test('Audio natural completion cleans resources and stale status never replays it', async () => {
  const p = nativePlayer({ loaded: true }); const h = harness(() => p); await h.c.play('sound_classic_ding');
  p.emit({ didJustFinish: true, playing: false }); ready(p);
  assert.equal(plays(p), 1); assert.equal(p.listenerCount(), 0); assert.equal(h.timers.size, 0);
});

test('Audio synchronous native Play failure is reported once, then a new request can succeed', async () => {
  const bad = nativePlayer({ loaded: true, playError: true }), good = nativePlayer({ loaded: true });
  const h = harness(code => code === 'sound_classic_ding' ? bad : good);
  await h.c.play('sound_classic_ding'); assert.deepEqual(h.errors, ['native play failure']);
  await h.c.play('sound_bubble_pop'); assert.equal(plays(good), 1); h.c.stop();
});

test('Audio error already present on creation is caught by initial status inspection', async () => {
  const p = nativePlayer(); p.emit({ error: 'initial load failure' }); const h = harness(() => p);
  await h.c.play('sound_classic_ding'); assert.deepEqual(h.errors, ['initial load failure']); assert.equal(plays(p), 0);
});

test('Audio request gating respects persisted mute and foreground-only behavior', () => {
  assert.equal(soundRequestAllowed(true,'active'),true);
  for (const enabled of [false,undefined]) assert.equal(soundRequestAllowed(enabled,'active'),false);
  for (const state of ['background','inactive','unknown',null]) assert.equal(soundRequestAllowed(true,state),false);
});

test('Audio timeout diagnostics include native position/volume before cleanup', async () => {
  const p = nativePlayer({ loaded: true, reportsPlaying: false });
  p.emit({ currentTime: 0, volume: 0.65, muted: false, paused: true, didJustFinish: false });
  const h = harness(() => p); await h.c.play('sound_classic_ding'); h.advance(3000);
  const event = h.events.find(e => e.phase === 'start-timeout-snapshot');
  assert.equal(event.status.currentTime, 0); assert.equal(event.status.volume, 0.65);
  assert.equal(event.status.muted, false); assert.equal(event.status.playing, false);
  assert.ok(h.events.indexOf(event) < h.events.findIndex(e => e.phase === 'error'));
  assert.equal(p.calls.at(-1), 'remove');
});

test('Audio a short sound finishing without an observed playing event cancels the start timeout', async () => {
  const p = nativePlayer({ loaded: true, reportsPlaying: false });
  const h = harness(() => p); await h.c.play('sound_bubble_pop');
  p.emit({ currentTime: 0.38, duration: 0.38, didJustFinish: true, playing: false, playbackState: 'ended' });
  h.advance(3000);
  assert.equal(h.errors.length, 0); assert.ok(h.events.some(e => e.phase === 'finished'));
  assert.equal(p.calls.at(-1), 'remove');
});

test('Audio diagnostics identify configuration source and Stop reason/generation without gesture data', async () => {
  const seen = [], p = nativePlayer({ loaded: true });
  const h = harness(() => p, async code => { seen.push(code); });
  await h.c.play('sound_cosmic_echo');
  assert.deepEqual(seen, ['sound_cosmic_echo']);
  const generation = h.events.find(e => e.phase === 'play-requested').generation;
  h.c.stop('AppState:background');
  assert.equal(h.events.at(-1).detail, 'AppState:background'); assert.ok(h.events.at(-1).generation > generation);
  h.c.stop({ nativeEvent: 'do not log gesture details' }); assert.equal(h.events.at(-1).detail, 'requested');
});
