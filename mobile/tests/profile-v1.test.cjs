const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const { native } = require('./helpers/render-ui.cjs');
const { fixtureRenderer, fixtureName, profileFixture, renderScreen, root } = require('./helpers/stage6c-fixtures.cjs');

const profilePath = file => path.join('features', 'student-profile', file);
const profileSource = file => path.join(root, profilePath(file));
const { badgeState, selectBadges, canSubmit, confirmedOutcome, refusedBeforeWrite, createProfileOperations } = load(profileSource('v1-operations.ts'));
const { createProfileApi } = load(profileSource('api.ts'));
const { AuthError } = load(path.join(root, 'features/auth/contracts.ts'));
const none = () => { throw new Error('Rendering must not perform mutations'); };
const catalog = fixtureRenderer().loadComponent(profileSource('v1-badge-art.ts')).profileBadgeArt;
const fixtureView = extras => ({
  data: profileFixture(), loading: false, checking: false, busy: false, disabled: false, pending: null,
  unconfirmed: false, error: null, message: null, refresh: none, checkStatus: none, submit: none, back: none, settings: none, customize: none,
  ...extras,
});
const badge = overrides => ({
  id: 42, code: 'badge_consistent_learner', name: 'Consistent Learner', category: 'Streak',
  requiredCount: 7, progress: 4, description: 'Reach a 7-day streak.',
  isDefault: false, claimed: false, eligible: false, canClaim: false, equipped: false, ...overrides,
});
const render = (file, name, props, config) => renderScreen(fixtureRenderer(config), profilePath(file), name, props);

test('maps the 21 original badge artworks to unique colour and grey transparent assets', () => {
  const asset = p => path.join(root, '..', 'assets', 'profile-v1', p);
  const files = fs.readdirSync(asset('badges')).sort();
  assert.equal(files.length, 21);
  assert.deepEqual([...Object.values(catalog).map(a => a.original)].sort(), files);
  for (const [code, data] of Object.entries(catalog)) {
    const svg = fs.readFileSync(asset(path.join('badges', data.original)), 'utf8');
    assert.match(svg, /viewBox="0 0 64 72"/);
    const title = /<title id="t">([^<]+)<\/title>/.exec(svg)[1];
    assert.equal(code, 'badge_' + title.toLowerCase().replaceAll(' ', '_'));
    for (const image of [data.full, data.locked]) {
      const png = fs.readFileSync(asset(path.join('native', image.fixtureAsset)));
      assert.equal(png.subarray(1, 4).toString(), 'PNG');
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [256, 288]);
      assert.equal(png[25], 6, 'PNG retains alpha');
    }
  }
  assert.equal(catalog.badge_learner.tier, null);
  assert.equal(catalog.badge_deadline_legend.tier, 'Diamond');
});

test('claim, equip, default and current-streak availability follow server flags', () => {
  const awaiting = badge({ eligible: true, canClaim: true, progress: 7 });
  const earned = badge({ eligible: true, claimed: true, progress: 8 });
  const lapsed = badge({ claimed: true, progress: 4 });
  assert.equal(badgeState(awaiting), 'Ready to claim');
  assert.equal(badgeState(lapsed), 'Earned · Locked');
  const withBadge = (...badges) => ({ ...profileFixture(), badges: [...profileFixture().badges, ...badges] });
  assert.equal(canSubmit(withBadge(awaiting), { kind: 'equip', id: 42 }), false);
  assert.equal(canSubmit(withBadge(awaiting), { kind: 'claim', id: 42 }), true);
  assert.equal(canSubmit(withBadge(lapsed), { kind: 'equip', id: 42 }), false);
  assert.equal(canSubmit(withBadge(earned), { kind: 'equip', id: 42 }), true);
  assert.equal(canSubmit(withBadge(), { kind: 'equip', id: 1 }), false, 'already-equipped default');
  assert.deepEqual(selectBadges([awaiting, lapsed], 'earned', 'Streak'), [lapsed]);
  assert.deepEqual(selectBadges([awaiting, lapsed], 'locked', 'Streak'), [lapsed]);
});

