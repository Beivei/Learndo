const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { load } = require('./helpers/load-typescript.cjs');
const { catalog, DEFAULT_SOUND, DEFAULT_THEME } = load(path.resolve(__dirname, '../src/features/shop/catalog.ts'));
const { createDemoShopRepository, DEMO_SHOP_KEY, freshWallet, owns, equipped } = load(path.resolve(__dirname, '../src/features/shop/repository.ts'));
const { palettes, contrastRatio, themeColor, colorStyles } = load(path.resolve(__dirname, '../src/theme/palettes.ts'));
const { createSoundController } = load(path.resolve(__dirname, '../src/features/shop/audio-controller.ts'));

function setup() {
  const data = new Map([['@learndo/demo-tasks:v1', 'unchanged task bytes'], ['@learndo/demo-classes:v1', 'unchanged class bytes'], ['@learndo/demo-focus:v1', 'unchanged focus bytes']]);
  const writes = []; let fail = false;
  const storage = { getItem: async key => data.get(key) ?? null, setItem: async (key, value) => { if (fail) throw Error('storage full'); writes.push(key); data.set(key, value); } };
  return { data, writes, storage, repo: createDemoShopRepository(storage), reopen: () => createDemoShopRepository(storage), fail: flag => { fail = flag; } };
}

// Ready-state native double for the original audio lifecycle regression cases.
function readySoundHandle(actions) {
  let listener;
  return {
    status: () => ({ isLoaded: true, playing: false }),
    subscribe: callback => { listener = callback; return { remove() { listener = undefined; } }; },
    play: () => { actions.play(); listener?.({ isLoaded: true, playing: true }); },
    pause: actions.pause,
    remove: actions.remove,
  };
}

test('Shop has exactly the ten approved catalog codes, names, prices and types; no badges for sale', () => {
  assert.deepEqual(catalog.map(i => [i.code, i.name, i.price]), [
    ['theme_classic_blue','Classic Blue',0], ['theme_lavender_dreams','Lavender Dreams',250], ['theme_mint_breeze','Mint Breeze',300], ['theme_cosmic_galaxy','Cosmic Galaxy',3000],
    ['sound_classic_ding','Classic Ding',0], ['sound_bubble_pop','Bubble Pop',100], ['sound_gentle_chimes','Gentle Chimes',200], ['sound_pixel_level_up','Pixel Level Up',300], ['sound_victory_fanfare','Victory Fanfare',400], ['sound_cosmic_echo','Cosmic Echo',600],
  ]);
  assert.equal(catalog.filter(i => i.kind === 'theme').length, 4);
  assert.equal(catalog.filter(i => i.kind === 'sound').length, 6);
});

test('Shop initializes a fresh wallet once with 6000 and free defaults without purchased inventory', async () => {
  const f = setup(); const s = await f.repo.get();
  assert.deepEqual(s, freshWallet()); assert.equal(s.balance, 6000); assert.deepEqual(s.owned, []);
  for (const code of [DEFAULT_THEME, DEFAULT_SOUND]) {
    const item = catalog.find(i => i.code === code);
    assert.equal(owns(s, item), true); assert.equal(equipped(s, item), true);
  }
  await f.repo.get(); await f.reopen().get(); assert.equal(f.writes.length, 1);
});

test('Shop purchase deducts approved price once, then owned equipment switches without spending', async () => {
  const f = setup(); await f.repo.get();
  const bought = await f.repo.purchase('theme_lavender_dreams');
  assert.equal(bought.balance, 5750); assert.deepEqual(bought.owned, ['theme_lavender_dreams']); assert.equal(bought.equippedTheme, null);
  const active = await f.repo.equip('theme_lavender_dreams'); assert.equal(active.equippedTheme, 'theme_lavender_dreams'); assert.equal(active.balance, 5750);
  const restored = await f.reopen().get(); assert.deepEqual(restored, active);
});

