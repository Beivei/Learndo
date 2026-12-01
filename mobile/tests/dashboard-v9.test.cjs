const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {load}=require('./helpers/load-typescript.cjs');
const {React,native,createRenderer,renderToStaticMarkup,flattenStyle}=require('./helpers/render-ui.cjs');
const root=path.resolve(__dirname,'../src'),src=p=>path.join(root,p),model=load(src('features/student-tasks/home-model.ts'));
const {visibleTasks}=load(src('features/tasks/model.ts')),{palettes,contrastRatio}=load(src('theme/palettes.ts')),{uiColors}=load(src('theme/ui-tokens.ts'));
const now=new Date('2026-11-17T04:00:00Z'),zone='Asia/Manila',noop=()=>{},tick=()=>new Promise(r=>setImmediate(r));
function task(id,extra={}){return {id:String(id),title:'Actual task '+id,description:null,subjectCode:null,subjectName:null,priority:'normal',status:'pending',timeZone:zone,dueAt:'2026-11-17T12:00:00Z',dueTimeIsDefault:false,originalDueAt:'2026-11-17T12:00:00Z',originalDueWeekStart:'2026-11-16',completedAt:null,deletedAt:null,createdAt:'2026-11-16T00:00:00Z',updatedAt:'2026-11-16T00:00:00Z',...extra};}
function meeting(id,extra={}){return {id:String(id),courseCode:'ACT'+id,courseName:'Actual subject '+id,professorName:null,dayOfWeek:2,startTime:'13:00',endTime:'14:00',room:'Room '+id,source:'manual',createdAt:'2026-11-16T00:00:00Z',...extra};}
const workspace=(tasks=[])=>({tasks,pointsBalance:12345,taskPointsThisPeriod:40,rewardDate:'2026-11-16',serverNow:now.toISOString(),notice:null});
const profile={name:'Actual Account Name',localDate:'2026-11-17',serverNow:now.toISOString(),streak:{current:7,longest:11,restoresRemaining:2,restoreMonth:'2026-11-01',restorableDates:['2026-11-16']},badges:[],notice:null};
const resource=data=>({data,busy:false,error:null,refresh:noop});
function props(extra={}){return {name:'Actual Account Name',workspace:resource(workspace([task(1)])),schedule:resource({classes:[meeting(1)],timeZone:zone}),profile:resource(profile),now,zone,onProfile:noop,onTasks:noop,onSchedule:noop,onTask:noop,onClass:noop,onGroups:noop,onRefresh:noop,focusEntry:React.createElement('span',null,'Existing Focus entry'),moodPanel:React.createElement('span',null,'Existing Mood and Stress controls'),...extra};}
function view(extra={},theme='theme_classic_blue',interactive=false){
 const nodes=new Map(),all=[];let status,focus,si=0,ri=0;const slots=[],refs=[];
 const hooks={...React,useState:initial=>{const i=si++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v];},useRef:initial=>{const i=ri++;return refs[i]??(refs[i]={current:initial});},useMemo:f=>f(),useCallback:f=>f};
 function host(name,tag='div'){return function Host(p){if(p.testID)nodes.set(p.testID,p);all.push({name,p});const body=typeof p.children==='function'?p.children({pressed:false}):p.children;return React.createElement(tag,{'data-native':name,'data-testid':p.testID,'data-style':p.style?JSON.stringify(flattenStyle(p.style)):undefined,'aria-label':p.accessibilityLabel,'aria-expanded':p.accessibilityState?.expanded,role:p.accessibilityRole==='progressbar'?'progressbar':undefined,disabled:tag==='button'?p.disabled:undefined},body);};}
 const modules={'expo-router':{useFocusEffect:f=>focus=f},'react-native':{...native,View:host('View'),Text:host('Text','span'),Pressable:host('Pressable','button'),ScrollView:host('ScrollView','section'),RefreshControl:host('RefreshControl')},'expo-status-bar':{StatusBar:p=>{status=p.style;all.push({name:'StatusBar',p});return null;}},'react-native-safe-area-context':{SafeAreaView:host('SafeAreaView')},'@expo/vector-icons/Ionicons':p=>React.createElement('i',{'data-icon':p.name,'aria-hidden':true})};
 if(interactive)modules.react=hooks;
 const r=createRenderer({files:{[src('theme/presentation.tsx')]:{useAppTheme:()=>palettes[theme]}},modules});const {StudentHomeView}=r.loadComponent(src('features/student-tasks/home-view.tsx'));const p=props(extra);
 return {nodes,all,p,status:()=>status,focus:()=>focus(),html:()=>{si=0;ri=0;nodes.clear();all.length=0;return renderToStaticMarkup(React.createElement(StudentHomeView,p));}};
}

