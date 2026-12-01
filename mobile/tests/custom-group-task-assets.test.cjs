const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const root = path.resolve(__dirname, '../src');
const moduleAt = relative => load(path.join(root, relative + '.ts'));
const { emptyTaskInput, validateTaskInput, taskToInput, dueLabel } = moduleAt('features/tasks/model');
const { parseWorkspace } = moduleAt('features/student-tasks/api');
const { homeTasks } = moduleAt('features/student-tasks/home-model');
const { deadlinePresentation, taskSections } = moduleAt('features/student-tasks/v22-model');
const { safeAttachmentLink, parseAttachmentContent, attachmentBytes } = moduleAt('features/student-groups/attachment-model');
const { operationConflicts, readPending } = moduleAt('features/student-groups/group-model');
const { createCustomGroupsApi, parseCustomGroup } = moduleAt('features/student-groups/custom-api');
const now = new Date('2026-11-26T00:00:00Z');
const undated = {
  id: 'custom:8', title: 'Shared without a deadline', description: null, subjectCode: null, subjectName: 'Custom Group',
  priority: 'high', status: 'pending', timeZone: 'Asia/Manila', dueAt: null, dueTimeIsDefault: false,
  originalDueAt: null, originalDueWeekStart: null, completedAt: null, deletedAt: null, createdAt: '2026-11-20T12:32:00Z',
  updatedAt: '2026-11-25T12:32:00Z', sharedSource: { kind: 'custom', groupId: 7, groupName: 'Project', assignmentId: 55 },
};
const dated = {
  ...undated, id: '9', title: 'Dated personal task', sharedSource: null, priority: 'normal',
  dueAt: '2026-11-27T04:05:00Z', originalDueAt: '2026-11-27T04:05:00Z', originalDueWeekStart: '2026-11-23',
};
const workspace = tasks => ({ tasks, pointsBalance: 0, taskPointsThisPeriod: 0,
  rewardDate: '2026-11-26', serverNow: now.toISOString(), notice: null });

test('only a consistent undated Custom Group record is accepted, and a cleared draft leaves no time', () => {
  assert.deepEqual(parseWorkspace(workspace([undated, dated])).tasks, [undated, dated]);
  for (const bad of [{...undated,id:'9',sharedSource:null},{...undated,originalDueAt:dated.dueAt},
    {...undated,originalDueWeekStart:'2026-11-23'},{...undated,dueTimeIsDefault:true}])
    assert.throws(() => parseWorkspace(workspace([bad])));
  const draft = {...emptyTaskInput(),title:'Work'};
  assert.deepEqual(validateTaskInput(draft,true),{});
  assert.ok(validateTaskInput(draft).dueDate);
  assert.ok(validateTaskInput({...draft,dueTime:'14:30'},true).dueDate);
  const restored = taskToInput(undated);
  assert.equal(restored.dueDate,'');
  assert.equal(restored.dueTime,null);
  assert.equal(taskToInput(dated).dueTime,'12:05');
});

test('linked undated work counts toward Dashboard progress without crowding out upcoming deadlines', () => {
  const home = homeTasks([undated,dated],now);
  assert.equal(home.pending,2);
  assert.equal(home.overdue,0);
  assert.deepEqual(home.selected,[dated]);
  assert.deepEqual(taskSections([undated,dated],'all',false,now).map(s=>s.title),['Upcoming','No due date']);
  assert.equal(deadlinePresentation(undated,now).label,'No due date');
  assert.equal(dueLabel(undated,now),'No due date');
});

const link = {id:1,kind:'link',title:'Reference',url:'https://example.invalid/a',fileName:null,mimeType:null,byteCount:0};
const image = {id:2,kind:'media',title:'Photo',url:null,fileName:'photo.png',mimeType:'image/png',byteCount:1};

test('attachment reads reject unsafe URL schemes, embedded credentials, invalid categories and mismatched bytes', () => {
  for (const raw of ['http://example.invalid','javascript:alert(1)','https://test-user:fixture-only@example.invalid','https://example.invalid\\broken'])
    assert.equal(safeAttachmentLink(raw),null);
  assert.deepEqual(parseAttachmentContent({attachment:link,content:null}).attachment,link);
  assert.equal(parseAttachmentContent({attachment:image,content:'AA=='}).content,'AA==');
  for(const bad of [{attachment:{...link,url:'file:///private'},content:null},{attachment:image,content:'AAAA'},
    {attachment:{...image,kind:'file'},content:'AA=='},{attachment:{...image,mimeType:'text/html'},content:'AA=='}])
    assert.throws(()=>parseAttachmentContent(bad));
  assert.equal(attachmentBytes('%%=='),-1);
});

test('attachment writes send a receipt ID and reads are authenticated GETs without retry or redirect', async () => {
  const group={id:7,name:'Project',ownerUserId:4,joinCode:'012345ABCDEF',members:[],notice:null,
    tasks:[{id:8,title:'Task',description:null,dueAt:null,dueTimeIsDefault:false,priority:'normal',version:1,
      createdByUserId:4,canManage:true,isComplete:false,assignees:[],attachments:[link]}]};
  assert.deepEqual(parseCustomGroup(group).tasks[0].attachments,[link]);
  const calls=[], operation='12345678-1234-1234-1234-123456789abc';
  const api=createCustomGroupsApi('https://example.invalid',f=>f('fixture'),async(url,options)=>{
    calls.push({url,options});
    return {ok:true,text:async()=>JSON.stringify(options.method==='GET'?{attachment:link,content:null}:group)};
  });
  await api.addAttachments(7,8,[{kind:'link',title:'Reference',url:link.url}],operation);
  await api.attachment(7,8,1);
  assert.equal(calls.length,2);
  assert.equal(calls[0].options.headers['X-LearnDO-Operation-Id'],operation);
  assert.equal(calls[0].options.headers['X-LearnDO-Optional-Group-Deadlines'],'1');
  assert.equal(calls[1].options.headers.Authorization,'Bearer fixture');
  assert.equal(calls[1].options.method,'GET');
  assert.equal(calls[1].options.redirect,'error');
  assert.equal(calls[1].options.cache,'no-store');
  assert.equal(readPending(JSON.stringify([{key:'att:7:8',id:operation}])).length,1);
  assert.equal(operationConflicts('att:7:8','tdel:7:8'),true);
  assert.equal(operationConflicts('att:7:8','tedit:7:8'),false);
  assert.equal(operationConflicts('att:7:8','gleave:7'),true);
});
