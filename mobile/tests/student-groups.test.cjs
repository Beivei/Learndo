const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {load}=require('./helpers/load-typescript.cjs'), root=path.resolve(__dirname,'../src');
const {createCustomGroupsApi,parseCustomGroup}=load(path.join(root,'features/student-groups/custom-api.ts'));
const {parseWorkspace,createStudentTasksApi}=load(path.join(root,'features/student-tasks/api.ts'));
const {groupDeadlineLabel}=load(path.join(root,'features/student-groups/group-model.ts'));

test('group deadlines use MM/DD/YYYY and explicit AM/PM in the existing local time zone', () => {
  const label = (dueAt, dueTimeIsDefault = false, zone = 'Asia/Manila') => groupDeadlineLabel({dueAt, dueTimeIsDefault}, zone);
  assert.equal(label('2026-11-28T04:03:00Z'), 'Due on 11/28/2026 at 12:03 PM');
  assert.equal(label('2026-11-28T04:00:00Z'), 'Due on 11/28/2026 at 12:00 PM');
  assert.equal(label('2026-11-27T16:00:00Z'), 'Due on 11/28/2026 at 12:00 AM');
  assert.equal(label('2026-11-27T16:03:00Z', true), 'Due on 11/28/2026');
  assert.equal(label('2026-01-05T01:03:00Z'), 'Due on 01/05/2026 at 9:03 AM');
  assert.equal(label('2026-11-28T04:03:00Z', false, 'America/New_York'), 'Due on 11/27/2026 at 11:03 PM');
  assert.equal(label(null), 'No due date');
});
const group={id:1,name:'Actual project',ownerUserId:2,joinCode:'123456ABCDEF',members:[{userId:2,name:'Fixture',role:'Owner',joinedAt:'2026-11-05T00:00:00Z'}],tasks:[{id:3,title:'Actual shared task',description:null,dueAt:'2026-11-06T00:00:00Z',dueTimeIsDefault:false,priority:'normal',version:1,createdByUserId:2,canManage:true,isComplete:false,assignees:[{assignmentId:4,userId:2,name:'Fixture',completedAt:null}]}],notice:null};
const task={id:'custom:3',title:'Shared',description:null,subjectCode:null,subjectName:'Custom Group · Actual project',priority:'normal',status:'pending',timeZone:'Asia/Manila',dueAt:'2026-11-06T00:00:00Z',originalDueAt:'2026-11-06T00:00:00Z',dueTimeIsDefault:false,originalDueWeekStart:'2026-11-02',completedAt:null,deletedAt:null,createdAt:'2026-11-05T00:00:00Z',updatedAt:'2026-11-05T00:00:00Z',sharedSource:{kind:'custom',groupId:1,groupName:'Actual project',assignmentId:4}};
const workspace={tasks:[task],pointsBalance:20,taskPointsThisPeriod:20,rewardDate:'2026-11-05',serverNow:'2026-11-05T00:00:00Z',notice:null};
test('Custom Group task and independent assignment identities survive parsing',()=>{const g=parseCustomGroup(group);assert.equal(g.tasks[0].assignees[0].assignmentId,4);assert.equal(g.tasks[0].isComplete,false);assert.throws(()=>parseCustomGroup({...group,joinCode:'unsafe'}));});
test('Personal Tasks accepts only shared IDs with a valid linked source',()=>{assert.equal(parseWorkspace(workspace).tasks[0].sharedSource.groupId,1);assert.throws(()=>parseWorkspace({...workspace,tasks:[{...task,sharedSource:null}]}));assert.throws(()=>parseWorkspace({...workspace,tasks:[{...task,id:'3'}]}));});
test('linked Personal Tasks completion targets shared contribution, never the private task endpoint',async()=>{const calls=[],api=createStudentTasksApi('https://example.invalid',f=>f('token'),async(url,options)=>{calls.push({url,options});return{ok:true,status:200,text:async()=>JSON.stringify(workspace)};});await api.complete('custom:3',true,task.sharedSource);assert.equal(calls[0].url,'https://example.invalid/api/tasks/custom/1/3/completion');assert.deepEqual(JSON.parse(calls[0].options.body),{completed:true,assignmentId:4});});
test('Custom edit/delete carry saved task version and completion carries exact assignment',async()=>{const calls=[],api=createCustomGroupsApi('https://example.invalid',f=>f('token'),async(url,options)=>{calls.push({url,options});return{ok:true,status:200,text:async()=>JSON.stringify(group)};});await api.deleteTask(1,group.tasks[0]);await api.complete(1,3,4,true);assert.deepEqual(JSON.parse(calls[0].options.body),{version:1});assert.deepEqual(JSON.parse(calls[1].options.body),{assignmentId:4,completed:true});assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.cache,'no-store');});
const {React,createRenderer,renderToStaticMarkup}=require('./helpers/render-ui.cjs');
test('shared card visibly names group, shows zero points and opens group instead of private edit/delete',()=>{const r=createRenderer(), Card=r.loadComponent(path.join(root,'features/tasks/task-card.tsx')).TaskCard;const html=renderToStaticMarkup(React.createElement(Card,{task,now:new Date(),disabled:false,onEdit(){},onToggle(){},onDelete(){}}));assert.ok(html.includes('Actual project'));assert.ok(html.includes('0 personal points'));assert.ok(html.includes('Open group'));assert.equal(html.includes('Delete Shared'),false);});