test('restore uses real listed dates and allowance; status snapshots cannot prove a restore', () => {
  const data = profileFixture(), date = data.streak.restorableDates[0], operation = { kind: 'restore', date };
  assert.equal(canSubmit(data, operation), true);
  assert.equal(canSubmit(data, { kind: 'restore', date: data.localDate }), false);
  assert.equal(canSubmit({ ...data, streak: { ...data.streak, restoresRemaining: 0 } }, operation), false);
  assert.equal(confirmedOutcome(operation, data), null);
  const result = { ...data, streak: { ...data.streak, restorableDates: [] } };
  assert.equal(confirmedOutcome(operation, result), null);
  assert.equal(confirmedOutcome(operation, { ...result, notice: 'Streak day restored. No points were added.' }), 'Streak day restored. No points were added.');
  assert.equal(refusedBeforeWrite(new AuthError('restore_expired', 'Expired', 409)), true);
  assert.equal(refusedBeforeWrite(new AuthError('restore_expired', 'Unavailable', 503)), false);
  assert.equal(refusedBeforeWrite(new AuthError('network', 'Offline')), false);
});

test('pending and unconfirmed requests hold the exact owner and block any conflicting action', () => {
  const flow = createProfileOperations(), operation = { kind: 'claim', id: 42 };
  flow.sync('ready', 7);
  const ticket = flow.begin(7, operation);
  operation.id = 11;
  assert.equal(ticket.operation.id, 42);
  assert.equal(flow.begin(7, { kind: 'equip', id: 1 }), null);
  flow.sync('unavailable', undefined);
  assert.equal(flow.get(8), null);
  assert.equal(flow.settle(7, ticket, true), true);
  flow.sync('ready', 7);
  assert.equal(flow.get(7).stage, 'unconfirmed');
  assert.equal(flow.begin(7, operation), null);
  flow.sync('signedOut', undefined);
  flow.sync('ready', 8);
  assert.equal(flow.get(8), null);
  assert.equal(flow.settle(7, ticket, false), false);
});

test('equip and claim success require the exact returned badge', () => {
  const state = profileFixture();
  const row = badge({ eligible: true, progress: 7, claimed: true, equipped: true });
  state.badges = [row];
  assert.equal(confirmedOutcome({ kind: 'claim', id: 42 }, state), 'Badge claimed.');
  assert.equal(confirmedOutcome({ kind: 'claim', id: 43 }, state), null);
  assert.equal(confirmedOutcome({ kind: 'equip', id: 42 }, state), null);
  state.appearance.badgeCode = row.code;
  assert.equal(confirmedOutcome({ kind: 'equip', id: 42 }, state), 'Badge equipped.');
});

test('bodyless HTTP 401 retains session-expiry semantics', async () => {
  const api = createProfileApi('https://example.invalid', send => send('fixture'), async () => ({
    ok: false, status: 401, text: async () => '',
  }));
  await assert.rejects(api.list(), error => error instanceof AuthError && error.code === 'invalid_session' && error.status === 401);
});

test('Profile overview retains genuine name, equipped badge art, streaks, and entry to existing cosmetics', () => {
  const p = fixtureView({});
  p.data.appearance = { ...p.data.appearance, banner: 'banner_floating_clouds', profileBall: 'ball_pixel_pulse' };
  const html = render('v1-view.tsx', 'ProfileV1View', p);
  for (const value of [fixtureName, 'badge-art-badge_learner', 'Current streak', 'Longest streak', 'Restores left',
    'Restore streak · 1 missed day', 'Earned badges', 'View all', 'Customize your look', 'Floating Clouds', 'Pixel Pulse'])
    assert.ok(html.includes(value), value);
  assert.doesNotMatch(html, /Three-day streak|Edit profile|Mika Santos/);
});