test('Shop duplicate purchase refuses without another deduction, write or ownership row', async () => {
  const f = setup(); await f.repo.purchase('sound_bubble_pop');
  const bytes = f.data.get(DEMO_SHOP_KEY); const count = f.writes.length;
  await assert.rejects(f.repo.purchase('sound_bubble_pop'), /already own/);
  assert.equal(f.data.get(DEMO_SHOP_KEY), bytes); assert.equal(f.writes.length, count);
});

test('Shop refuses insufficient balance without writing or changing inventory', async () => {
  const f = setup();
  // Controlled low-balance fixture. The 6000-point seed can afford the entire current catalog.
  f.data.set(DEMO_SHOP_KEY, JSON.stringify({ ...freshWallet(), balance: 50 }));
  const before = f.data.get(DEMO_SHOP_KEY);
  await assert.rejects(f.repo.purchase('sound_bubble_pop'), /Not enough/);
  assert.equal(f.data.get(DEMO_SHOP_KEY), before); assert.equal(f.writes.length, 0);
});

test('Shop serializes simultaneous duplicate purchases and has one successful deduction', async () => {
  const f = setup(); const results = await Promise.allSettled([f.repo.purchase('theme_cosmic_galaxy'), f.repo.purchase('theme_cosmic_galaxy')]);
  assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);
  const s = await f.repo.get(); assert.equal(s.balance, 3000); assert.deepEqual(s.owned, ['theme_cosmic_galaxy']);
});

test('Shop serializes different purchases and never loses a balance or inventory update', async () => {
  const f = setup(); await Promise.all([f.repo.purchase('theme_mint_breeze'), f.repo.purchase('sound_cosmic_echo')]);
  const s = await f.repo.get(); assert.equal(s.balance, 5100); assert.equal(s.owned.length, 2);
});

test('Shop rejects unowned equipment and unknown IDs; purchase takes code only', async () => {
  const f = setup(); await f.repo.get(); const before = f.data.get(DEMO_SHOP_KEY);
  await assert.rejects(f.repo.equip('theme_cosmic_galaxy'), /need to own/);
  await assert.rejects(f.repo.purchase('badge_fake'), /not available/);
  await assert.rejects(f.repo.equip('unknown'), /not available/);
  assert.equal(f.data.get(DEMO_SHOP_KEY), before);
});

test('Shop defaults are never purchased; returning to them clears equipment only', async () => {
  const f = setup(); await f.repo.purchase('theme_mint_breeze'); await f.repo.purchase('sound_pixel_level_up');
  await f.repo.equip('theme_mint_breeze'); await f.repo.equip('sound_pixel_level_up');
  await assert.rejects(f.repo.purchase(DEFAULT_THEME), /already free/); await assert.rejects(f.repo.purchase(DEFAULT_SOUND), /already free/);
  await f.repo.equip(DEFAULT_THEME); const s = await f.repo.equip(DEFAULT_SOUND);
  assert.equal(s.equippedTheme, null); assert.equal(s.equippedSound, null); assert.equal(s.balance, 5400); assert.equal(s.owned.length, 2);
});

test('Shop theme and sound equipment remain independent across a full restart', async () => {
  const f = setup(); await f.repo.purchase('theme_cosmic_galaxy'); await f.repo.purchase('sound_gentle_chimes');
  await f.repo.equip('theme_cosmic_galaxy'); await f.repo.equip('sound_gentle_chimes');
  const s = await f.reopen().get(); assert.equal(s.equippedTheme, 'theme_cosmic_galaxy'); assert.equal(s.equippedSound, 'sound_gentle_chimes'); assert.equal(s.balance, 2800);
});

test('Shop failed purchase saves leave balance and inventory together unchanged, and queue recovers', async () => {
  const f = setup(); await f.repo.get(); const before = f.data.get(DEMO_SHOP_KEY);
  f.fail(true); await assert.rejects(f.repo.purchase('theme_lavender_dreams'), /storage full/); assert.equal(f.data.get(DEMO_SHOP_KEY), before);
  f.fail(false); assert.equal((await f.repo.purchase('theme_lavender_dreams')).balance, 5750);
});