test('student presentation hides Class Group rows and keeps personal and Custom Group records', () => {
  const {visibleStudentTasks, visibleStudentMeetings} = load(path.join(root, 'features/student-groups/visibility.ts'));
  const personal = {...task, id: '4', sharedSource: null};
  const section = {...task, id: 'section:5', sharedSource: {...task.sharedSource, kind: 'section'}};
  const tasks = [personal, section, task];
  assert.deepEqual(visibleStudentTasks(tasks), [personal, task]);
  assert.equal(tasks.length, 3);
  const manual = {source: 'manual'}, cor = {source: 'cor'}, linked = {source: 'section'};
  const meetings = [manual, linked, cor];
  assert.deepEqual(visibleStudentMeetings(meetings), [manual, cor]);
  assert.equal(meetings.length, 3);
});

test('group mutation carries an operation ID and status checking never replays it',async()=>{
 const calls=[], op='12345678-1234-1234-1234-123456789abc';
 const api=createCustomGroupsApi('https://example.invalid',f=>f('token'),async(url,options)=>{
   calls.push({url,options}); return {ok:true,status:200,text:async()=>JSON.stringify(options.method==='GET'?{status:'committed',groupId:null}:group)};
 });
 await api.rename(1,'Changed','Description',op);
 assert.deepEqual(await api.status(op),{status:'committed',groupId:null});
 assert.equal(calls[0].options.headers['X-LearnDO-Operation-Id'],op);
 assert.deepEqual(JSON.parse(calls[0].options.body),{name:'Changed',description:'Description'});
 assert.equal(calls[1].options.method,'GET'); assert.equal(calls[1].options.body,undefined);
});
test('unresolved group changes block only conflicting actions and survive parsing',()=>{
 const {operationConflicts,readPending,uncertainGroupChange}=load(path.join(root,'features/student-groups/group-model.ts'));
 const {AuthError}=load(path.join(root,'features/auth/contracts.ts'));
 assert.equal(operationConflicts('mrm:1:2','mrm:1:3'),false);
 assert.equal(operationConflicts('mrm:1:2','tedit:1:7'),true);
 assert.equal(operationConflicts('gdel:1','gedit:1'),true);
 assert.equal(operationConflicts('gleave:1','tcreate:2'),false);
 assert.equal(operationConflicts('tdone:1:2','tedit:1:2'),true);
 assert.equal(uncertainGroupChange(new AuthError('invalid_response','')),true);
 assert.equal(uncertainGroupChange(new AuthError('group_owner_required','',403)),false);
 assert.throws(()=>readPending('[{"key":"join","id":"not an operation"}]'));
 assert.equal(readPending('[{"key":"join","id":"12345678-1234-1234-1234-123456789abc"}]').length,1);
});
test('former contributions remain in completed progress and only owners can remove an active other member',()=>{
 const {canRemoveMember,groupTasks}=load(path.join(root,'features/student-groups/group-model.ts'));
 const complete={...group.tasks[0],isComplete:true,assignees:[{userId:44,completedAt:'2026-11-05T00:00:00Z'}]};
 assert.equal(groupTasks([complete],2)[0].label,'Completed');
 assert.equal(canRemoveMember(2,2,44,false),false);
 assert.equal(canRemoveMember(2,44,2,true),false);
 assert.equal(canRemoveMember(2,2,2,true),false);
 assert.equal(canRemoveMember(2,2,44,true),true);
});
test('actual Rev2 Groups screen presents owner, member and Access Lost states',()=>{
 const src=(rel)=>path.join(root,rel), member={...group.members[0],userId:3,role:'Member'};
   function screen(actor, activeGroup, panel, lost, groups = null, taskId = null) {
   let hook=0;
   const fakeReact={...React,useState(initial){
     const overrides={0:groups,1:activeGroup,2:activeGroup?.id??null,5:taskId,6:panel,19:lost};
     return React.useState(Object.hasOwn(overrides,hook++)?overrides[hook-1]:initial);
   }};
   const r=createRenderer({files:{
     [src('features/auth/provider.tsx')]:{useAuth:()=>({state:{user:{id:actor,timeZoneId:'Asia/Manila'}},session:{request(){},getState(){return {user:{id:actor}};}}})},
     [src('features/auth/config.ts')]:{authBaseUrl:'https://example.invalid'},
     [src('features/student-tasks/provider.tsx')]:{useStudentWorkspace:()=>({refresh(){}})},
     [src('features/student-profile/motion.tsx')]:{useAccessibleMotion:()=>({active:false,reduced:true}),useMotionViewport:()=>({}),MotionViewport:({children})=>children},
     [src('features/student-profile/appearance.tsx')]:{DecoratedName:({name})=>name,ProfileAvatar:()=>null,ProfileBanner:()=>null},
   },modules:{react:fakeReact,'expo-status-bar':{StatusBar:()=>null},'expo-router':{useFocusEffect(){},useLocalSearchParams:()=>({}),useRouter:()=>({})},
     'react-native-safe-area-context':{SafeAreaView:React.Fragment}}});
   return renderToStaticMarkup(React.createElement(r.loadComponent(src('features/student-groups/groups-screen.tsx')).StudentGroupsScreen));
 }
 const workspace={...group,members:[group.members[0],member]};
 const owner=screen(2,workspace,'actions',false), ordinary=screen(3,workspace,'actions',false);
 assert.match(owner,/Edit group/); assert.match(owner,/Delete group/); assert.doesNotMatch(owner,/Leave group|Transfer ownership/);
 assert.match(ordinary,/Leave group/); assert.doesNotMatch(ordinary,/Edit group|Delete group/);
 assert.match(owner,/aria-selected="true"[^>]*>.*Tasks/);
 assert.match(owner,/&quot;position&quot;:&quot;absolute&quot;[^>]*>.*New task/);
 const accessLost=screen(3,null,null,true);
 assert.match(accessLost,/My Groups/); assert.match(accessLost,/You no longer have access to this group/);
 const populated=screen(2,null,null,false,[{id:1,name:'Actual project',role:'Owner',memberCount:1}]);
 assert.match(populated,/My Groups.*Actual project/);
 assert.doesNotMatch(populated,/Your groups/);
 assert.match(populated,/&quot;paddingTop&quot;:20/);
 assert.match(populated,/&quot;bottom&quot;:24[^>]*>.*New group/);
 const priority=screen(2,{...workspace,tasks:[{...group.tasks[0],priority:'high'}]},null,false);
 assert.match(priority,/aria-label="High priority"/);
 assert.doesNotMatch(owner,/aria-label="High priority"/);
 assert.match(owner,/Due on 11\/06\/2026 at 8:00 AM/);
 assert.match(screen(2,workspace,null,false,null,3),/Due on 11\/06\/2026 at 8:00 AM/);
 assert.match(screen(2,workspace,'invite',false),/Share this invitation code with the people you want to invite/);
});