test('Profile load failure and unresolved request render safe recovery actions without fabricated data', () => {
  const failure = render('v1-view.tsx', 'ProfileV1View', fixtureView({ data: null, disabled: true, error: 'Connection unavailable' }));
  assert.ok(failure.includes('Retry'));
  assert.doesNotMatch(failure, /Restores left|Alexandra Rivera Santos/);
  const unknown = render('v1-view.tsx', 'ProfileV1View', fixtureView({ unconfirmed: true, disabled: true }));
  assert.match(unknown, /Check Profile status/);
  assert.match(unknown, /Change unconfirmed/);
});

test('collection includes exact statuses, combined filters and all 21 approved badges at 200% text', () => {
  const badges = Object.entries(catalog).map(([code, art], i) => {
    const category = i === 0 ? 'Default' : ['Streak', 'Task', 'Focus', 'WeeklyBonus', 'OnTimeTask'][Math.floor((i - 1) / 4)];
    return badge({ code, id: i + 1, name: code.slice(6).replaceAll('_', ' '), category, claimed: i === 0, equipped: i === 0 });
  });
  const props = { badges, filter: 'all', category: 'all', setFilter: none, setCategory: none, onSelect: none };
  const modules = { 'react-native': { ...native, useWindowDimensions: () => ({ width: 320, height: 568, fontScale: 2 }) } };
  const html = render('v1-badges.tsx', 'BadgeCollection', props, { theme: 'theme_cosmic_galaxy', modules });
  assert.ok(html.includes('1 of 21 earned'));
  assert.equal((html.match(/data-testid="badge-art-/g) || []).length, 21);
  const locked = render('v1-badges.tsx', 'BadgeCollection', { ...props, filter: 'locked', category: 'Task' });
  assert.equal((locked.match(/data-testid="badge-art-/g) || []).length, 4);
  assert.doesNotMatch(locked, /data-testid="badge-art-badge_learner"/);
});

test('badge detail distinguishes a locked badge, eligible claim, equipped state and earned progress', () => {
  const props = { disabled: false, pending: false, onAction: none, onClose: none };
  const detail = changes => render('v1-badges.tsx', 'BadgeDetails', { ...props, badge: badge(changes) });
  assert.match(detail({}), /4 \/ 7 current streak days/);
  assert.doesNotMatch(detail({}), /Equip badge|Claim badge/);
  assert.match(detail({ eligible: true, canClaim: true, progress: 8 }), /Claim badge/);
  assert.match(detail({ eligible: true, claimed: true, progress: 8 }), /Equip badge/);
  assert.match(detail({ eligible: true, claimed: true, equipped: true, progress: 8 }), /aria-label="Equipped" disabled/);
  assert.match(detail({ claimed: true }), /Your claim is saved/);
});

test('restore chooser preserves no-date and exhausted states and makes Cancel the first confirmation action', () => {
  const { streak } = profileFixture();
  const p = { streak, disabled: false, choose: none, close: none };
  assert.match(render('v1-view.tsx', 'RestoreOptions', p), /Eligible within 48 hours/);
  assert.match(render('v1-view.tsx', 'RestoreOptions', { ...p, streak: { ...streak, restorableDates: [] } }), /No eligible dates/);
  const exhausted = render('v1-view.tsx', 'RestoreOptions', { ...p, streak: { ...streak, restoresRemaining: 0 } });
  assert.match(exhausted, /No restores remaining/);
  assert.doesNotMatch(exhausted, /Eligible within 48 hours/);
  const confirm = render('v1-view.tsx', 'RestoreConfirmation', { streak, day: streak.restorableDates[0], disabled: false, cancel: none, confirm: none });
  const cancelIndex = confirm.indexOf('aria-label="Cancel"'), restoreIndex = confirm.indexOf('aria-label="Restore ', cancelIndex + 1);
  assert.ok(cancelIndex >= 0 && restoreIndex > cancelIndex);
});