test('overall progress uses all authorized nondeleted private and linked tasks, not preview/points',()=>{
 const rows=[task(1,{status:'completed'}),task('custom:2',{sharedSource:{kind:'custom'}}),task('section:3',{status:'inProgress',dueAt:'2026-11-16T00:00:00Z'}),task(4,{deletedAt:'2026-11-16T00:00:00Z'})];const m=model.homeTasks(rows,now);assert.deepEqual([m.completed,m.pending,m.total,m.overdue],[1,2,3,1]);assert.deepEqual(m.selected.map(t=>t.id),['custom:2']);
});
test('V9 reserves two nearest High Priority slots only on Dashboard',()=>{
 const rows=[task('early',{dueAt:'2026-11-17T05:00:00Z'}),task('high-later',{priority:'high',dueAt:'2026-11-19T00:00:00Z'}),task('high-nearer',{priority:'high',dueAt:'2026-11-18T00:00:00Z'})];assert.deepEqual(model.homeTasks(rows,now).selected.map(t=>t.id),['high-nearer','high-later','early']);assert.deepEqual(visibleTasks(rows,'pending',null).map(t=>t.id),['early','high-nearer','high-later']);
});
test('third High Priority may naturally fill remaining slots and all-high lists still show five',()=>{
 const rows=Array.from({length:7},(_,i)=>task(i+1,{priority:'high',dueAt:new Date(now.getTime()+(i+1)*3600000).toISOString()}));const result=model.homeTasks(rows,now).selected;assert.equal(result.length,5);assert.equal(new Set(result.map(t=>t.id)).size,5);assert.deepEqual(result.map(t=>t.id),['1','2','3','4','5']);
});
test('no High Priority selects earliest five and short lists stay short',()=>{
 const rows=Array.from({length:7},(_,i)=>task(i+1,{dueAt:new Date(now.getTime()+(7-i)*3600000).toISOString()}));assert.deepEqual(model.homeTasks(rows,now).selected.map(t=>t.id),['7','6','5','4','3']);assert.equal(model.homeTasks(rows.slice(0,2),now).selected.length,2);
});
test('preview ties are deterministic by createdAt then ID, without mutating source',()=>{
 const rows=Object.freeze([Object.freeze(task('b')),Object.freeze(task('a')),Object.freeze(task('older',{createdAt:'2026-11-15T00:00:00Z'}))]);assert.deepEqual(model.homeTasks(rows,now).selected.map(t=>t.id),['older','a','b']);assert.deepEqual(rows.map(t=>t.id),['b','a','older']);
});
test('overdue boundary is strict and completed/overdue tasks never enter upcoming preview',()=>{
 const rows=[task('at',{dueAt:now.toISOString()}),task('past',{dueAt:new Date(now.getTime()-1).toISOString()}),task('done',{status:'completed'})];const result=model.homeTasks(rows,now);assert.equal(result.overdue,1);assert.deepEqual(result.selected.map(t=>t.id),['at']);assert.equal(result.pending,2);assert.equal(result.completed,1);
});
test('create/delete/complete/reopen/priority/deadline/time changes are reflected without writes',()=>{
 const a=task(1),b=task(2,{priority:'high'});assert.equal(model.homeTasks([a],now).total,1);assert.equal(model.homeTasks([a,b],now).total,2);assert.equal(model.homeTasks([{...a,status:'completed'},b],now).completed,1);assert.equal(model.homeTasks([{...a,deletedAt:now.toISOString()},b],now).total,1);assert.equal(model.homeTasks([a,b],new Date('2026-11-18T00:00:00Z')).overdue,2);assert.equal(a.status,'pending');
});
test('overall progress does not reset at midnight or reward-period changes',()=>{
 const rows=[task(1,{status:'completed'}),task(2)];const a=model.homeTasks(rows,new Date('2026-11-17T15:59:59Z')),b=model.homeTasks(rows,new Date('2026-11-17T16:00:00Z'));assert.deepEqual([a.completed,a.pending,a.total],[b.completed,b.pending,b.total]);
});
test('urgency labels keep actual per-task timezone rules and exact accessible deadline',()=>{
 assert.equal(model.homeTaskLabel(task(1),now).label,'Due today');assert.equal(model.homeTaskLabel(task(1,{dueAt:'2026-11-18T04:00:00Z'}),now).label,'Due tomorrow');assert.equal(model.homeTaskLabel(task(1,{dueAt:'2026-11-20T04:00:00Z'}),now).label,'Due later');assert.ok(model.exactTaskDeadline(task(1)).includes('November 17, 2026'));
});
test('Schedule uses its named timezone at midnight rather than host/UTC weekday',()=>{
 const rows=[meeting('mon',{dayOfWeek:1}),meeting('tue',{dayOfWeek:2})];const result=model.homeSchedule(rows,new Date('2026-11-16T16:00:00Z'),zone);assert.equal(result.todayCount,1);assert.equal(result.remaining[0].id,'tue');assert.equal(result.date,'Tuesday, November 17, 2026');assert.equal(model.homeSchedule(rows,new Date('2026-11-16T16:00:00Z'),'UTC').remaining.length,0);
});
test('Sunday stays Sunday and does not borrow Monday classes',()=>{
 const result=model.homeSchedule([meeting(1,{dayOfWeek:1})],new Date('2026-11-21T16:00:00Z'),zone);assert.equal(result.todayCount,0);assert.equal(result.remaining.length,0);assert.ok(result.date.startsWith('Sunday'));
});
test('Schedule keeps ongoing/future meetings and hides at exact end, sorting start then end',()=>{
 const rows=[meeting('ended',{startTime:'09:00',endTime:'12:00'}),meeting('ongoing',{startTime:'11:00',endTime:'13:00'}),meeting('long',{startTime:'13:00',endTime:'16:00'}),meeting('short',{startTime:'13:00',endTime:'14:00'})];assert.deepEqual(model.homeSchedule(rows,now,zone).remaining.map(c=>c.id),['ongoing','short','long']);assert.equal(rows[0].id,'ended');
});
test('separate same-subject private/COR/Class meetings stay separate',()=>{
 const rows=[meeting('1'),meeting('2',{source:'cor',startTime:'15:00',endTime:'16:00'}),meeting('section:3',{source:'section',sectionId:8,startTime:'17:00',endTime:'18:00'})];assert.equal(model.homeSchedule(rows,now,zone).remaining.length,3);
});
test('no classes and all classes ended are distinct real empty states',()=>{
 assert.equal(model.homeSchedule([],now,zone).todayCount,0);const ended=model.homeSchedule([meeting(1,{startTime:'08:00',endTime:'09:00'})],now,zone);assert.equal(ended.todayCount,1);assert.equal(ended.remaining.length,0);
});
test('native ring drawing handles zero/all/tiny shares without changing numeric counts',()=>{
 assert.deepEqual(model.homeRingSlices(0,0),[]);assert.ok(model.homeRingSlices(0,3).every(x=>x.part==='pending'));assert.ok(model.homeRingSlices(3,3).every(x=>x.part==='completed'));
 for(const [done,total]of[[1,500],[499,500]]){const arcs=model.homeRingSlices(done,total);assert.ok(arcs.some(x=>x.part==='completed'));assert.ok(arcs.some(x=>x.part==='pending'));assert.equal(arcs.filter(x=>x.part==='gap').length,2);}
});
test('scroll clamping permits only real content bounds after collapse',()=>{
 assert.equal(model.clampHomeScroll(700,400,300),100);assert.equal(model.clampHomeScroll(20,200,300),0);assert.equal(model.clampHomeScroll(-10,800,300),0);assert.equal(model.clampHomeScroll(200,800,300),200);
});
test('loaded Home displays authenticated name, exact points and server current streak',()=>{
 const f=view(),html=f.html();assert.ok(html.includes('Welcome back, Actual Account Name!'));assert.equal(f.nodes.get('home-points').accessibilityLabel,'12345 points');assert.equal(f.nodes.get('home-streak').accessibilityLabel,'7 days streak; open Profile for streak and restore options');assert.ok(!html.includes('Rjm'));assert.ok(!html.includes('sample value'));
});
test('ring uses completed/all authorized tasks, independent of points and preview size',()=>{
 const rows=[task(1,{status:'completed'}),task(2,{status:'completed'}),...Array.from({length:6},(_,i)=>task(i+3))];const f=view({workspace:resource({...workspace(rows),pointsBalance:999999})});f.html();assert.deepEqual(f.nodes.get('home-progress-ring').accessibilityValue,{min:0,max:8,now:2,text:'2 of 8 tasks completed, 6 pending'});assert.equal(f.all.filter(x=>x.p.testID?.startsWith('home-task-')&&x.p.testID!=='home-task-progress').length,3);
});
test('zero-task account shows an honest empty ring and Tasks access without sample work',()=>{
 const f=view({workspace:resource({...workspace([]),pointsBalance:0}),schedule:resource({classes:[],timeZone:zone})}),html=f.html();assert.equal(f.nodes.get('home-progress-ring').accessibilityLabel,'No tasks');assert.ok(f.nodes.has('ring-track'));assert.ok(html.includes('No upcoming tasks'));assert.ok(html.includes('No classes today'));assert.ok(f.nodes.has('home-all-tasks'));assert.ok(!html.includes('Add a task'));assert.equal(f.nodes.get('home-points').accessibilityLabel,'0 points');
});
test('cold loading never fabricates counts, streak zero or empty schedules',()=>{
 const f=view({workspace:{...resource(null),busy:true},schedule:{...resource(null),busy:true},profile:{...resource(null),busy:true}}),html=f.html();assert.ok(html.includes('Loading your tasks'));assert.ok(html.includes('Loading classes'));assert.ok(!html.includes('No classes today'));assert.ok(!f.nodes.has('home-progress-ring'));assert.equal(f.nodes.get('home-points').accessibilityLabel,'Points loading or unavailable');assert.equal(f.nodes.get('home-streak').accessibilityLabel,'Streak loading or unavailable; open Profile');
});
test('task/schedule/profile failures retain real retry actions and healthy independent content',()=>{
 let tasks=0,classes=0,streak=0;const f=view({workspace:{...resource(null),error:'Tasks unavailable',refresh:()=>tasks++},schedule:{...resource(null),error:'Classes unavailable',refresh:()=>classes++},profile:{...resource(null),error:'Profile unavailable',refresh:()=>streak++}}),html=f.html();assert.ok(html.includes('Home couldn’t load'));assert.ok(html.includes('Schedule couldn’t load'));assert.ok(f.nodes.has('home-streak-error'));
 for(const label of ['Retry','Retry Schedule','Retry streak'])f.all.find(x=>x.p.accessibilityLabel===label).p.onPress();assert.deepEqual([tasks,classes,streak],[1,1,1]);
 const healthy=view({profile:{...resource(null),error:'Unavailable'}});healthy.html();assert.ok(healthy.nodes.has('home-progress-ring'));
});
test('warm refreshing keeps loaded data and delegates to the existing refresh callbacks',()=>{
 let refreshes=0;const f=view({workspace:{...resource(workspace([task(1)])),busy:true},onRefresh:()=>refreshes++});f.html();const control=f.nodes.get('home-v9-scroll').refreshControl;assert.equal(control.props.refreshing,true);control.props.onRefresh();assert.equal(refreshes,1);assert.ok(f.nodes.has('home-task-1'));
});
test('both V9 previews expand independently in flow and retain matching accessible controls',()=>{
 const f=view({workspace:resource(workspace(Array.from({length:7},(_,i)=>task(i+1)))),schedule:resource({classes:Array.from({length:6},(_,i)=>meeting(i+1)),timeZone:zone})},'theme_classic_blue',true);f.html();assert.equal(f.nodes.get('home-more-tasks').accessibilityLabel,'Show 2 more tasks');assert.equal(f.nodes.get('home-more-classes').accessibilityLabel,'Show 3 more classes');
 assert.deepEqual(flattenStyle(f.nodes.get('home-more-tasks').style),flattenStyle(f.nodes.get('home-more-classes').style));f.nodes.get('home-more-tasks').onPress();f.html();assert.ok(f.nodes.has('home-task-5'));assert.equal(f.nodes.get('home-more-tasks').accessibilityState.expanded,true);f.nodes.get('home-more-classes').onPress();f.html();assert.ok(f.nodes.has('home-class-6'));assert.ok(f.nodes.has('home-task-5'));assert.equal(f.nodes.get('home-more-classes').accessibilityLabel,'Show less');
 f.nodes.get('home-more-tasks').onPress();f.html();assert.ok(!f.nodes.has('home-task-5'));assert.ok(f.nodes.has('home-class-6'));
});
test('one/three classes do not get fake expansion and ended-state text is accurate',()=>{
 for(const count of [1,3]){const f=view({schedule:resource({classes:Array.from({length:count},(_,i)=>meeting(i+1)),timeZone:zone})});f.html();assert.ok(!f.nodes.has('home-more-classes'));}
 const f=view({schedule:resource({classes:[meeting(1,{startTime:'08:00',endTime:'09:00'})],timeZone:zone})}),html=f.html();assert.ok(html.includes('No remaining classes today'));assert.ok(!html.includes('In progress'));
});
test('overdue count belongs to View all, remains Pending and is excluded from upcoming cards',()=>{
 const f=view({workspace:resource(workspace([task('over',{dueAt:'2026-11-16T00:00:00Z'})]))}),html=f.html();assert.equal(f.nodes.get('home-all-tasks').accessibilityLabel,'View all tasks, 1 overdue task');assert.ok(html.includes('1 overdue task'));assert.ok(!f.nodes.has('home-task-over'));assert.equal(f.nodes.get('home-progress-ring').accessibilityValue.now,0);assert.equal(f.nodes.get('home-progress-ring').accessibilityValue.max,1);
});
test('long identity/title/subject and full dated timezone presentation remain wrap-capable',()=>{
 const long='A very long but genuine supplied display value '.repeat(6);const f=view({name:long,workspace:resource(workspace([task(1,{title:long,priority:'high'})])),schedule:resource({classes:[meeting(1,{courseName:long})],timeZone:zone})}),html=f.html();assert.ok(html.includes(long));assert.ok(html.includes('Tuesday, November 17, 2026'));assert.equal(f.nodes.get('home-task-1').accessibilityLabel.startsWith('High priority.'),true);
 const title=f.all.find(x=>x.name==='Text'&&React.Children.toArray(x.p.children).includes(long));assert.equal(title.p.numberOfLines,undefined);assert.equal(flattenStyle(f.nodes.get('home-v9-header').style).overflow,undefined);
});
test('all real themes adapt the V9 header, progress and navigation affordances without palette changes',()=>{
 for(const theme of Object.keys(palettes)){const f=view({},theme,true);f.html();f.focus();f.html();const c=uiColors(theme);assert.equal(flattenStyle(f.nodes.get('home-v9-screen').style).backgroundColor,c.background);assert.equal(flattenStyle(f.nodes.get('home-task-progress').style).backgroundColor,c.primary);assert.equal(f.status(),c.dark?'light':'dark');const ink=model.homeProgressColors(c.primary,c.onPrimary,c.urgency.green.dot);assert.ok(contrastRatio(ink.completed,c.primary)>=3);assert.ok(contrastRatio(ink.pending,c.primary)>=3);assert.ok(contrastRatio(c.onPrimary,c.primary)>=4.5);}
});
test('existing Mood/Stress and Focus slots remain mounted; no replacement popup or game is invented',()=>{
 const f=view(),html=f.html();assert.ok(html.includes('Existing Mood and Stress controls'));assert.ok(html.includes('Existing Focus entry'));assert.ok(f.nodes.has('home-current-mood'));assert.ok(!html.includes('How are you feeling today?'));assert.ok(!html.includes('Play again'));
});
test('Home keeps Study Mood and ends without reward details',()=>{
 const f=view({},'theme_classic_blue',true);const html=f.html();assert.ok(f.nodes.has('home-current-mood'));assert.doesNotMatch(html,/home-reward-details|Task rewards and current period|How task points work/);
});
test('one ScrollView uses native anchoring and bounds clamping without animation',()=>{
 const f=view();f.html();assert.equal(f.all.filter(x=>x.name==='ScrollView').length,1);const s=f.nodes.get('home-v9-scroll'),calls=[];s.ref.current={scrollTo:x=>calls.push(x)};s.onLayout({nativeEvent:{layout:{height:300}}});s.onContentSizeChange(390,1000);s.onScroll({nativeEvent:{contentOffset:{y:700}}});s.onContentSizeChange(390,400);assert.deepEqual(calls,[{y:100,animated:false}]);assert.deepEqual(s.maintainVisibleContentPosition,{minIndexForVisible:0});
});

