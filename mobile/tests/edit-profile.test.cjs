const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const { root, shopFixture, profileFixture, fixtureRenderer, renderScreen } = require('./helpers/stage6c-fixtures.cjs');
const feature = file => path.join('features/student-profile', file);
const { createEditSession, ownedChoices, editorFor, syncEditOwner } = load(path.join(root, feature('edit-state.ts')));
const { AuthError } = load(path.join(root, 'features/auth/contracts.ts'));
const allowed = () => true;
async function setup() {
  const shop = shopFixture(), editor = createEditSession(), writes = [];
  for (const item of shop.items) item.owned = item.collection === 'Midnight';
  const api = {
    list: async () => structuredClone(shop),
    equip: async (slot, id) => {
      writes.push([slot, id]);
      shop.appearance[slot] = shop.items.find(i => i.id === id)?.code ?? null;
      return structuredClone(shop);
    },
  };
  await editor.read(api, allowed);
  return { shop, editor, writes, api };
}
test('owned-only drafts preview without sending writes; cancel and Classic default are reversible', async () => {
  const { shop, editor, writes } = await setup();
  assert.deepEqual(ownedChoices(shop, 'profileBall').map(i => i.code), ['ball_lunar_orbit']);
  editor.select('banner', 'banner_floating_clouds');
  editor.select('banner', 'ball_lunar_orbit');
  assert.deepEqual(editor.get().draft, {});
  editor.select('banner', 'banner_night_sky');
  assert.equal(editor.get().draft.banner, 'banner_night_sky');
  assert.equal(shop.appearance.banner, null);
  editor.select('banner', null);
  assert.deepEqual(editor.get().draft, {});
  editor.select('profileBall', 'ball_lunar_orbit');
  editor.discard();
  assert.deepEqual(editor.get().draft, {});
  assert.deepEqual(writes, []);
});
test('Save writes only changed slots; duplicate taps and frozen draft edits do nothing', async () => {
  const { editor, api, writes } = await setup();
  editor.select('profileBall', 'ball_lunar_orbit');
  editor.select('banner', 'banner_night_sky');
  const run = editor.save(api, allowed);
  await editor.save(api, allowed);
  editor.select('banner', null);
  await run;
  assert.deepEqual(writes.map(w => w[0]), ['profileBall','banner']);
  assert.deepEqual(editor.get().draft, {});
  assert.equal(editor.get().message, 'Profile updated.');
  editor.select('banner', null);
  await editor.save(api, allowed);
  assert.deepEqual(writes.at(-1), ['banner', null]);
});
test('fresh ownership and account checks precede writes', async () => {
  const { editor, shop, api, writes } = await setup();
  editor.select('banner', 'banner_night_sky');
  shop.items.find(i => i.code === 'banner_night_sky').owned = false;
  await editor.save(api, allowed);
  assert.equal(writes.length, 0);
  assert.match(editor.get().message, /Review/);
  await editor.save(api, () => false);
  assert.equal(writes.length, 0);
});
test('partial save retains confirmed slots and locks only on the uncertain request; status checks never write', async () => {
  const { editor, shop, api, writes } = await setup();
  editor.select('profileBall', 'ball_lunar_orbit');
  editor.select('banner', 'banner_night_sky');
  editor.select('nameplate', 'nameplate_crescent');
  await editor.save({ ...api, equip: (slot, id) => {
    if (slot === 'banner') throw Error('lost reply');
    return api.equip(slot, id);
  } }, allowed);
  assert.equal(writes.length, 1);
  assert.equal(editor.get().draft.profileBall, undefined);
  assert.equal(editor.get().pending.slot, 'banner');
  assert.match(editor.get().message, /Earlier changes were saved/);
  editor.discard();
  await editor.read(api, allowed);
  await editor.save(api, allowed);
  assert.equal(writes.length, 1);
  assert.ok(editor.get().pending);
  shop.appearance.banner = 'banner_night_sky';
  await editor.read(api, allowed);
  assert.equal(editor.get().pending, null);
  assert.deepEqual(editor.get().draft, { nameplate: 'nameplate_crescent' });
  assert.equal(writes.length, 1);
});
test('definite refusal preserves edits for explicit retry; contradictory success stays unconfirmed', async () => {
  const { editor, api } = await setup();
  editor.select('banner', 'banner_night_sky');
  await editor.save({ ...api, equip: async () => { throw new AuthError('item_not_owned', 'refused', 403); } }, allowed);
  assert.equal(editor.get().pending, null);
  assert.equal(editor.get().needsRead, true);
  assert.equal(editor.get().draft.banner, 'banner_night_sky');
  await editor.read(api, allowed);
  await editor.save({ ...api, equip: api.list }, allowed);
  assert.equal(editor.get().pending.slot, 'banner');
});
test('disconnect keeps an owner draft; changing account or signing out isolates all pending state', async () => {
  const { api } = await setup();
  syncEditOwner('ready', 1);
  const first = editorFor(1);
  await first.read(api, allowed);
  first.select('banner', 'banner_night_sky');
  syncEditOwner('unavailable', undefined);
  syncEditOwner('ready', 1);
  assert.equal(editorFor(1), first);
  syncEditOwner('ready', 2);
  assert.equal(editorFor(1), null);
  assert.deepEqual(editorFor(2).get().draft, {});
  syncEditOwner('signedOut', undefined);
  assert.equal(editorFor(2), null);
});
for (const theme of Object.keys(load(path.join(root, 'theme/palettes.ts')).palettes)) {
  test('edit preview in ' + theme + ' uses real account name, equipped badge, Shop artwork and accessible pencil sizing', async () => {
    const { editor, api } = await setup();
    editor.select('banner', 'banner_night_sky');
    editor.select('profileBall', 'ball_lunar_orbit');
    const profile = profileFixture();
    const html = renderScreen(fixtureRenderer({ theme, width: 320 }), feature('edit-screen.tsx'), 'EditProfileScreen',
      { profile, editor, api, allowed, back() {}, shop() {} });
    for (const label of [profile.name, 'badge-art-badge_learner', 'Night Sky animated banner', 'Lunar Orbit around profile icon',
      'Change profile picture', 'Change banner', 'Personal information', 'Appearance', 'Name design', 'Nameplate']) assert.ok(html.includes(label), label);
    const style = html.replaceAll('&quot;', '"');
    for (const size of [29,31,44]) assert.ok(style.includes('"width":' + size + ',"height":' + size), size);
  });
}
test('picker offers Classic and owned items only, including non-collapsing banner thumbnails and a Shop entrance', async () => {
  const { shop } = await setup();
  const render = () => renderScreen(fixtureRenderer(), feature('edit-appearance.tsx'), 'AppearanceSheet',
    { slot: 'banner', shop, appearance: shop.appearance, choose() {}, close() {}, goShop() {} });
  const html = render();
  assert.match(html, /Classic default/);
  assert.match(html, /Night Sky animated banner/);
  assert.match(html, /Get more in Shop/);
  assert.match(html.replaceAll('&quot;', '"'), /"width":"100%"/);
  assert.doesNotMatch(html, /Pixel Garden|Floating Clouds/);
  shop.items.forEach(i => { i.owned = false; });
  assert.match(render(), /only owned choice/);
});

