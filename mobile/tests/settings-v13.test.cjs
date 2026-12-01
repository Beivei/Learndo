const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {load}=require('./helpers/load-typescript.cjs');
const {React,native,createRenderer,renderToStaticMarkup}=require('./helpers/render-ui.cjs');
const root=path.resolve(__dirname,'../src');
const {deviceStore}=load(path.join(root,'features/student-settings/device-store.ts'));
const {parseWorkspace}=load(path.join(root,'features/student-tasks/api.ts'));
const {palettes}=load(path.join(root,'theme/palettes.ts'));
const clock={currentTime:'04:30:00',pendingTime:'06:15:00',effectiveAt:'2026-11-24T22:15:00Z'};
const taskData={tasks:[],pointsBalance:275,taskPointsThisPeriod:85,rewardDate:'2026-11-23',serverNow:'2026-11-23T10:00:00Z',notice:null,rewardReset:clock};
const focusData={focusPointsThisPeriod:20};
test('legacy vibration and sound preferences remain intact after the Reduce animations preference is saved',async()=>{
  const rows=new Map([['learndo:stress-feedback:v1:7',JSON.stringify({sound:true,haptics:true,other:3})]]);
  const storage={getItem:async key=>rows.get(key)??null,setItem:async(k,v)=>rows.set(k,v)};
  const a=deviceStore(7,storage); await a.load();assert.equal(a.snapshot().haptics,true);
  await a.set('reduceAnimations',true);
  assert.deepEqual(JSON.parse(rows.get('learndo:stress-feedback:v1:7')),{sound:true,haptics:true,other:3,reduceAnimations:true});
  const restored=deviceStore(7,storage);await restored.load();assert.equal(restored.snapshot().reduceAnimations,true);
  const b=deviceStore(8,storage);await b.load();assert.equal(b.snapshot().haptics,false);assert.equal(b.snapshot().reduceAnimations,false);
});
test('unreadable preferences cannot be overwritten and failed saves require an explicit reload',async()=>{
  let raw='?',writes=0;
  const store=deviceStore(4,{getItem:async()=>raw,setItem:async()=>{writes++;throw Error('disk');}});
  await store.load();await store.set('haptics',true);assert.equal(writes,0);assert.equal(store.snapshot().ready,false);
  raw=null;await store.load();await store.set('haptics',true);assert.equal(writes,1);
  assert.equal(store.snapshot().haptics,false);assert.equal(store.snapshot().ready,false);
  await store.set('haptics',true);assert.equal(writes,1);
});
test('earlier in-flight write completes before a remounted owner reads it',async()=>{
  let raw=null,finish,start;const started=new Promise(r=>start=r);
  const storage={getItem:async()=>raw,setItem:async(k,v)=>{start();await new Promise(r=>finish=r);raw=v}};
  const a=deviceStore(4,storage);await a.load();const write=a.set('sound',true);await started;
  const b=deviceStore(4,storage);const read=b.load();finish();await Promise.all([read,write]);assert.equal(b.snapshot().sound,true);
});
test('old, current and malformed reset projections preserve original task data and never assume a clock time',()=>{
  const legacy={...taskData};delete legacy.rewardReset;
  assert.equal(parseWorkspace(legacy).rewardReset,undefined);
  assert.deepEqual(parseWorkspace(taskData).rewardReset,clock);
  for(const bad of [{...clock,currentTime:'24:00:00'},{...clock,effectiveAt:null},{...clock,pendingTime:null}]){
    const data=parseWorkspace({...taskData,rewardReset:bad});assert.equal(data.rewardReset,null);assert.equal(data.taskPointsThisPeriod,85);
  }
});
function render(page,{tasks=taskData,focus=focusData,theme='theme_classic_blue',scale=1}={}) {
  const user={id:7,email:'settings-fixture@example.invalid',timeZoneId:'Asia/Manila'};
  const provider={
    'features/auth/provider.tsx':{useAuth:()=>({state:{user},session:{}})},
    'features/student-tasks/provider.tsx':{useStudentWorkspace:()=>({data:tasks,busy:false,error:tasks?null:'Reward details unavailable.',refresh(){}})},
    'features/student-focus/provider.tsx':{useStudentFocus:()=>({data:focus,busy:false,error:focus?null:'Focus details unavailable.',refresh(){}})},
    'features/student-features/provider.tsx':{useStudentFeatures:()=>({shop:{data:{items:[],balance:275,soundEffectsEnabled:true},refresh(){}}})},
    'features/student-settings/device-preferences.tsx':{useDevicePreferences:()=>({ready:true,haptics:true,reduceAnimations:false})},
    'features/student-profile/motion.tsx':{useAccessibleMotion:()=>({deviceReduced:true,reduced:true})},
    'theme/presentation.tsx':{useAppTheme:()=>palettes[theme]},
  };
  const r=createRenderer({files:Object.fromEntries(Object.entries(provider).map(([k,v])=>[path.join(root,k),v])),modules:{
    'expo-router':{useFocusEffect(){},useRouter:()=>({})},'react-native-safe-area-context':{SafeAreaView:native.View},'expo-status-bar':{StatusBar:()=>null},
    'react-native':{...native,useWindowDimensions:()=>({width:320,height:568,fontScale:scale})},
  }});
  const Screen=r.loadComponent(path.join(root,'features/student-settings/screen.tsx')).SettingsPage;
  return renderToStaticMarkup(React.createElement(Screen,{page}));
}
test('main settings links and preferences appear in the approved order; reset belongs under rewards',()=>{
  const html=render('main');
  const labels=['Account details','Sound effects','Vibration','Theme','Reduce animations','Rewards','Sign out'];
  const positions=labels.map(v=>html.indexOf(v));assert.ok(positions.every((n,i)=>n>=0 && (!i || n>positions[i-1])));
  assert.match(html,/Android’s Reduce Motion/);assert.doesNotMatch(html,/Daily reward reset|Delete account|Change password/);
});
test('account email is read-only and unsupported security actions stay hidden',()=>{
  const html=render('account');assert.match(html,/settings-fixture@example.invalid/);assert.match(html,/Read-only/);
  assert.doesNotMatch(html,/Delete account|Change password|TextInput|Time zone/);
});
for(const [theme,scale] of [['theme_classic_blue',1],['theme_lavender_dreams',1.3],['theme_mint_breeze',1.6],['theme_cosmic_galaxy',2]])test('reward values and wallet remain distinct: '+theme,()=>{
  const html=render('rewards',{theme,scale});
  for(const label of ['85 of 200','115 left','275 pts','4:30 AM','Asia/Manila','6:15 AM','How task points work','20 / 30','Focus points this period','Focus session rules']) assert.ok(html.includes(label),label);
});
test('zero and capped rewards, failed reads and older backends have distinct presentations',()=>{
  assert.match(render('rewards',{tasks:{...taskData,taskPointsThisPeriod:0}}),/None earned yet/);
  assert.match(render('rewards',{tasks:{...taskData,taskPointsThisPeriod:200}}),/Limit reached/);
  const taskError=render('rewards',{tasks:null});assert.match(taskError,/Try again/);assert.match(taskError,/20 \/ 30/);
  const focusError=render('rewards',{focus:null});assert.match(focusError,/85 of 200/);assert.match(focusError,/Retry Focus points/);assert.match(focusError,/Focus session rules/);
  assert.match(render('reset',{tasks:{...taskData,rewardReset:null}}),/does not provide a verified reset time/);
});
test('reset details show actual pending time, provide Back to Rewards, and expose no write operation',()=>{
  const html=render('reset');for(const s of ['Back to Rewards','4:30 AM','6:15 AM','Asia/Manila'])assert.ok(html.includes(s));
  const zone='Asia/Manila';
  const timestamp=new Date(clock.effectiveAt).toLocaleString(undefined,{timeZone:zone});
  assert.ok(html.includes(timestamp+' ('+zone+')'));
  assert.ok(!html.includes('\uFFFD'));
  assert.doesNotMatch(html,/Save new time|Cancel pending change|Focus session rules/);
});
test('actual Settings callbacks follow route history and dismiss confirmation before signing out', async()=>{
  const calls=[],rows=new Map(),stack=['/student-profile'],slots=[];
  let cursor=0;
  const hooks={...React,useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return [slots[i],next=>{slots[i]=next;}];}};
  const themeItem=(id,code,name,owned,equipped)=>({id,code,name,kind:'theme',price:id==='1'?0:250,isActive:true,isDefault:id==='1',owned,equipped});
  const items=[themeItem('1','theme_classic_blue','Classic Blue',true,true),themeItem('2','theme_lavender_dreams','Lavender Dreams',true,false),themeItem('3','theme_mint_breeze','Mint Breeze',false,false)];
  const shop={data:{items,soundEffectsEnabled:true,balance:275},refresh:async()=>{},change:async action=>{
    await action({setSoundEffects:async value=>calls.push(['sound',value]),equip:async(kind,id)=>{
      calls.push(['equip',kind,id]);
      shop.data={...shop.data,items:shop.data.items.map(i=>({...i,equipped:i.id===id}))};return shop.data;
    }});return true;
  }};
  const files={
    'features/auth/provider.tsx':{useAuth:()=>({state:{user:{id:7,email:'test@example.invalid',timeZoneId:'Asia/Manila'}},session:{logout:()=>calls.push('logout')}})},
    'features/student-features/provider.tsx':{useStudentFeatures:()=>({shop})},
    'features/student-tasks/provider.tsx':{useStudentWorkspace:()=>({data:taskData,refresh:async()=>{}})},
    'features/student-focus/provider.tsx':{useStudentFocus:()=>({data:focusData,refresh:async()=>{}})},
    'features/student-settings/device-preferences.tsx':{useDevicePreferences:()=>({ready:true,reduceAnimations:false,haptics:true,set:(k,v)=>calls.push([k,v])})},
    'features/student-profile/motion.tsx':{useAccessibleMotion:()=>({reduced:false})},
    'theme/presentation.tsx':{useAppTheme:()=>palettes.theme_classic_blue},
    'features/student-settings/rows.tsx':{Group:({children})=>children,Row:p=>{rows.set(p.label,p);return null;}},
    'features/student-profile/v1-ui.tsx':{ProfileDialog:({children,footer,close})=>{rows.set('hardware modal back',{onPress:close});return React.createElement(React.Fragment,null,children,footer);}},
  };
  const router={canGoBack:()=>stack.length>1,back:()=>stack.pop(),push:route=>stack.push(route)};
  const r=createRenderer({files:Object.fromEntries(Object.entries(files).map(([k,v])=>[path.join(root,k),v])),modules:{react:hooks,
    'expo-router':{useFocusEffect(){},useRouter:()=>router},'react-native-safe-area-context':{SafeAreaView:native.View},'expo-status-bar':{StatusBar:()=>null},
    'react-native':{...native,Pressable:p=>{rows.set(p.accessibilityLabel,p);return React.createElement(native.Pressable,p);}},
  }});
  const Screen=r.loadComponent(path.join(root,'features/student-settings/screen.tsx')).SettingsPage;
  function draw(page){cursor=0;rows.clear();return renderToStaticMarkup(React.createElement(Screen,{page}));}
  stack.push('/student-settings');draw('main'); rows.get('Rewards').onPress();draw('rewards');
  rows.get('How task points work').onPress();rows.get('Focus session rules').onPress();
  const rules=draw('rewards');
  for(const text of ['20 points on time or 10 late','earns no additional points','three completed sessions','10 points each','count toward your streak','expire after 2 hours','extra time','Cancelled or expired','final break lasts 5 minutes','close the Focus Timer screen']) assert.ok(rules.includes(text),text);
  rows.get('Reset time').onPress();
  assert.deepEqual(stack,['/student-profile','/student-settings','/student-settings/rewards','/student-settings/reset']);
  draw('reset');rows.get('Back to Rewards').onPress();draw('rewards');rows.get('Back to Settings').onPress();draw('main');
  rows.get('Sound effects').onPress();rows.get('Vibration').onPress();rows.get('Reduce animations').onPress();
  assert.deepEqual(calls,[['sound',false],['haptics',false],['reduceAnimations',true]]);
  r.loadComponent(path.join(root,'features/shop/v2-operations.ts')).shopOperations.sync('ready',7);
  rows.get('Theme').onPress();draw('main');
  assert.equal(rows.get('Mint Breeze').disabled,true);rows.get('Mint Breeze').onPress();
  assert.equal(rows.get('Classic Blue').disabled,true);rows.get('Lavender Dreams').onPress();
  await new Promise(r=>setImmediate(r));assert.deepEqual(calls.slice(3),[['equip','theme','2']]);assert.equal(shop.data.balance,275);
  draw('main');rows.get('Sign out').onPress();draw('main');rows.get('hardware modal back').onPress();draw('main');assert.equal(rows.has('Stay signed in'),false);
  rows.get('Sign out').onPress();draw('main');rows.get('Stay signed in').onPress();assert.ok(!calls.includes('logout'));
  draw('main');rows.get('Sign out').onPress();draw('main');rows.get('Sign out').onPress();assert.ok(calls.includes('logout'));
});

test('app and device motion preferences independently suppress animation, including while the device setting loads',()=>{
  let app=false, ready=true, os=null;
  const hooks={...React,useCallback:fn=>fn,useState(initial){return [initial===null ? os : initial,()=>{}];},useEffect(){}};
  const r=createRenderer({files:{[path.join(root,'features/student-settings/device-preferences.tsx')]:{useDevicePreferences:()=>({owner:7,ready,reduceAnimations:app})}},
    modules:{react:hooks,'expo-router':{useFocusEffect(){}}}});
  const {useAccessibleMotion}=r.loadComponent(path.join(root,'features/student-profile/motion.tsx'));
  assert.equal(useAccessibleMotion().reduced,true);
  os=false;assert.equal(useAccessibleMotion().reduced,false);
  app=true;assert.equal(useAccessibleMotion().reduced,true);
  os=true;app=false;assert.equal(useAccessibleMotion().reduced,true);
  ready=false;os=false;assert.equal(useAccessibleMotion().reduced,true);
});

