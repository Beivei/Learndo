const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const { fixtureRenderer, shopFixture, profileFixture, fixtureName, renderScreen, root } = require('./helpers/stage6c-fixtures.cjs');
const source = p => path.join(root, p);
const { cosmetics, collections, defaultAppearance, previewAppearance, knownAppearance, displayNameStyle } = load(source('features/student-profile/catalog.ts'));
const { parseProfile, createProfileApi } = load(source('features/student-profile/api.ts'));
const { parseShop, createStudentFeaturesApi } = load(source('features/student-features/api.ts'));
const { createMoodApi, parseMood, stressSeconds } = load(source('features/student-mood/api.ts'));
const { requestLabel, roleLabel, proposalLabel } = load(source('features/student-groups/labels.ts'));
const { palettes, contrastRatio } = load(source('theme/palettes.ts'));
const { uiColors } = load(source('theme/ui-tokens.ts'));
const response = (value, status = 200) => ({ ok: status === 200, status, text: async () => JSON.stringify(value) });
const auth = f => f('fixture-session');
const clone = v => JSON.parse(JSON.stringify(v));

test('three complete four-slot collections plus four stress objects have unique supported metadata', () => {
  assert.equal(cosmetics.length, 16); assert.equal(new Set(cosmetics.map(i => i.code)).size, 16);
  for (const collection of collections) assert.deepEqual(cosmetics.filter(i => i.collection === collection).map(i => i.kind), ['nameDesign','nameplate','profileBall','banner']);
  assert.equal(cosmetics.filter(i => i.kind === 'stressObject').length, 4);
  assert.equal(cosmetics.some(i => i.kind === 'badge'), false);
});
test('preview creates an isolated one-slot draft without changing ownership or the source appearance', () => {
  const owned = Object.freeze({ ...defaultAppearance, nameDesign: 'name_pastel', nameplate: 'nameplate_crescent' });
  const preview = previewAppearance(owned, 'ball_pixel_pulse');
  assert.equal(preview.profileBall, 'ball_pixel_pulse'); assert.equal(owned.profileBall, null);
  assert.equal(preview.nameplate, owned.nameplate); assert.equal(preview.nameDesign, owned.nameDesign);
  assert.deepEqual(previewAppearance(owned, 'stress_slime'), owned); assert.deepEqual(previewAppearance(owned, 'unknown'), owned);
});
test('all mixed name designs and plates meet normal-text contrast across all four themes', () => {
  for (const theme of Object.values(palettes)) for (const plate of [null,'nameplate_crescent','nameplate_notebook','nameplate_arcade']) for (const name of [null,'name_starlight','name_pastel','name_pixel']) {
    const background = plate === 'nameplate_crescent' ? '#211B45' : plate === 'nameplate_notebook' ? '#FFF1DA' : plate === 'nameplate_arcade' ? '#1A2548' : theme.surface;
    assert.ok(contrastRatio(displayNameStyle(name, plate, theme.dark).color, background) >= 4.5, `${theme.code}/${plate}/${name}`);
    // Bare member names also appear on the subtle Shop preview background.
    if (!plate) assert.ok(contrastRatio(displayNameStyle(name, plate, theme.dark).color, uiColors(theme.code).subtle) >= 4.5);
  }
});
test('appearance rejects unknown codes, missing slots and a cosmetic in the wrong slot', () => {
  assert.ok(knownAppearance(defaultAppearance)); assert.equal(knownAppearance({ ...defaultAppearance, banner: 'ball_lunar_orbit' }), false);
  assert.equal(knownAppearance({ ...defaultAppearance, stressObject: 'stress_fake' }), false); assert.equal(knownAppearance({}), false);
});
test('Profile accepts genuine reader state and refuses impossible streaks, dates and duplicate restore choices', () => {
  assert.equal(parseProfile(profileFixture()).streak.current, 1);
  for (const patch of [{ current: 5 }, { restoresRemaining: 4 }, { restorableDates: ['2026-11-04','2026-11-04'] }, { restorableDates: ['2026-11-05'] }, { restoreMonth: '2026-11-02' }]) {
    const p = profileFixture(); Object.assign(p.streak, patch); assert.throws(() => parseProfile(p));
  }
});
test('Profile refuses duplicate badges, unearned equipment and a badge that disagrees with the appearance', () => {
  for (const mutation of [p => p.badges.push(p.badges[0]), p => p.badges[1].equipped = true, p => p.badges[1].canClaim = true, p => p.appearance.badgeCode = 'badge_other']) {
    const p = profileFixture(); mutation(p); assert.throws(() => parseProfile(p));
  }
});
test('Profile calls require HTTPS/current authorization and send only manual claim, badge or restore choices', async () => {
  const calls = [], api = createProfileApi('https://example.invalid', auth, async (url, options) => { calls.push({ url, options }); return response(profileFixture()); });
  await api.list(); await api.claim(2); await api.equip(null); await api.restore('2026-11-04');
  assert.deepEqual(calls.map(c => c.options.method), ['GET','POST','POST','POST']);
  assert.ok(calls.every(c => c.options.headers.Authorization === 'Bearer fixture-session' && c.options.redirect === 'error' && c.options.credentials === 'omit' && c.options.cache === 'no-store'));
  assert.deepEqual(JSON.parse(calls[1].options.body), {}); assert.deepEqual(JSON.parse(calls[2].options.body), { badgeId: null }); assert.deepEqual(JSON.parse(calls[3].options.body), { date: '2026-11-04' });
  assert.throws(() => createProfileApi('http://example.invalid', auth)); assert.throws(() => api.claim(-1)); assert.throws(() => api.restore('2026-02-30'));
});
test('Profile transport preserves session refusal and does not turn an uncertain restore into success', async () => {
  for (const [code, status] of [['invalid_session',401],['restore_limit',409],['restore_expired',409]]) {
    const api = createProfileApi('https://example.invalid', auth, async () => response({ code }, status));
    await assert.rejects(api.restore('2026-11-04'), e => e.code === code && e.status === status);
  }
  await assert.rejects(createProfileApi('https://example.invalid', auth, async () => { throw Error('offline'); }).restore('2026-11-04'), e => e.code === 'network');
});
test('Shop accepts all independent owned equipment but rejects unowned or mismatched cosmetic slots', () => {
  const s = shopFixture(); s.items[0].owned = true; s.items[0].equipped = true; s.appearance.nameDesign = s.items[0].code;
  assert.equal(parseShop(s).appearance.nameDesign, 'name_starlight');
  const unowned = clone(s); unowned.items[0].owned = false; assert.throws(() => parseShop(unowned));
  const mismatch = clone(s); mismatch.appearance.banner = 'ball_pixel_pulse'; assert.throws(() => parseShop(mismatch));
  const wrongType = clone(s); wrongType.items[0].kind = 'banner'; assert.throws(() => parseShop(wrongType));
});
test('reviewed Shop purchase sends the quoted price only as a check, never a balance, owner or grant', async () => {
  const calls = [], api = createStudentFeaturesApi('https://example.invalid', auth, async (url, options) => { calls.push({ url, options }); return response(shopFixture()); });
  await api.shop.purchase('1001',150); await api.shop.equip('banner',null);
  assert.ok(calls[0].url.endsWith('/1001/purchase-reviewed')); assert.deepEqual(JSON.parse(calls[0].options.body), { expectedPrice: 150 });
  assert.equal(calls[0].options.headers['X-LearnDO-Expanded-Shop'], '1'); assert.deepEqual(JSON.parse(calls[1].options.body), { kind: 'banner', itemId: null });
  assert.throws(() => api.shop.purchase('1001', -1)); assert.throws(() => api.shop.purchase('1001', NaN));
});
const mood = () => ({ localDate:'2026-11-05', choice:'stressed', dismissed:false, serverNow:'2026-11-05T05:00:00Z', stressBreakStartedAt:null, stressAvailableAt:null, cooldownSeconds:0, notice:null, stressObjectCode:null });
test('Stress Surprise Me sends only the requested mode and uses the frozen server object for the active round', async () => {
  const calls = [], api = createMoodApi('https://example.invalid', auth, async (url, options) => { calls.push({ url, options }); return response({ ...mood(), stressBreakStartedAt:'2026-11-05T05:00:00Z', stressObjectCode:'stress_pancake' }); });
  const saved = await api.start(true); assert.equal(saved.stressObjectCode,'stress_pancake'); assert.equal(stressSeconds(saved, saved.receivedAt),15);
  assert.ok(calls[0].url.endsWith('/stress-start-reviewed')); assert.deepEqual(JSON.parse(calls[0].options.body),{ surprise:true });
  assert.equal(parseMood({ ...mood(), stressObjectCode:'stress_slime' }).stressObjectCode,null);
  assert.throws(() => parseMood({ ...mood(), stressObjectCode:'banner_night_sky' }));
});
for (const category of ['themes','sounds','profile','stress']) test(`actual Shop JSX keeps all four categories and real wallet visible in ${category}`, () => {
  const html = renderScreen(fixtureRenderer({ category }), 'features/student-features/shop-screen.tsx','StudentShopScreen');
  for (const text of ['Themes','Sounds','Cosmetics','Stress Break','50 points']) assert.ok(html.includes(text), text);
  assert.equal(html.includes('6,000'),false); assert.equal(html.includes('Demo Points'),false);
  if (category === 'profile') { for (const text of ['Midnight','Cozy','8-Bit','Lunar Orbit','Night Sky','Lunar Orbit Profile Ball, 450 pts, product details']) assert.ok(html.includes(text),text); }
  if (category === 'stress') for (const text of ['Slime','Pancake','Marshmallow','Pop It','Equipped']) assert.ok(html.includes(text),text);
});
for (const item of shopFixture().items.filter(i => i.kind === 'banner' || i.kind === 'profileBall' || i.kind === 'stressObject')) test(`free preview renders ${item.name} without requiring purchase`, () => {
  const html = renderScreen(fixtureRenderer(), 'features/student-profile/preview-sheet.tsx','CosmeticPreview', { item, name:fixtureName, appearance:defaultAppearance, balance:50, busy:false, onClose(){}, onAction(){ throw Error('No automatic action'); } });
  assert.ok(html.includes('Free preview')); assert.ok(html.includes(item.name)); assert.ok(html.includes('never spends points')); assert.match(html,/disabled=""/);
  assert.ok(html.includes(item.kind === 'stressObject' ? 'This preview has no score, cooldown or point reward.' : fixtureName));
});
test('all themed profile cards retain a long name and mixed collection appearance without ellipsizing identity', () => {
  const name = 'Alexandra '.repeat(12).trim(), appearance = { ...defaultAppearance, nameDesign:'name_pastel', nameplate:'nameplate_crescent', profileBall:'ball_pixel_pulse', banner:'banner_floating_clouds' };
  for (const theme of Object.keys(palettes)) {
    const html = renderScreen(fixtureRenderer({ theme, width:320 }), 'features/student-profile/appearance.tsx','ProfileCardHeader', { name, appearance });
    for (const s of [name,'Floating Clouds','Pixel Pulse']) assert.ok(html.includes(s));
    assert.equal(html.includes('numberOfLines'),false);
  }
});
test('request labels explain statuses while roles and proposal kinds remain accurate', () => {
  assert.equal(roleLabel('VicePresident'),'Vice President'); assert.match(requestLabel('NeedsReview'),/review subjects/);
  assert.match(requestLabel('Withdrawn'),/cancelled/); assert.match(requestLabel('unknown'),/Refresh/);
  assert.equal(proposalLabel('delete','meet'),'Remove meeting link');
});
