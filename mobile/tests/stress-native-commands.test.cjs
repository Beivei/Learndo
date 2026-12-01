const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {React,native,createRenderer}=require('./helpers/render-ui.cjs');
const root=path.resolve(__dirname,'../src');
// Execute the actual art components with controlled hooks/animation commands.
// This verifies JS interaction and cleanup, not Android rendering/audio timing.
function fixture(t,name,{reduced=false,playing=false}={}){
 let cursor=0,dirty=false,effects=[],tree,now=0,next=0;const slots=[],timers=new Map(),commands=[],events=[];
 const motion={active:true,reduced};let props={interactive:true,disabled:false,size:240,playing,onTap:(...a)=>events.push(a)};
 const hooks={...React,useState(v){const i=cursor++;if(!(i in slots))slots[i]=typeof v==='function'?v():v;return[slots[i],n=>{const v=typeof n==='function'?n(slots[i]):n;if(!Object.is(v,slots[i])){slots[i]=v;dirty=true;}}];},useRef(v){const i=cursor++;return slots[i]??(slots[i]={current:v});},useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((v,n)=>!Object.is(v,old.deps[n]))){slots[i]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn();});}}};
 function command(kind,args){const item={kind,args,starts:0,stops:0,start(){item.starts++;},stop(){item.stops++;}};commands.push(item);return item;}
 const Animated={...native.Animated,timing:(value,config)=>command('timing',{value,...config}),delay:ms=>command('delay',ms),sequence:children=>command('sequence',children),loop:child=>command('loop',child)};
 t.mock.method(performance,'now',()=>now);t.mock.method(global,'setTimeout',(fn,ms)=>{timers.set(++next,{fn,ms});return next;});t.mock.method(global,'clearTimeout',id=>timers.delete(id));
 const r=createRenderer({files:{[path.join(root,'features/student-profile/motion.tsx')]:{useAccessibleMotion:()=>motion},[path.join(root,'components/ui.tsx')]:{useUiColors:()=>({action:'#2142B1'})},[path.join(root,'features/student-profile/stress-approved-art.tsx')]:{DecorativePop:()=>null}},modules:{react:hooks,'react-native':{...native,Animated,Easing:{cubic:v=>v,inOut:v=>v,out:v=>v}}}});
 const Component=r.loadComponent(path.join(root,'features/student-profile/stress-new-art.tsx'))[name];
 function render(){for(let n=0;n<10;n++){cursor=0;dirty=false;effects=[];tree=Component(props);effects.forEach(fn=>fn());if(!dirty)return tree;}throw Error('Unstable art fixture');}
 function buttons(){const found=[];function walk(e){if(!e||typeof e!=='object')return;if(e.type===native.Pressable)found.push(e);React.Children.forEach(e.props?.children,walk);}walk(render());return found;}
 function cleanup(){slots.forEach(s=>s?.cleanup?.());}t.after(cleanup);
 return{commands,events,timers,motion,render,buttons,cleanup,set now(v){now=v;},update(v){props={...props,...v};render();},tap(i=0){buttons()[i].props.onPress({nativeEvent:{locationX:40,locationY:50}});render();}};
}
test('actual Marshmallow schedules one breathing loop, exact deformation/face commands and throttled taps',t=>{
 const f=fixture(t,'MarshmallowArt');f.render();assert.equal(f.commands.filter(c=>c.kind==='loop'&&c.starts===1).length,1);f.tap();f.tap();assert.equal(f.events.length,1);
 const sequences=f.commands.filter(c=>c.kind==='sequence'&&c.starts===1);const body=sequences.filter(c=>c.args.length===4);assert.equal(body.length,2);
 for(const s of body)assert.equal(s.args.reduce((n,c)=>n+c.args.duration,0),1050);assert.ok(f.commands.some(c=>c.kind==='delay'&&c.args===600));
 f.now=140;f.tap();assert.equal(f.events.length,2);assert.ok(body.every(s=>s.stops>0));f.cleanup();assert.equal(f.timers.size,0);assert.ok(f.commands.find(c=>c.kind==='loop').stops>0);
});
test('actual Marshmallow Reduced Motion keeps feedback callback but no squish or breathing loop',t=>{
 const f=fixture(t,'MarshmallowArt',{reduced:true});f.tap();assert.equal(f.events.length,1);assert.equal(f.commands.filter(c=>c.kind==='loop').length,0);assert.equal(f.commands.filter(c=>c.kind==='sequence'&&c.args.length===4).length,0);
 assert.ok(f.commands.some(c=>c.kind==='timing'&&c.args.toValue===.8));f.motion.active=false;f.render();f.now=500;f.tap();assert.equal(f.events.length,1);assert.equal(f.timers.size,0);
});
test('actual Pop It runs independent FIFO inward/outward commands, exact durations and accessible targets',t=>{
 const f=fixture(t,'PopItArt',{playing:true});assert.equal(f.buttons().length,12);assert.ok(f.buttons().every(b=>b.props.style.width>=56&&b.props.style.height>=56));
 f.tap(0);f.now=60;f.tap(1);f.now=120;f.tap(0);assert.equal(f.events.length,2);f.tap(2);assert.deepEqual(f.events,[['inward',false],['inward',false],['inward',false],['outward',true]]);
 assert.equal(f.buttons()[0].props.disabled,false);assert.equal(f.buttons()[1].props.disabled,true);assert.equal(f.buttons()[2].props.disabled,true);
 const durations=f.commands.filter(c=>c.kind==='sequence'&&c.starts).map(s=>s.args.reduce((n,c)=>n+c.args.duration,0));assert.deepEqual(durations,[260,260,260,420]);
 f.update({disabled:true});assert.equal(f.timers.size,0);assert.ok(f.commands.filter(c=>c.kind==='sequence'&&c.starts).every(c=>c.stops>0));f.now=500;f.tap(3);assert.equal(f.events.length,4);
});
test('actual Pop It Reduced Motion uses opacity feedback and stops on background',t=>{
 const f=fixture(t,'PopItArt',{reduced:true});f.tap();assert.equal(f.events.length,1);assert.ok(f.commands.some(c=>c.kind==='timing'&&c.args.toValue===.75));assert.ok(f.buttons().every(b=>b.props.children.props.style.transform.length===0));
 f.motion.active=false;f.render();assert.equal(f.timers.size,0);assert.ok(f.commands.filter(c=>c.kind==='sequence'&&c.starts).every(c=>c.stops>0));
});
test('noninteractive exact-art thumbnails cannot initiate gameplay or feedback',t=>{
 for(const name of['MarshmallowArt','PopItArt']){const f=fixture(t,name);f.update({interactive:false});assert.equal(f.buttons().length,0);assert.equal(f.events.length,0);}
});