test('Groups task form preserves the dedicated date-first flow and the whole-minute time wheel', () => {
  const { native } = require('./helpers/render-ui.cjs');
  const formPath = path.join(root, 'features/student-groups/group-task-form.tsx');
  const props = { busy: false, submissionBlocked: false, reduced: true, selectionCount: 1, selectionDirty: false,
    timeZone: 'Asia/Manila', members: null, feedback: null, onClose() {}, async onSave() { return true; } };
  function renderForm(task, picker = null, attemptedTime = false) {
    let calls = 0;
    const react = { ...React, useState(initial) { const index=calls++; return React.useState(index === 3 ? picker : index === 4 ? attemptedTime : initial); } };
    const motion = path.join(root, 'features/student-profile/motion.tsx');
    const r = createRenderer({ files: { [motion]: { useAccessibleMotion: () => ({ reduced: true }) } },
      modules: { react, 'expo-status-bar': { StatusBar: () => null },
      'react-native-safe-area-context': { SafeAreaView: native.View } } });
    return renderToStaticMarkup(React.createElement(r.loadComponent(formPath).GroupTaskForm, { ...props, task }));
  }
  const undated = renderForm(null);
  assert.match(undated, /New task/);
  assert.match(undated, /aria-label="Time, Not set"(?![^>]*disabled="")/);
  assert.match(undated, /Choose a date before adding a time/);
  assert.match(renderForm(null,null,true), /role="alert"[^>]*>Choose a date before adding a time/);
  assert.doesNotMatch(undated, /Add shared task|Choose time|Class Groups/);
  const calendar = renderForm(null, 'date');
  assert.match(calendar, /Choose date/);
  assert.match(calendar, /Previous month/);
  assert.match(calendar, /Next month/);
  const dated = renderForm(task, 'time');
  assert.match(dated, /Clear deadline/);
  assert.match(dated, /Time, 8:00 AM/);
  assert.match(dated, /Choose time/);
  for (const label of ['Hour', 'Minute', 'AM or PM', 'Confirm']) assert.ok(dated.includes(label), label);
});

test('Groups submits and reads back authoritative high priority through the existing task contract', async () => {
  let sent;
  const high = {...group.tasks[0], priority:'high'};
  const api=createCustomGroupsApi('https://example.invalid',f=>f('token'),async(_url,options)=>{
    sent=JSON.parse(options.body); return {ok:true,status:200,text:async()=>JSON.stringify({...group,tasks:[high]})};
  });
  const result=await api.saveTask(group.id,null,{title:high.title,description:'',dueAt:null,dueTimeIsDefault:false,priority:'high',assigneeUserIds:[2],version:0});
  assert.equal(sent.priority,'high');
  assert.equal(result.tasks[0].priority,'high');
});
