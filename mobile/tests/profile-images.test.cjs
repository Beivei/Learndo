const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const { root, shopFixture, profileFixture, fixtureRenderer, renderScreen } = require('./helpers/stage6c-fixtures.cjs');
const { createEditSession } = load(path.join(root, 'features/student-profile/edit-state.ts'));
const { createStudentFeaturesApi } = load(path.join(root, 'features/student-features/api.ts'));
const { validImages } = load(path.join(root, 'features/student-profile/profile-images.ts'));
const crop = { digest: 'A'.repeat(64), pixels: 'AQID', png: 'iVBORw0KGgoAAA==' };
const allowed = () => true;

for (const slot of ['profileBall', 'banner']) {
  test(slot + ' uses one active choice across Shop and Edit Profile without a reset or purchase', () => {
    const { parseShop } = load(path.join(root, 'features/student-features/api.ts'));
    const { effective } = load(path.join(root, 'features/student-profile/edit-state.ts'));
    const { quote, canSend, reflected } = load(path.join(root, 'features/shop/v2-operations.ts'));
    const shop = shopFixture();
    const item = shop.items.find(i => i.kind === slot);
    item.owned = true;
    const originalBalance = shop.balance;
    for (const uploadActive of [true, false, true]) {
      item.equipped = !uploadActive;
      shop.activeImageSlots = uploadActive ? [slot] : [];
      shop.appearance[slot] = uploadActive ? null : item.code;
      const ordinary = parseShop(shop);
      const editor = parseShop({ ...shop, images: { [slot]: { ...crop, active: uploadActive } } });
      assert.equal(effective(editor, slot), uploadActive ? 'upload:' + crop.digest : item.code);
      assert.equal(canSend(ordinary, quote(item, 'equip')), uploadActive);
      assert.equal(reflected(ordinary, quote(item, 'equip')), !uploadActive);
      assert.equal(reflected(ordinary, quote(item, 'reset')), false);
      assert.equal(canSend(ordinary, quote(item, 'purchase')), false);
      assert.equal(ordinary.balance, originalBalance);
      assert.equal(editor.images[slot].png, crop.png);
      assert.throws(() => parseShop({ ...editor, activeImageSlots: uploadActive ? [] : [slot] }));
    }
  });
}

for (const slot of ['profileBall', 'banner']) {
  test(slot + ' retains upload and owned equipment across preview, save, switch, and new editor session', async () => {
    const workspace = shopFixture();
    const item = workspace.items.find(i => i.kind === slot);
    item.owned = item.equipped = true;
    workspace.appearance[slot] = item.code;
    workspace.images = {};
    const writes = [];
    const api = {
      list: async () => structuredClone(workspace),
      image: async (key, expected, pixels) => {
        assert.equal(key, slot);
        assert.equal(expected, workspace.images[key]?.digest ?? null);
        writes.push(pixels === undefined ? 'reuse' : 'upload');
        workspace.images[key] = { digest: crop.digest, png: crop.png, active: true };
        return structuredClone(workspace);
      },
      equip: async (key, id) => {
        assert.equal(id, item.id);
        workspace.images[key].active = false;
        writes.push('equip');
        return structuredClone(workspace);
      },
    };
    const editor = createEditSession();
    await editor.read(api, allowed);
    editor.selectImage(slot, crop);
    assert.deepEqual(writes, []);
    await editor.save(api, allowed);
    assert.equal(editor.get().pending, null);
    const reopened = createEditSession();
    await reopened.read(api, allowed);
    assert.equal(reopened.get().shop.images[slot].active, true);
    reopened.select(slot, item.code);
    await reopened.save(api, allowed);
    assert.equal(workspace.images[slot].png, crop.png);
    reopened.selectImage(slot);
    await reopened.save(api, allowed);
    assert.equal(workspace.appearance[slot], item.code);
    assert.equal(item.owned, true);
    assert.deepEqual(writes, ['upload','equip','reuse']);
  });
}

test('authenticated image request sends only a crop and its expected revision to the selected slot', async () => {
  const calls = [];
  const api = createStudentFeaturesApi('https://example.invalid', send => send('fixture'), async (url, options) => {
    calls.push({ url, options });
    return { ok: true, text: async () => JSON.stringify({ ...shopFixture(), images: {} }) };
  }, true);
  await api.shop.image('banner', null, crop.pixels);
  assert.equal(calls[0].url, 'https://example.invalid/api/profile/images/banner');
  assert.equal(calls[0].options.method, 'PUT');
  assert.equal(calls[0].options.headers.Authorization,'Bearer fixture');
  assert.deepEqual(JSON.parse(calls[0].options.body), { expectedDigest: null, pixels: crop.pixels });
});

test('display accepts only bounded inline image data and recognized slots', () => {
  const image = { ...crop, active:true };
  assert.equal(validImages({ banner:image }), true);
  for (const bad of [{banner:{...image,png:'https://example.invalid/image'}},{banner:{...image,png:'iVBORw0KGgo'+'A'.repeat(350000)}},{other:image}])
    assert.equal(validImages(bad),false);
});

test('Appearance has only name design and nameplate rows; crop actions are reached through the two pencils', () => {
  const html = renderScreen(fixtureRenderer(), 'features/student-profile/edit-screen.tsx','EditProfileScreen',
    { profile: profileFixture(), editor: createEditSession(), api:{}, allowed, back(){}, shop(){} });
  for (const label of ['Change profile picture','Change banner','Name design, Classic default','Nameplate, Classic default'])
    assert.ok(html.includes(label), label);
  assert.doesNotMatch(html,/aria-label="(?:Profile picture|Banner), Classic default"/);
});