test('Shop failed first initialization does not destroy other domains or create a pretend balance', async () => {
  const f = setup(); const before = new Map(f.data); f.fail(true);
  await assert.rejects(f.repo.get(), /storage full/); assert.deepEqual(f.data, before);
  f.fail(false); assert.equal((await f.repo.get()).balance, 6000);
});

test('Shop refuses unreadable, newer or invalid wallet data without resetting it to 6000', async () => {
  const bad = ['bad-json', '{"version":2}', JSON.stringify({ ...freshWallet(), balance: -1 }), JSON.stringify({ ...freshWallet(), owned: ['badge_fake'] }), JSON.stringify({ ...freshWallet(), owned: ['sound_bubble_pop','sound_bubble_pop'] }), JSON.stringify({ ...freshWallet(), equippedTheme: 'theme_cosmic_galaxy' })];
  for (const bytes of bad) {
    const f = setup(); f.data.set(DEMO_SHOP_KEY, bytes);
    await assert.rejects(f.repo.get(), /kept unchanged/); await assert.rejects(f.repo.purchase('sound_bubble_pop'), /kept unchanged/);
    assert.equal(f.data.get(DEMO_SHOP_KEY), bytes); assert.equal(f.writes.length, 0);
  }
});

test('Shop persists sound-effects mute without spending or changing equipment', async () => {
  const f = setup(); const s = await f.repo.setSoundEffects(false); assert.equal(s.balance, 6000); assert.equal(s.soundEffectsEnabled, false);
  assert.deepEqual(await f.reopen().get(), s); const writes = f.writes.length; await f.repo.setSoundEffects(false); assert.equal(f.writes.length, writes);
});

test('Shop storage remains separate from Tasks, Schedule and Focus throughout operations', async () => {
  const f = setup(); const before = new Map(f.data);
  await f.repo.get(); await f.repo.purchase('sound_victory_fanfare'); await f.repo.equip('sound_victory_fanfare'); await f.repo.setSoundEffects(false);
  for (const [key, value] of before) assert.equal(f.data.get(key), value);
  assert.deepEqual([...new Set(f.writes)], [DEMO_SHOP_KEY]);
});

test('Shop all catalog purchases use exact prices, permanent ownership and no wallet re-seed', async () => {
  const f = setup(); for (const item of catalog.filter(i => i.price > 0)) await f.repo.purchase(item.code);
  const s = await f.reopen().get(); assert.equal(s.balance, 850); assert.equal(s.owned.length, 8);
  assert.equal((await f.repo.get()).balance, 850);
});

test('Shop Classic Blue presentation keeps existing style values and urgency dot hues intact', () => {
  const base = { card: { backgroundColor:'#9CC8FF',color:'#0D1B2A',padding:16 }, text: { color:'#2142B1',fontSize:16 }, highText: { color:'#2142B1' } };
  assert.deepEqual(colorStyles(base, palettes.theme_classic_blue), base);
  for (const t of Object.values(palettes)) for (const dot of ['#C51E30','#FFD43B','#008A3B']) assert.equal(themeColor(t, dot, 'backgroundColor'), dot);
});

test('Shop new theme text, headings, buttons and sample panels meet 4.5:1 token contrast', () => {
  for (const t of Object.values(palettes).filter(t => t.code !== DEFAULT_THEME)) {
    for (const bg of [t.page,t.card,t.surface]) for (const ink of [t.text,t.muted,t.heading,t.accent]) assert.ok(contrastRatio(ink,bg) >= 4.5, `${t.name}: ${ink} on ${bg}`);
    assert.ok(contrastRatio(t.onPrimary,t.primary) >= 4.5); assert.ok(contrastRatio(t.onPrimary,t.header) >= 4.5);
  }
});

