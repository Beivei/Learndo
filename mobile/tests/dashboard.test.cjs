const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const dashboard = load(path.resolve(__dirname, '../src/features/dashboard/model.ts'));
const { createDashboardReader } = load(path.resolve(__dirname, '../src/features/dashboard/reader.ts'));
const { bottomTabMetrics } = load(path.resolve(__dirname, '../src/navigation/tab-metrics.ts'));
const taskModel = load(path.resolve(__dirname, '../src/features/tasks/model.ts'));
const classModel = load(path.resolve(__dirname, '../src/features/schedule/model.ts'));
const { createDemoTaskRepository, DEMO_TASKS_KEY } = load(path.resolve(__dirname, '../src/features/tasks/repository.ts'));
const { createDemoScheduleRepository, DEMO_CLASSES_KEY } = load(path.resolve(__dirname, '../src/features/schedule/repository.ts'));
const now = new Date('2026-10-28T04:00:00Z'); // Wednesday noon, Manila
const taskInput = changes => ({ ...taskModel.emptyTaskInput(), title: 'Lab', dueDate: '2026-10-28', ...changes });
const task = (id, changes) => taskModel.saveTaskInput(taskInput(changes), now, id);
const classInput = changes => ({ ...classModel.emptyClassInput(3), courseCode: 'OOP', courseName: 'Programming', startTime: '09:00', endTime: '10:00', room: 'BLDG 2 413', ...changes });
const meeting = (id, changes) => classModel.saveClassInput(classInput(changes), now, id);
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }

test('Dashboard shows only unfinished/nondeleted tasks, earliest first regardless of priority', () => {
  const items = [task('later', { dueDate: '2026-11-01', priority: 'high' }), task('progress', { status: 'inProgress', dueTime: '14:00' }),
    task('overdue', { dueDate: '2026-10-27' }), task('done', { status: 'completed' }), { ...task('deleted'), deletedAt: now.toISOString() }];
  const original = JSON.stringify(items);
  assert.deepEqual(dashboard.upcomingTasks(items).map(t => t.id), ['overdue', 'progress', 'later']);
  assert.equal(JSON.stringify(items), original);
  assert.deepEqual(dashboard.upcomingTasks([task('done', { status: 'completed' })]), []);
});

test('deadline groups preserve actual subjects, default time, blue-star priority and urgency data', () => {
  const items = [task('tomorrow', { dueDate: '2026-10-29', priority: 'high', subjectCode: 'oopRgr', subjectName: 'OOP' }), task('today', { dueTime: '08:30' }), task('past', { dueDate: '2026-10-27' })];
  const groups = dashboard.deadlineGroups(items, now);
  assert.deepEqual(groups.map(g => g.key), ['2026-10-27', '2026-10-28', '2026-10-29']);
  assert.match(groups[0].label, /^Overdue/); assert.match(groups[1].label, /^Today/); assert.match(groups[2].label, /^Tomorrow/);
  const high = groups[2].tasks[0];
  assert.equal(high.priority, 'high'); assert.equal(high.subjectCode, 'oopRgr');
  assert.equal(high.dueTimeIsDefault, true); assert.match(taskModel.dueLabel(high, now), /11:59 PM \(Default\)/);
  assert.equal(taskModel.urgency(high, now), 'yellow');
});

test('Today classes use the named local day and start-time order without mutating records', () => {
  const items = [meeting('late', { startTime: '15:00', endTime: '16:00' }), meeting('other', { dayOfWeek: 4 }), meeting('early')];
  const before = JSON.stringify(items);
  assert.deepEqual(dashboard.todayClasses(items, now).map(c => c.id), ['early', 'late']);
  assert.equal(dashboard.todayClasses(items, now)[0].room, 'BLDG 2 413');
  assert.equal(JSON.stringify(items), before);
  const wednesdayAtMidnight = new Date('2026-10-27T16:01:00Z');
  assert.equal(dashboard.todayClasses(items, wednesdayAtMidnight).length, 2);
});

test('Sunday and empty weekdays return normal no-class data without Sunday scheduling', () => {
  const items = [meeting('sat', { dayOfWeek: 6 }), meeting('wed')];
  assert.deepEqual(dashboard.todayClasses(items, new Date('2026-11-01T04:00:00Z')), []);
  assert.deepEqual(dashboard.todayClasses(items, new Date('2026-10-29T04:00:00Z')), []);
  assert.deepEqual(dashboard.todayClasses([{ ...meeting('bad'), dayOfWeek: 0 }], new Date('2026-11-01T04:00:00Z')), []);
});