test('actual Home routes preserve full features and Custom Group destinations without writes',()=>{
 const routes=[],focus=[];let refreshes=0;const r=createRenderer({files:{
  [src('features/auth/provider.tsx')]:{useAuth:()=>({state:{stage:'ready',user:{id:1,fullName:'Actual Account Name',timeZoneId:zone}}})},
  [src('features/student-tasks/provider.tsx')]:{useStudentWorkspace:()=>({...resource(workspace()),refresh:()=>refreshes++})},
  [src('features/student-features/provider.tsx')]:{useStudentFeatures:()=>({schedule:resource({classes:[],timeZone:zone})})},
  [src('features/student-tasks/use-home-profile.ts')]:{useHomeProfile:()=>resource(profile)},[src('features/student-tasks/use-minute.ts')]:{useMinute:()=>now},
  [src('features/student-focus/home-entry.tsx')]:{StudentFocusEntry:()=>null},[src('features/student-mood/mood-panel.tsx')]:{StudentMoodPanel:()=>null},
  [src('features/student-tasks/home-view.tsx')]:{StudentHomeView:()=>null},
 },modules:{'expo-router':{useRouter:()=>({push:r=>routes.push(r),navigate:r=>routes.push(r)}),useFocusEffect:f=>focus.push(f)}}});
 const {StudentHomeScreen}=r.loadComponent(src('features/student-tasks/home-screen.tsx'));let p;function Capture(){p=StudentHomeScreen().props;return null;}renderToStaticMarkup(React.createElement(Capture));focus[0]();assert.equal(refreshes,1);
 p.onTasks();p.onSchedule();p.onProfile();p.onGroups();p.onTask(task(1));p.onTask(task('custom:2',{sharedSource:{kind:'custom',groupId:7}}));p.onTask(task('section:3',{sharedSource:{kind:'section',groupId:8}}));p.onClass(meeting(1));p.onClass(meeting('section:2',{source:'section',sectionId:9}));
 assert.deepEqual(routes,['/(student)/tasks','/(student)/schedule','/student-profile','/student-groups','/(student)/tasks',{pathname:'/student-groups',params:{custom:'7'}},'/(student)/tasks','/(student)/schedule','/(student)/schedule']);
});

