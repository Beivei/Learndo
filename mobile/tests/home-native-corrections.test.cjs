const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {load}=require('./helpers/load-typescript.cjs');
const {React,native,createRenderer,renderToStaticMarkup,flattenStyle}=require('./helpers/render-ui.cjs');
const root=path.resolve(__dirname,'..'),src=path.join(root,'src');
const {taskRingArcs,ringPieces}=load(path.join(src,'components/progress-ring-model.ts'));
const {suggestMoodTask,moodCopy,moodOptions}=load(path.join(src,'features/student-mood/mood-model.ts'));
const {resetStillAllowed,completionCopy}=load(path.join(src,'features/student-focus/presentation-model.ts'));
const {verificationDigits}=load(path.join(src,'features/auth/code-input-model.ts'));
const {passwordFieldError,emailFieldError,passwordError}=load(path.join(src,'features/auth/validation.ts'));
const {createStressFeedback}=load(path.join(src,'features/student-mood/stress-feedback.ts'));
const now=new Date('2026-11-13T15:30:00Z'); // Friday 23:30 in Manila.
const task=(id,fields={})=>({id:String(id),title:'Synthetic task '+id,description:null,subjectName:null,subjectCode:null,priority:'normal',status:'pending',dueAt:'2026-11-16T16:00:00Z',createdAt:'2026-11-01T00:00:00Z',timeZone:'Asia/Manila',deletedAt:null,sharedSource:null,...fields});
for(const [done,total] of [[0,0],[0,10],[1,10],[2,10],[9,10],[10,10],[1,10000],[9999,10000]]) test(`smooth ring geometry ${done}/${total}`,()=>{
 const arcs=taskRingArcs(done,total,'green','pale'),pieces=ringPieces(arcs);
 assert.ok(pieces.every(p=>p.sweep>0&&p.sweep<=180||p.sweep===360));
 if(!total)assert.deepEqual(arcs,[]);else if(done===0||done===total)assert.equal(arcs[0].sweep,360);else{
  const gap=360-arcs.reduce((n,a)=>n+a.sweep,0);assert.ok(gap>0&&gap<=10);
  assert.ok(Math.abs((arcs[0].sweep+gap/2)/360-done/total)<1e-12);
 }
});
test('ring uses clipped native circular borders and no rectangular slice rasterization',()=>{
 const r=createRenderer(),Ring=r.loadComponent(path.join(src,'components/progress-ring.tsx')).ProgressRing;
 const html=renderToStaticMarkup(React.createElement(Ring,{size:80,stroke:5,arcs:taskRingArcs(2,10,'green','pale')}));
 assert.ok(html.includes('ring-arc'));assert.ok(html.includes('&quot;borderRadius&quot;:40'));assert.equal(html.includes('ringStroke'),false);
});
test('Energized reuses Dashboard High reservation while excluding overdue, completed and deleted tasks',()=>{
 const records=[task(1,{dueAt:'2026-11-13T16:00:00Z'}),task(2,{priority:'high',dueAt:'2026-12-01T00:00:00Z'}),task(3,{priority:'high',dueAt:'2026-11-01T00:00:00Z'}),task(4,{priority:'high',status:'completed'}),task(5,{priority:'high',deletedAt:'2026-11-01T00:00:00Z'})];
 assert.equal(suggestMoodTask('focused',records,now,'Asia/Manila').task.id,'2');
});
test('Unmotivated uses three local calendar days rather than 72 hours and excludes High priority',()=>{
 const records=[task(1,{dueAt:'2026-11-15T16:10:00Z'}),task(2,{dueAt:'2026-11-15T15:59:00Z'}),task(3,{priority:'high'})];
 assert.equal(suggestMoodTask('unmotivated',records,now,'Asia/Manila').task.id,'1');
 assert.equal(suggestMoodTask('unmotivated',records,new Date('2026-11-13T16:00:00Z'),'Asia/Manila').kind,'unsuitable');
});
test('suggestions distinguish unloaded, empty and ineligible lists and use deterministic ties',()=>{
 assert.equal(suggestMoodTask('focused',null,now,'Asia/Manila').kind,'unavailable');
 assert.equal(suggestMoodTask('focused',[],now,'Asia/Manila').kind,'empty');
 assert.equal(suggestMoodTask('focused',[task(1,{dueAt:'unreadable'})],now,'Asia/Manila').kind,'unsuitable');
 assert.equal(suggestMoodTask('unmotivated',[task(2),task(1)],now,'Asia/Manila').task.id,'1');
 assert.equal(moodCopy('focused',{kind:'unavailable'}).heading,'Tasks couldn’t load');
 assert.equal(moodCopy('tired',null).body,'It’s okay to rest. Take the time you need.');
 assert.deepEqual(moodOptions.map(m=>m.code),['focused','tired','stressed','unmotivated']);assert.equal(moodOptions[0].label,'Energized');
});
const focus={receivedAt:1000,serverNow:'2026-11-19T00:00:00Z',session:{id:'12',status:'running',remainingSeconds:1200,expiresAt:'2026-11-19T02:00:00Z'}};
test('Reset is guarded against accidental, stale, completed and expired confirmation',()=>{
 assert.equal(resetStillAllowed(focus,'12',1000,1200),false);assert.equal(resetStillAllowed(focus,'12',1000,1400),true);
 assert.equal(resetStillAllowed(focus,'other',1000,1400),false);assert.equal(resetStillAllowed({...focus,session:{...focus.session,status:'completed'}},'12',1000,1400),false);
 assert.equal(resetStillAllowed(focus,'12',1000,1201000),false);
 assert.equal(resetStillAllowed({...focus,session:{...focus.session,status:'paused',expiresAt:'2026-11-19T00:00:01Z'}},'12',1000,3000),false);
});
test('completion copy never invents awards from aggregate balances or unknown notices',()=>{
 assert.equal(completionCopy('Focus complete. +10 points. A short break is ready when you are.'),'Points gained: 10');
 assert.equal(completionCopy('Focus complete. Daily Focus points limit reached; your productive day is still recorded.'),'Point cap reached.');
 assert.equal(completionCopy(null),'Points already recorded.');assert.equal(completionCopy('unrecognized +50'),'Points already recorded.');
});
test('OTP sanitizer handles typing, six-digit paste, replacement, deletion and nonnumeric input',()=>{
 for(const [input,expected]of[['',''],['1','1'],['123456','123456'],['654321','654321'],['65432','65432'],['12x34','1234'],['12 34 56','123456'],['1234567','123456']])assert.equal(verificationDigits(input),expected);
});
for(const kind of['registration','recovery'])test(`${kind} OTP has one nonpainting native editor, six visual digits and explicit submit`,()=>{
 const nodes=new Map(),inputs=[];const r=createRenderer({modules:{'react-native':{...native,Pressable:p=>{nodes.set(p.testID,p);return React.createElement('div',null,p.children);},TextInput:p=>{inputs.push(p);return null;},View:p=>React.createElement('div',null,p.children)}}});
 const C=r.loadComponent(path.join(src,'features/auth/six-code-input.tsx')).SixCodeInput;let changed=[],submitted=0;
 const html=renderToStaticMarkup(React.createElement(C,{id:'entry',inputId:'native',boxPrefix:'box-',labelId:'label',label:'Six-digit code',code:'123456',disabled:false,invalid:false,registration:kind==='registration',onCode:v=>changed.push(v)}));
 assert.equal(inputs.length,1);const p=inputs[0];assert.equal(flattenStyle(p.style).opacity,0);assert.equal(p.selection,undefined);assert.equal(p.caretHidden,true);assert.equal(p.selectionColor,'transparent');
 assert.equal(p.contextMenuHidden,false);assert.equal(p.autoComplete,'one-time-code');assert.equal(p.editable,true);assert.equal(nodes.get('entry').accessible,true);
 p.onChangeText('654321');p.onChangeText('65432');p.onChangeText('');p.onSubmitEditing();assert.deepEqual(changed,['654321','65432','']);assert.equal(submitted,0);
 assert.equal((html.match(/>\d<\/span>/g)||[]).length,6);
});
test('password presentation has exact approved wording without changing the existing policy',()=>{
 assert.equal(passwordFieldError('short'),'Password must be at least 15 characters.');assert.equal(passwordFieldError('p'.repeat(129)),'Password must not exceed 128 characters.');
 for(const password of ['p'.repeat(15),'p'.repeat(128),'😀'.repeat(15),'  a long passphrase  '])assert.equal(!!passwordFieldError(password),!!passwordError(password));
 assert.equal(emailFieldError(''),'Enter your email address.');assert.equal(emailFieldError('a@invalid'),'Enter a valid email address.');
});
function scheduler(){let at=0,next=0,queue=new Map(),created=[],errors=0;
 const adapter={later(fn,ms){const id=++next;queue.set(id,{fn,at:at+ms});return id;},cancel(id){queue.delete(id);},async create(code){const v={code,played:0,stopped:0,faded:0,play(){v.played++;},stop(){v.stopped++;},fadeOut(ms){v.faded=ms;}};created.push(v);return v;}};
 return{adapter,created,control:createStressFeedback(adapter,()=>errors++),get errors(){return errors;},get pending(){return queue.size;},async advance(ms){const until=at+ms;while(true){const entry=[...queue].sort((a,b)=>a[1].at-b[1].at)[0];if(!entry||entry[1].at>until)break;at=entry[1].at;queue.delete(entry[0]);entry[1].fn();await Promise.resolve();await Promise.resolve();}at=until;}};
}
test('approved feedback honors separate sound offsets and disabled sound schedules nothing',async()=>{
 const f=scheduler();f.control.tap('stress_slime',false);assert.equal(f.pending,0);f.control.tap('stress_coffee_cup',true);assert.equal(f.pending,0);
 f.control.tap('stress_slime',true);await f.advance(99);assert.equal(f.created.length,0);await f.advance(1);assert.equal(f.created[0].played,1);
 f.control.tap('stress_pancake',true);await f.advance(189);assert.equal(f.created.length,1);await f.advance(1);assert.equal(f.created[1].code,'stress_pancake');f.control.stop();assert.equal(f.pending,0);assert.ok(f.created.every(v=>v.stopped===1));
});
test('feedback caps pending and active voices, releases oldest and cleans all scheduled work',async()=>{
 const f=scheduler();for(let i=0;i<8;i++)f.control.tap('stress_slime',true);await f.advance(100);assert.equal(f.created.length,3);
 f.control.tap('stress_pancake',true);assert.equal(f.created[0].faded,10);f.control.stop();await f.advance(2000);assert.equal(f.pending,0);assert.equal(f.created.length,3);
});
test('asynchronous native loading after background cleanup cannot play',async()=>{
 let finish,played=0,stopped=0;const f=scheduler();f.adapter.create=()=>new Promise(r=>finish=r);
 f.control.tap('stress_slime',true);await f.advance(100);f.control.stop();finish({play(){played++;},stop(){stopped++;},fadeOut(){}});await Promise.resolve();assert.equal(played,0);assert.equal(stopped,1);
});
test('approved WAV payloads remain byte identical with the approved extended five-sound set',()=>{
 const dir=path.join(root,'assets/stress-break-approved');for(const [file,bytes,hash]of[['slime_bloop_v4B.wav',28268,'1C7390F8AB8AB5DAC65A400C262A5884977FD0448789338EE61B228664FF0C20'],['pancake_cushion_pat_v4C.wav',26504,'07E89C32F511415C4B33DA2FADAEC64FC8D9FD2782F5994143D43BC5E4604420']]){
  const data=fs.readFileSync(path.join(dir,file));assert.equal(data.length,bytes);assert.equal(crypto.createHash('sha256').update(data).digest('hex').toUpperCase(),hash);
 }assert.equal(fs.readdirSync(dir).filter(n=>n.endsWith('.wav')).length,5);
});
const themes=['theme_classic_blue','theme_lavender_dreams','theme_mint_breeze','theme_cosmic_galaxy'];
for(const theme of themes)for(const fontScale of[1,1.3,1.6,2])test(`source presentation matrix ${theme} text ${fontScale*100}%`,()=>{
 const {uiColors}=load(path.join(src,'theme/ui-tokens.ts')),colors=uiColors(theme),nodes=[];
 const r=createRenderer({files:{[path.join(src,'theme/presentation.tsx')]:{useAppTheme:()=>({code:theme})}},modules:{'expo-router':{useFocusEffect(){}},'react-native-safe-area-context':{SafeAreaView:native.View},'react-native':{...native,useWindowDimensions:()=>({width:320,height:640,fontScale,scale:3}),View:p=>{nodes.push(p);return React.createElement('div',null,p.children);}}}});
 const Focus=r.loadComponent(path.join(src,'features/student-focus/focus-view.tsx')).FocusView;
 const html=renderToStaticMarkup(React.createElement(Focus,{mode:'running',left:1493,busy:false,awake:false,resetOpen:false,completion:'',hint:'',onBack(){},onPrimary(){},onSecondary(){},onAwake(){},onResetClose(){},onResetConfirm(){}}));
 assert.ok(html.includes('24:53'));assert.ok(html.includes('Pause'));assert.ok(html.includes('Reset'));assert.ok(!html.includes('Hourly'));assert.ok(!html.includes('Custom'));
 assert.ok(nodes.some(p=>flattenStyle(p.style).backgroundColor===colors.background));
 const actions=nodes.find(p=>p.testID==='focus-action-bar');assert.equal(flattenStyle(actions.style).flexDirection,fontScale>=1.6?'column':'row');
 const Mood=r.loadComponent(path.join(src,'features/student-mood/mood-dialog.tsx')).MoodDialog;
 const moodHtml=renderToStaticMarkup(React.createElement(Mood,{stage:'select',selected:null,choice:null,result:null,cooldown:0,busy:false,error:null,now:new Date(),onSelect(){},onContinue(){},onClose(){},onSuggest(){},onTask(){},onTasks(){},onBreak(){},onRetry(){}}));assert.ok(moodHtml.includes('Energized'));assert.ok(moodHtml.includes('Continue'));
 const Stress=r.loadComponent(path.join(src,'features/student-mood/stress-view.tsx')).StressView;
 const stressHtml=renderToStaticMarkup(React.createElement(Stress,{stage:'ready',code:'stress_slime',owned:['stress_coffee_cup','stress_slime'],left:null,busy:false,active:true,sound:false,haptics:false,preferencesReady:true,masterSound:false,error:null,onClose(){},onStart(){},onSelect(){},onTap(){},onPreference(){},onRetry(){}}));assert.ok(stressHtml.includes('Slime'));assert.ok(stressHtml.includes('Start break'));assert.ok(!stressHtml.includes('Marshmallow'));assert.ok(!stressHtml.includes('Pop It'));

});

test('unavailable Focus disables actions without claiming an in-flight submission',()=>{
 const {uiColors}=load(path.join(src,'theme/ui-tokens.ts'));const nodes=[];
 const r=createRenderer({files:{[path.join(src,'components/ui.tsx')]:{useUiColors:()=>uiColors('theme_classic_blue'),Copy:p=>React.createElement('span',null,p.children),Button:p=>{nodes.push(p);return null;}}},modules:{'react-native-safe-area-context':{SafeAreaView:native.View}}});
 const C=r.loadComponent(path.join(src,'features/student-focus/focus-view.tsx')).FocusView;renderToStaticMarkup(React.createElement(C,{mode:'idle',left:1500,busy:false,actionsDisabled:true,awake:false,resetOpen:false,completion:'',hint:'',onBack(){},onPrimary(){},onSecondary(){},onAwake(){},onResetClose(){},onResetConfirm(){}}));const start=nodes.find(p=>p.label==='Start focus');assert.equal(start.disabled,true);assert.equal(start.busy,false);
});
