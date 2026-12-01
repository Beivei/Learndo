const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const model = load(path.resolve(__dirname, '../src/features/tasks/model.ts'));
const { createDemoTaskRepository, DEMO_TASKS_KEY } = load(path.resolve(__dirname, '../src/features/tasks/repository.ts'));
const now = new Date('2026-10-27T08:00:00.000Z');
const input = changes => ({ ...model.emptyTaskInput(), title: 'Lab 5', dueDate: '2026-10-28', ...changes });
function storage(initial = null) {
  return {
    value: initial, fail: false, writes: 0,
    async getItem(key) { assert.equal(key, DEMO_TASKS_KEY); return this.value; },
    async setItem(key, value) {
      assert.equal(key, DEMO_TASKS_KEY);
      if (this.fail) throw Error('disk unavailable');
      await new Promise(resolve => setTimeout(resolve, 2));
      this.value = value;
      this.writes++;
    },
  };
}

test('requires a real title/date, accepts past deadlines and optional subjects', () => {
  assert.ok(model.validateTaskInput(input({ title: '  ', dueDate: '' })).title);
  assert.ok(model.validateTaskInput(input({ dueDate: '2026-02-30' })).dueDate);
  assert.ok(model.validateTaskInput(input({ dueTime: '25:00' })).dueTime);
  assert.deepEqual(model.validateTaskInput(input({ dueDate: '2025-01-01' })), {});
  assert.deepEqual(model.validateTaskInput(input({ title: '😀'.repeat(150) })), {});
  assert.ok(model.validateTaskInput(input({ title: 'x'.repeat(151) })).title);
  assert.ok(model.validateTaskInput(input({ description: 'x'.repeat(1001) })).description);
  assert.ok(model.validateTaskInput(input({ subjectCode: 'x'.repeat(21) })).subjectCode);
  assert.ok(model.validateTaskInput(input({ subjectName: 'x'.repeat(151) })).subjectName);
});

test('Manila deadline defaults to 23:59 and explicit times keep their flag', () => {
  const task = model.saveTaskInput(input(), now, 'one');
  assert.equal(task.dueAt, '2026-10-28T15:59:00.000Z');
  assert.equal(task.dueTimeIsDefault, true);
  assert.equal(task.originalDueWeekStart, '2026-10-26');
  assert.match(model.dueLabel(task, now), /Tomorrow, 11:59 PM \(Default\)/);
  const timed = model.saveTaskInput(input({ dueTime: '08:30' }), now, 'two');
  assert.equal(timed.dueAt, '2026-10-28T00:30:00.000Z');
  assert.equal(timed.dueTimeIsDefault, false);
  assert.equal(model.taskToInput(timed).dueTime, '08:30');
});

test('urgency uses named-zone calendar days across local midnight, not priority', () => {
  const instant = new Date('2026-10-27T16:01:00Z'); // Oct28 in Manila
  const make = (dueDate, extra = {}) => model.saveTaskInput(input({ dueDate, ...extra }), now, dueDate);
  assert.equal(model.urgency(make('2026-10-27'), instant), 'red');
  assert.equal(model.urgency(make('2026-10-28', { priority: 'normal' }), instant), 'red');
  assert.equal(model.urgency(make('2026-10-29', { priority: 'high' }), instant), 'yellow');
  assert.equal(model.urgency(make('2026-11-01'), instant), 'green');
  assert.equal(model.urgency(make('2026-10-27', { status: 'completed' }), instant), 'neutral');
});

test('edits preserve original due date/week, creation time and typed subject information', () => {
  const first = model.saveTaskInput(input({ subjectCode: 'oopRgr', subjectName: 'Object Oriented Programming' }), now, 'one');
  const edited = model.saveTaskInput(input({ dueDate: '2026-11-11', subjectCode: first.subjectCode, subjectName: first.subjectName, status: 'inProgress' }), new Date('2026-10-28T08:00Z'), first.id, first);
  assert.equal(edited.originalDueAt, first.originalDueAt);
  assert.equal(edited.originalDueWeekStart, first.originalDueWeekStart);
  assert.equal(edited.createdAt, first.createdAt);
  assert.equal(edited.subjectCode, 'oopRgr');
  assert.notEqual(edited.dueAt, first.dueAt);
  assert.equal(edited.status, 'inProgress');
});

