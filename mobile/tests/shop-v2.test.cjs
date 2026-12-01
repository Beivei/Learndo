const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const { fixtureRenderer, shopFixture, renderScreen, root } = require('./helpers/stage6c-fixtures.cjs');
const { native } = require('./helpers/render-ui.cjs');
const { quote, createShopOperations, runShopAction, blocks } = load(path.join(root,'features/shop/v2-operations.ts'));
const { createRemoteStore } = load(path.join(root,'features/student-features/remote-store.ts'));
const { AuthError } = load(path.join(root,'features/auth/contracts.ts'));
const product = shopFixture().items[0];
function workspace(item=product, balance=650) { return {...shopFixture(),items:[{...item}],balance}; }
function harness(api) {
  const ledger = createShopOperations();
  ledger.sync('ready',23);
  const remote = createRemoteStore(api);
  const run = (q=quote(product,'purchase')) => runShopAction(23,q,remote.getState().data,remote.change,ledger);
  return { ledger, remote, run };
}
test('two confirm taps dispatch one reviewed purchase, keep the original balance pending, and never auto-equip',async()=>{
  let release; const calls=[];
  const h=harness({list:async()=>workspace(), purchase:(id,price)=>{calls.push({id,price});return new Promise(r=>{release=r;});}});
  await h.remote.refresh();
  const pending=h.run(); assert.equal((await h.run()).status,'ignored');
  assert.equal(h.remote.getState().data.balance,650); assert.equal(h.remote.getState().data.items[0].owned,false);
  const purchased=workspace({...product,owned:true},477);
  release(purchased);
  assert.deepEqual(await pending,{status:'confirmed',data:purchased});
  assert.deepEqual(calls,[{id:product.id,price:product.price}]);
  assert.equal(h.remote.getState().data.items[0].equipped,false);
});
test('lost response blocks duplicate requests across refresh; only positive ownership resolves uncertainty',async()=>{
  let buys=0,reads=0,current=workspace();
  const h=harness({list:async()=>{reads++;return current;},purchase:async()=>{buys++;throw new AuthError('network','Offline');}});
  await h.remote.refresh();assert.equal((await h.run()).status,'unconfirmed');
  const entry=h.ledger.get(23)[0];
  h.ledger.sync('unavailable',undefined);h.ledger.sync('ready',23);
  assert.equal(h.ledger.reconcile(23,entry,await h.remote.refresh()),false);
  assert.equal((await h.run()).status,'ignored');
  current=workspace({...product,owned:true},500);
  assert.equal(h.ledger.reconcile(23,entry,await h.remote.refresh()),true);
  assert.equal((await h.run()).status,'ignored');
  assert.equal(buys,1);assert.equal(reads,3);
});
test('known price refusal releases the lock; stale quote and insufficient balance never dispatch',async()=>{
  let calls=0,current=workspace();
  const h=harness({list:async()=>current,purchase:async()=>{calls++;throw new AuthError('price_changed','Refresh price',409);}});
  await h.remote.refresh();assert.equal((await h.run()).status,'refused');assert.equal(h.ledger.get(23).length,0);
  current=workspace({...product,price:155});await h.remote.refresh();assert.equal((await h.run()).status,'ignored');
  current=workspace(product,2);await h.remote.refresh();assert.equal((await h.run()).status,'ignored');
  assert.equal(calls,1);
});
test('unexpected success payload cannot confirm ownership; account changes isolate operations and stale replies',async()=>{
  const h=harness({list:async()=>workspace(),purchase:async()=>workspace()});
  await h.remote.refresh();assert.equal((await h.run()).status,'unconfirmed');
  const entry=h.ledger.get(23)[0];h.ledger.sync('signedOut',undefined);h.ledger.sync('ready',24);
  assert.equal(h.ledger.reconcile(23,entry,workspace({...product,owned:true})),false);
  assert.deepEqual(h.ledger.get(24),[]);
  assert.equal((await h.run()).status,'ignored');
});
test('uncertain equipment locks its slot; readback verifies the frozen item and Classic reset uses null',async()=>{
  const owned={...product,owned:true}, equipped={...owned,equipped:true};
  let current=workspace(owned),attempt=0;
  const h=harness({list:async()=>current,equip:async(kind,id)=>{
    assert.equal(kind,product.kind);attempt++;
    if(attempt===1){assert.equal(id,product.id);throw new Error('lost response');}
    assert.equal(id,null);return workspace(owned);
  }});
  await h.remote.refresh();assert.equal((await h.run(quote(owned,'equip'))).status,'unconfirmed');
  const entry=h.ledger.get(23)[0];
  assert.equal(blocks(entry,{...product,id:'2000'}),true);
  current=workspace(equipped);current.appearance.nameDesign=equipped.code;
  assert.equal(h.ledger.reconcile(23,entry,await h.remote.refresh()),true);
  assert.equal((await h.run(quote(equipped,'reset'))).status,'confirmed');
  assert.equal(attempt,2);
});
test('retired items and empty collections stay off the shelves; the real Cozy collection appears when available',()=>{
  const all=shopFixture(),cozy=all.items.find(i=>i.code==='name_pastel');
  const shop={...all,items:[cozy,{...cozy,collection:'8-Bit',code:'name_pixel',id:'9001',isActive:false},{...cozy,code:'stress_coffee_cup',name:'Coffee Cup',kind:'stressObject',id:'9002',isActive:false,owned:true}]};
  const html=renderScreen(fixtureRenderer({shop}),'features/student-features/shop-screen.tsx','StudentShopScreen');
  assert.match(html,/Cozy Collection/);assert.doesNotMatch(html,/Midnight Collection|8-Bit Collection|Coffee Cup|Purchase|Refund/);
  assert.equal(shop.items[2].owned,true);
});
for(const scale of [1,1.3,1.6,2]) test('catalog render and shelf direction at font scale '+scale,()=>{
  const r=fixtureRenderer({modules:{'react-native':{...native,useWindowDimensions:()=>({width:320,height:568,fontScale:scale})}}});
  const html=renderScreen(r,'features/student-features/shop-screen.tsx','StudentShopScreen');
  const indexes=['Themes','Sounds','Cosmetics','Stress Break'].map(v=>html.indexOf('>'+v+'<'));
  assert.ok(indexes.every((v,i)=>v>=0 && (!i || v>indexes[i-1])));
  assert.ok(html.includes('Open your profile'));assert.ok(html.includes('50 points'));
  assert.equal(html.includes('data-horizontal="true"'),scale<1.6);
  assert.doesNotMatch(html,/Design review only|Buy for /);
});
