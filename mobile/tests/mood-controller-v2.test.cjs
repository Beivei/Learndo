const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {React,native,createRenderer}=require('./helpers/render-ui.cjs');
const root=path.resolve(__dirname,'../src'),tick=()=>new Promise(r=>setImmediate(r));
function fixture(t,initial={}){
 let cursor=0,dirty=false,effects=[],tree;const slots=[],calls=[],listeners=new Set();
 const hooks={...React,
  useState(value){const i=cursor++;if(!(i in slots))slots[i]=typeof value==='function'?value():value;return[slots[i],next=>{const value=typeof next==='function'?next(slots[i]):next;if(!Object.is(value,slots[i])){slots[i]=value;dirty=true;}}];},
  useRef(value){const i=cursor++;return slots[i]??(slots[i]={current:value});},
  useMemo(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((v,n)=>!Object.is(v,old.deps[n])))slots[i]={value:fn(),deps};return slots[i].value;},
  useCallback(fn,deps){return hooks.useMemo(()=>fn,deps);},
  useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||!deps||deps.some((v,n)=>!Object.is(v,old.deps?.[n]))){slots[i]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn();});}},
 };
 const date='2026-11-19T04:00:00Z';let data={localDate:'2026-11-19',choice:null,dismissed:false,serverNow:date,receivedAt:performance.now(),stressBreakStartedAt:null,stressAvailableAt:null,cooldownSeconds:0,stressObjectCode:null,notice:null,...initial};
 let failure=false;const remote={get data(){return data;},busy:false,error:null,refresh:async()=>{calls.push('read');},change:async fn=>{if(failure){remote.error='Uncertain result. Refresh first.';data=null;throw Error('synthetic lost reply');}return fn(api).then(()=>true);}};
 const api={choose:async choice=>{calls.push('choose:'+choice);data={...data,choice};return data;},act:async action=>{calls.push(action);if(action==='dismiss')data={...data,dismissed:true};if(action==='stress-cancel')data={...data,stressBreakStartedAt:null,stressObjectCode:null};if(action==='stress-complete')data={...data,stressBreakStartedAt:null,stressObjectCode:null,cooldownSeconds:1800};return data;},start:async surprise=>{calls.push('start:'+surprise);data={...data,stressBreakStartedAt:date,stressObjectCode:'stress_slime',receivedAt:performance.now()};return data;}};
 const shop={data:{soundEffectsEnabled:false,appearance:{stressObject:null},items:[{id:'7',code:'stress_slime',kind:'stressObject',owned:false,isActive:true}]},busy:false,error:null,refresh:async()=>{calls.push('shop-read');},change:async fn=>{await fn({equip:async(kind,id)=>calls.push('equip:'+id)});}};
 const tasks={data:{tasks:[]},error:null,busy:false,refresh:async()=>{calls.push('task-read');}};
 const r=createRenderer({files:{
  [path.join(root,'theme/presentation.tsx')]:{useAppTheme:()=>({code:'theme_classic_blue'})},
  [path.join(root,'features/student-mood/provider.tsx')]:{useStudentMood:()=>remote},
  [path.join(root,'features/student-tasks/provider.tsx')]:{useStudentWorkspace:()=>tasks},
  [path.join(root,'features/student-features/provider.tsx')]:{useStudentFeatures:()=>({shop})},
  [path.join(root,'features/auth/provider.tsx')]:{useAuth:()=>({state:{user:{id:42,timeZoneId:'Asia/Manila'}}})},
  [path.join(root,'features/student-mood/stress-feedback-native.ts')]:{useStressPreferences:()=>({sound:false,haptics:false,ready:true,set(){}}),useStressFeedback:()=>({tap(){calls.push('audio');},stop(){},error:null})},
 },modules:{react:hooks,'react-native-safe-area-context':{SafeAreaView:native.View},'expo-router':{useFocusEffect:fn=>hooks.useEffect(fn,[fn]),useRouter:()=>({navigate:route=>calls.push('navigate:'+route)})},'react-native':{...native,AppState:{currentState:'active',addEventListener(_name,fn){listeners.add(fn);return{remove(){listeners.delete(fn);}};}}}}});
 const Component=r.loadComponent(path.join(root,'features/student-mood/mood-panel.tsx')).StudentMoodPanel;
 function render(){for(let n=0;n<20;n++){cursor=0;dirty=false;effects=[];tree=Component({now:new Date(date)});effects.forEach(fn=>fn());if(!dirty)return tree;}throw Error('Controller failed to stabilize');}
 function find(name){render();return React.Children.toArray(tree.props.children).find(e=>e.type?.name===name)?.props;}
 t.after(()=>{for(const slot of slots)slot?.cleanup?.();});
 return{calls,remote,shop,tasks,render,find,get data(){return data;},set data(v){data=v;},set failure(v){failure=v;},background(value){for(const fn of listeners)fn(value);}};
}
test('actual Mood controller selects locally, confirms only on Continue and prevents double submission',async t=>{
 const f=fixture(t);let p=f.find('MoodDialog');assert.equal(p.stage,'select');p.onSelect('stressed');p=f.find('MoodDialog');assert.equal(p.selected,'stressed');assert.equal(f.calls.some(c=>c.startsWith('choose')),false);
 p.onContinue();p.onContinue();await tick();p=f.find('MoodDialog');assert.equal(p.stage,'recommend');assert.equal(f.data.choice,'stressed');assert.equal(f.calls.filter(c=>c==='choose:stressed').length,1);
 p.onClose();assert.equal(f.find('MoodDialog'),undefined);assert.equal(f.data.choice,'stressed');assert.equal(f.calls.includes('dismiss'),false);
});
test('Select dismissal records only existing daily dismissal and never submits a choice',async t=>{
 const f=fixture(t);f.find('MoodDialog').onClose();await tick();assert.equal(f.data.dismissed,true);assert.equal(f.find('MoodDialog'),undefined);assert.equal(f.calls.includes('dismiss'),true);assert.equal(f.data.choice,null);
});
test('saved mood does not re-prompt, and only same-day Stressed exposes the shortcut',t=>{
 for(const choice of['focused','tired','unmotivated','stressed']){const f=fixture(t,{choice});assert.equal(f.find('MoodDialog'),undefined);const tree=f.render();const shortcut=React.Children.toArray(tree.props.children).find(e=>e.props.testID==='home-stress-shortcut');assert.equal(!!shortcut,choice==='stressed');}
});
test('actual suggestion controller distinguishes task-load failure and never marks a task complete',async t=>{
 const f=fixture(t);f.find('MoodDialog').onSelect('focused');f.find('MoodDialog').onContinue();await tick();f.tasks.data=null;f.tasks.error='offline';f.find('MoodDialog').onSuggest();let p=f.find('MoodDialog');assert.equal(p.result.kind,'unavailable');p.onRetry();assert.equal(f.calls.includes('task-read'),true);assert.equal(f.calls.some(c=>/complete|reward|equip/.test(c)),false);
});
test('Stress uses actual ownership, explicit server start and early exit without completion',async t=>{
 const f=fixture(t,{choice:'stressed'});const tree=f.render(),shortcut=React.Children.toArray(tree.props.children).find(e=>e.props.testID==='home-stress-shortcut');shortcut.props.onPress();let p=f.find('StressView');assert.deepEqual(p.owned,['stress_slime']);p.onSelect('stress_slime');assert.ok(f.calls.includes('equip:null'));assert.equal(f.calls.some(c=>c.startsWith('purchase:')),false);
 p.onStart(false);p.onStart(false);await tick();p=f.find('StressView');assert.equal(p.stage,'playing');assert.equal(f.calls.filter(c=>c==='start:false').length,1);p.onClose();await tick();assert.equal(f.find('StressView'),undefined);assert.equal(f.calls.includes('stress-cancel'),true);assert.equal(f.calls.includes('stress-complete'),false);assert.equal(f.data.cooldownSeconds,0);
});
test('active Stress completion runs once at actual server deadline and uses authoritative cooldown',async t=>{
 const f=fixture(t,{choice:'stressed',stressBreakStartedAt:'2026-11-19T03:59:44Z',stressObjectCode:'stress_pancake'});f.render();await tick();let p=f.find('StressView');assert.equal(p.stage,'complete');assert.equal(f.calls.filter(c=>c==='stress-complete').length,1);f.render();assert.equal(f.calls.filter(c=>c==='stress-complete').length,1);assert.equal(f.data.cooldownSeconds,1800);
});
test('backgrounding removes the active presentation without cancelling or resetting the server round',t=>{
 const f=fixture(t,{choice:'stressed',stressBreakStartedAt:'2026-11-19T04:00:00Z',stressObjectCode:'stress_slime'});assert.equal(f.find('StressView').stage,'playing');f.background('background');assert.equal(f.find('StressView'),undefined);assert.equal(f.calls.includes('stress-cancel'),false);f.background('active');assert.equal(f.find('StressView').stage,'playing');
});
test('uncertain start blocks another write and refresh is read-only',async t=>{
 const f=fixture(t,{choice:'stressed'}),tree=f.render();React.Children.toArray(tree.props.children).find(e=>e.props.testID==='home-stress-shortcut').props.onPress();f.failure=true;f.find('StressView').onStart(false);await tick();let p=f.find('StressView');assert.ok(p.error);p.onStart(false);p.onRetry();await tick();assert.equal(f.calls.some(c=>c.startsWith('start:')),false);assert.equal(f.calls.includes('read'),true);
});