test('Dashboard refresh reads current repository changes and persisted data without writing or adding keys', async () => {
  const disk = { values: new Map(), writes: 0, async getItem(k) { return this.values.get(k) ?? null; }, async setItem(k, v) { this.values.set(k, v); this.writes++; } };
  const tasks = createDemoTaskRepository(disk, () => now), schedule = createDemoScheduleRepository(disk, () => now);
  const [a] = await tasks.create(taskInput({ title: 'A' }));
  const added = await tasks.create(taskInput({ title: 'B', dueDate: '2026-10-30' })), b = added.find(t => t.title === 'B');
  const [firstClass] = await schedule.create(classInput());
  const bothClasses = await schedule.create(classInput({ startTime: '15:00', endTime: '16:00' })), laterClass = bothClasses.find(c => c.id !== firstClass.id);
  const states = [], reader = createDashboardReader({ tasks, schedule }, s => states.push(s), () => now);
  async function refresh() {
    const writes = disk.writes;
    await reader.refresh(); assert.equal(disk.writes, writes);
    return states.at(-1);
  }
  let s = await refresh(); assert.equal(dashboard.upcomingTasks(s.tasks.data).length, 2);
  await tasks.setCompleted(a.id, true);
  s = await refresh(); assert.deepEqual(dashboard.upcomingTasks(s.tasks.data).map(t => t.id), [b.id]);
  await tasks.update(b.id, taskInput({ title: 'Edited B', dueDate: '2026-10-27' }));
  await tasks.create(taskInput({ title: 'C', dueDate: '2026-10-29' }));
  s = await refresh(); assert.equal(dashboard.upcomingTasks(s.tasks.data)[0].title, 'Edited B');
  await schedule.update(firstClass.id, classInput({ dayOfWeek: 4 }));
  s = await refresh(); assert.deepEqual(dashboard.todayClasses(s.classes.data, now).map(c => c.id), [laterClass.id]);
  await schedule.remove(laterClass.id);
  s = await refresh(); assert.deepEqual(dashboard.todayClasses(s.classes.data, now), []);
  const restored = [], fresh = createDashboardReader({ tasks: createDemoTaskRepository(disk), schedule: createDemoScheduleRepository(disk) }, x => restored.push(x), () => now);
  await fresh.refresh();
  assert.equal(dashboard.upcomingTasks(restored.at(-1).tasks.data)[0].title, 'Edited B');
  assert.deepEqual([...disk.values.keys()].sort(), [DEMO_TASKS_KEY, DEMO_CLASSES_KEY].sort());
});

test('loading state is explicit until the saved-data reads finish', async () => {
  const d = deferred(), states = [];
  const reader = createDashboardReader({ tasks: { list: () => d.promise }, schedule: { list: async () => [] } }, x => states.push(x), () => now);
  const work = reader.refresh();
  assert.equal(states[0].tasks.status, 'loading'); assert.equal('data' in states[0].tasks, false);
  d.resolve([]); await work;
  assert.equal(states.at(-1).tasks.status, 'ready'); assert.deepEqual(states.at(-1).tasks.data, []);
});

test('one read failure stays an error rather than empty and does not hide the healthy card', async () => {
  const states = [], reader = createDashboardReader({ tasks: { list() { throw Error('internal detail'); } }, schedule: { list: async () => [meeting('one')] } }, x => states.push(x), () => now);
  await reader.refresh(); const s = states.at(-1);
  assert.equal(s.tasks.status, 'error'); assert.equal('data' in s.tasks, false);
  assert.equal(s.tasks.message.includes('internal detail'), false);
  assert.equal(s.classes.status, 'ready'); assert.equal(s.classes.data.length, 1);
});

test('cancelled/blurred loads cannot publish late state and refreshing works after focus returns', async () => {
  const d = deferred(), states = [], reader = createDashboardReader({ tasks: { list: () => d.promise }, schedule: { list: async () => [] } }, x => states.push(x), () => now);
  const work = reader.refresh(); reader.cancel(); const count = states.length;
  d.resolve([task('one')]); await work; assert.equal(states.length, count);
  await reader.refresh(); assert.equal(states.at(-1).tasks.status, 'ready');
});

test('a slow earlier refresh cannot overwrite the newest repository snapshot', async () => {
  const d = deferred(), states = []; let calls = 0;
  const reader = createDashboardReader({ tasks: { list: () => ++calls === 1 ? d.promise : Promise.resolve([task('new')]) }, schedule: { list: async () => [] } }, x => states.push(x), () => now);
  const old = reader.refresh(); await Promise.resolve();
  await reader.refresh(); const count = states.length;
  d.resolve([task('old')]); await old;
  assert.equal(states.length, count); assert.equal(states.at(-1).tasks.data[0].id, 'new');
});

test('local-midnight refresh is a single day-boundary delay, not frequent polling', () => {
  assert.equal(dashboard.millisecondsUntilNextDay(new Date('2026-10-28T15:59:30Z')), 30000);
  assert.equal(dashboard.millisecondsUntilNextDay(new Date('2026-10-28T15:59:59Z')), 1000);
  assert.equal(dashboard.millisecondsUntilNextDay(new Date('2026-10-28T16:00:00Z')), 86400000);
});

test('tab content stays 56 points high with system bottom inset added once', () => {
  for (const inset of [0, 8, 16, 24, 40]) {
    const metrics = bottomTabMetrics(inset);
    assert.equal(metrics.paddingBottom, Math.max(8, inset));
    assert.equal(metrics.height - metrics.paddingBottom, 56);
    assert.equal(metrics.paddingTop, 6);
  }
  assert.equal(bottomTabMetrics(Number.NaN).paddingBottom, 8);
});