test('filters include In Progress under Pending, retain subject text and sort unfinished first', () => {
  const a = model.saveTaskInput(input({ title: 'Later', dueDate: '2026-11-10', subjectCode: 'OOP', status: 'inProgress' }), now, 'a');
  const b = model.saveTaskInput(input({ title: 'Overdue', dueDate: '2026-10-20' }), now, 'b');
  const c = model.saveTaskInput(input({ title: 'Done', dueDate: '2026-10-01', status: 'completed' }), now, 'c');
  assert.deepEqual(model.visibleTasks([a, b, c], 'pending', null).map(t => t.id), ['b', 'a']);
  assert.deepEqual(model.visibleTasks([a, b, c], 'all', null).map(t => t.id), ['b', 'a', 'c']);
  assert.deepEqual(model.visibleTasks([a, b, c], 'all', model.subjectKey(a)).map(t => t.id), ['a']);
});

test('create/edit/complete/uncomplete/delete persist through repository re-creation', async () => {
  const disk = storage();
  const repo = createDemoTaskRepository(disk, () => now);
  const [task] = await repo.create(input());
  assert.equal((await createDemoTaskRepository(disk).list()).length, 1);
  await repo.update(task.id, input({ title: 'Updated', priority: 'high', status: 'inProgress' }));
  let [updated] = await repo.setCompleted(task.id, true);
  assert.equal(updated.status, 'completed');
  assert.equal(updated.completedAt, now.toISOString());
  [updated] = await repo.setCompleted(task.id, false);
  assert.equal(updated.status, 'pending');
  assert.equal(updated.completedAt, null);
  assert.equal(updated.originalDueAt, task.originalDueAt);
  assert.equal((await createDemoTaskRepository(disk).list())[0].title, 'Updated');
  await repo.remove(task.id);
  assert.deepEqual(await createDemoTaskRepository(disk).list(), []);
  const archived = JSON.parse(disk.value).tasks[0];
  assert.equal(archived.deletedAt, now.toISOString());
  assert.equal(archived.originalDueAt, task.originalDueAt);
  assert.equal('rewardProcessedAt' in archived, false);
});

test('serialized concurrent saves cannot lose a task', async () => {
  const disk = storage();
  const repo = createDemoTaskRepository(disk, () => now);
  await Promise.all(Array.from({ length: 12 }, (_, i) => repo.create(input({ title: `Task ${i}` }))));
  assert.equal((await repo.list()).length, 12);
  assert.equal(new Set(JSON.parse(disk.value).tasks.map(t => t.id)).size, 12);
});

test('failed writes retain the prior saved data and the queue can recover', async () => {
  const disk = storage();
  const repo = createDemoTaskRepository(disk, () => now);
  const [task] = await repo.create(input());
  const original = disk.value;
  disk.fail = true;
  await assert.rejects(repo.setCompleted(task.id, true), /disk unavailable/);
  assert.equal(disk.value, original);
  disk.fail = false;
  assert.equal((await repo.setCompleted(task.id, true))[0].status, 'completed');
});

test('invalid or newer-version storage is never overwritten by hydration or writes', async () => {
  for (const raw of ['not JSON', '{"version":2,"tasks":[]}', '{"version":1,"tasks":[{}]}']) {
    const disk = storage(raw);
    const repo = createDemoTaskRepository(disk, () => now);
    await assert.rejects(repo.list(), /kept unchanged/);
    await assert.rejects(repo.create(input()), /kept unchanged/);
    assert.equal(disk.value, raw);
    assert.equal(disk.writes, 0);
  }
});

test('late-week warning applies only to unfinished tasks in their original week', () => {
  const task = model.saveTaskInput(input(), now, 'one');
  assert.equal(model.needsLateWeekDeleteWarning(task, new Date('2026-10-29T04:00Z')), false);
  assert.equal(model.needsLateWeekDeleteWarning(task, new Date('2026-10-30T04:00Z')), true);
  assert.equal(model.needsLateWeekDeleteWarning(task, new Date('2026-11-01T04:00Z')), true);
  assert.equal(model.needsLateWeekDeleteWarning(task, new Date('2026-11-06T04:00Z')), false);
  assert.equal(model.needsLateWeekDeleteWarning({ ...task, status: 'completed' }, new Date('2026-10-30T04:00Z')), false);
});