test('Shop Cosmic Galaxy applies static dark surfaces/light text, keeps layout and High badge blue', () => {
  const t = palettes.theme_cosmic_galaxy;
  const sample = { card:{backgroundColor:'#FFFFFF',padding:20,borderRadius:14},label:{color:'#0D1B2A',fontSize:16},highText:{color:'#2142B1'} };
  const themed = colorStyles(sample,t);
  assert.equal(themed.card.backgroundColor,t.surface); assert.equal(themed.label.color,t.text);
  assert.equal(themed.card.padding,20); assert.equal(themed.card.borderRadius,14); assert.equal(themed.highText.color,'#8BBCFF');
  assert.equal(sample.card.backgroundColor,'#FFFFFF');
});

test('Shop preview palette reads never purchase, equip or change the saved wallet', async () => {
  const f = setup(); await f.repo.get(); const before = f.data.get(DEMO_SHOP_KEY), writes = f.writes.length;
  for (const t of Object.values(palettes)) colorStyles({ card:{backgroundColor:'#FFFFFF',color:'#0D1B2A'} },t);
  assert.equal(f.data.get(DEMO_SHOP_KEY),before); assert.equal(f.writes.length,writes);
});

test('Shop has six actual original valid WAV assets with bounded length, no clipping and correct hashes', () => {
  const folder = path.resolve(__dirname,'../assets/sounds'); const m = JSON.parse(fs.readFileSync(path.join(folder,'manifest.json')));
  assert.equal(m.entries.length,6); assert.equal(m.license,'CC0-1.0');
  for (const asset of m.entries) {
    const bytes=fs.readFileSync(path.join(folder,asset.file));
    assert.equal(bytes.toString('ascii',0,4),'RIFF'); assert.equal(bytes.toString('ascii',8,12),'WAVE');
    assert.equal(bytes.readUInt16LE(20),1); assert.equal(bytes.readUInt16LE(22),1); assert.equal(bytes.readUInt32LE(24),44100); assert.equal(bytes.readUInt16LE(34),16);
    assert.ok(asset.seconds>0&&asset.seconds<=2); assert.ok(asset.peak>0&&asset.peak<1);
    assert.equal(bytes.length,44+Math.round(asset.seconds*44100)*2);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),asset.SHA256);
  }
  assert.deepEqual(m.entries.map(e=>e.code).sort(),catalog.filter(i=>i.kind==='sound').map(i=>i.code).sort());
});

test('Shop sound previews use one handle, stop the earlier sound and release resources', async () => {
  const calls=[];
  const c=createSoundController({configure:async()=>{},create:code=>readySoundHandle({play:()=>calls.push('play:'+code),pause:()=>calls.push('pause:'+code),remove:()=>calls.push('remove:'+code)})},()=>assert.fail('Unexpected audio failure'));
  await c.play('sound_classic_ding'); await c.play('sound_bubble_pop'); c.stop();
  assert.deepEqual(calls,['play:sound_classic_ding','pause:sound_classic_ding','remove:sound_classic_ding','play:sound_bubble_pop','pause:sound_bubble_pop','remove:sound_bubble_pop']);
});

test('Shop Stop/background invalidates delayed audio setup and never plays later', async () => {
  let finish; let played=0;
  const c=createSoundController({configure:()=>new Promise(r=>{finish=r;}),create:()=>readySoundHandle({play:()=>played++,pause(){},remove(){}})},()=>assert.fail());
  const p=c.play('sound_cosmic_echo'); c.stop(); finish(); await p; assert.equal(played,0);
});

test('Shop audio failure is reported without breaking future previews', async () => {
  let fail=true,errors=0,played=0;
  const c=createSoundController({configure:async()=>{if(fail)throw Error('audio unavailable');},create:()=>readySoundHandle({play:()=>played++,pause(){},remove(){}})},()=>errors++);
  await c.play('sound_classic_ding'); assert.equal(errors,1); fail=false; await c.play('sound_classic_ding'); assert.equal(played,1); c.stop();
});