function profileHook(send=async()=>profile){
 let account={stage:'ready',busy:false,user:{id:1}},si=0,mi=0,ei=0,focus;const states=[],memos=[],effects=[],pending=[],calls=[];
 const hooks={...React,useState:f=>{const i=si++;if(!(i in states))states[i]=typeof f==='function'?f():f;return[states[i],v=>states[i]=typeof v==='function'?v(states[i]):v];},useMemo:(f,deps)=>{const i=mi++;if(!memos[i]||deps.some((v,j)=>v!==memos[i].deps[j]))memos[i]={deps,value:f()};return memos[i].value;},useCallback:f=>f,useEffect:(f,deps)=>{const i=ei++;if(!effects[i]||deps.some((v,j)=>v!==effects[i].deps[j]))pending.push(()=>{effects[i]?.cleanup?.();effects[i]={deps,cleanup:f()};});}};
 const r=createRenderer({files:{[src('features/auth/provider.tsx')]:{useAuth:()=>({state:account}),authenticatedRequest:()=>{throw Error('No real authorization in fixture');}},[src('features/auth/config.ts')]:{authBaseUrl:'https://example.invalid'},[src('features/student-profile/api.ts')]:{createProfileApi:()=>({list:()=>{calls.push(account.user.id);return send(account.user.id);},restore:()=>{throw Error('Unexpected restore');},claim:()=>{throw Error('Unexpected claim');}})}},modules:{react:hooks,'expo-router':{useFocusEffect:f=>focus=f}}});
 const {useHomeProfile}=r.loadComponent(src('features/student-tasks/use-home-profile.ts'));
 return {render:(day='2026-11-17')=>{si=0;mi=0;ei=0;return useHomeProfile(day);},commit:()=>{while(pending.length)pending.shift()();},focus:()=>focus(),account:v=>account=v,calls,dispose:()=>effects.forEach(x=>x?.cleanup?.())};
}
test('new streak reader is inert before focus, reads only existing Profile GET and exposes no mutation',async()=>{
 const h=profileHook();let p=h.render();assert.equal(p.data,null);assert.equal(h.calls.length,0);h.commit();h.focus();await tick();p=h.render();assert.equal(p.data.streak.current,7);assert.equal(p.change,undefined);assert.equal(p.restore,undefined);assert.deepEqual(h.calls,[1]);h.dispose();
});
test('streak refresh is refused while account is busy or not ready',()=>{
 const h=profileHook();h.account({stage:'signedOut',busy:false,user:{id:1}});h.render();h.commit();h.focus();h.account({stage:'ready',busy:true,user:{id:1}});h.render();h.focus();assert.equal(h.calls.length,0);h.dispose();
});
test('streak failures remain unknown rather than a fabricated zero and can be retried',async()=>{
 let count=0;const h=profileHook(async()=>{if(++count===1)throw Error('Profile unavailable');return profile;});h.render();h.commit();h.focus();await tick();let p=h.render();assert.equal(p.data,null);assert.equal(p.error,'Profile unavailable');await p.refresh();p=h.render();assert.equal(p.data.streak.current,7);h.dispose();
});
test('switching accounts never displays a previous owner or a late disposed response',async()=>{
 let resolve;const old=new Promise(r=>resolve=r);const h=profileHook(id=>id===1?old:Promise.resolve({...profile,name:'Second',streak:{...profile.streak,current:2}}));h.render();h.commit();h.focus();h.account({stage:'ready',busy:false,user:{id:2}});assert.equal(h.render().data,null);h.commit();h.focus();await tick();assert.equal(h.render().data.streak.current,2);resolve(profile);await tick();assert.equal(h.render().data.streak.current,2);h.dispose();
});
test('focus/day refresh keeps server streak values and stops owned reader on disposal',async()=>{
 const h=profileHook();h.render();h.commit();h.focus();await tick();h.render('2026-11-18');h.focus();await tick();assert.deepEqual(h.calls,[1,1]);assert.equal(h.render('2026-11-18').data.streak.current,7);h.dispose();await h.render('2026-11-18').refresh();assert.equal(h.calls.length,2);
});

test('Dashboard status bar participates only while its route is focused',()=>{
 const f=view({},'theme_classic_blue',true);f.html();assert.equal(f.status(),undefined);const blur=f.focus();f.html();assert.equal(f.status(),'dark');blur();f.html();assert.ok(!f.all.some(x=>x.name==='StatusBar'));
});
