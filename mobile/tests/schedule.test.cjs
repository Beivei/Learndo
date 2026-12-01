const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const model = load(path.resolve(__dirname, '../src/features/schedule/model.ts'));
const { createDemoScheduleRepository, DEMO_CLASSES_KEY, ScheduleConflictError } = load(path.resolve(__dirname, '../src/features/schedule/repository.ts'));
const { createDemoTaskRepository, DEMO_TASKS_KEY } = load(path.resolve(__dirname, '../src/features/tasks/repository.ts'));
const fixedNow = new Date('2026-10-28T04:00:00Z');
const input = changes => ({ ...model.emptyClassInput(1), courseCode: 'oopRgr', courseName: 'Object Oriented Programming', startTime: '09:00', endTime: '10:00', ...changes });
function storage() {
  return {
    values: new Map(), writes: 0, fail: false,
    async getItem(key) { return this.values.get(key) ?? null; },
    async setItem(key, value) {
      if (this.fail) throw new Error('disk unavailable');
      await new Promise(resolve => setTimeout(resolve, 2));
      this.values.set(key, value); this.writes++;
    },
  };
}
async function conflict(action) {
  try { await action(); } catch (e) { assert.ok(e instanceof ScheduleConflictError); return e; }
  assert.fail('Expected a conflict requiring acknowledgement');
}

test('Class validation preserves approved fields, limits and Monday-Saturday only', () => {
  assert.deepEqual(model.validateClassInput(input()), {});
  assert.ok(model.validateClassInput(input({ courseCode: ' ' })).courseCode);
  assert.ok(model.validateClassInput(input({ courseName: '' })).courseName);
  assert.ok(model.validateClassInput(input({ dayOfWeek: 0 })).dayOfWeek);
  assert.ok(model.validateClassInput(input({ dayOfWeek: 7 })).dayOfWeek);
  assert.ok(model.validateClassInput(input({ startTime: '' })).startTime);
  assert.ok(model.validateClassInput(input({ endTime: '24:00' })).endTime);
  assert.ok(model.validateClassInput(input({ endTime: '09:00' })).endTime);
  assert.ok(model.validateClassInput(input({ endTime: '08:00' })).endTime);
  for (const [field, limit] of Object.entries(model.classLimits)) {
    assert.ok(model.validateClassInput(input({ [field]: 'x'.repeat(limit + 1) }))[field]);
    assert.equal(model.validateClassInput(input({ [field]: '😀'.repeat(limit) }))[field], undefined);
  }
  const item = model.saveClassInput(input({ room: 'HPSB 1004 / Lab A', professorName: 'Prof. Dorin' }), fixedNow, 'a');
  assert.equal(item.courseCode, 'oopRgr');
  assert.equal(item.room, 'HPSB 1004 / Lab A');
  assert.equal(item.source, 'manual');
  assert.equal('building' in item, false);
  assert.equal('seriesId' in item, false);
});

test('overlap handles containment/partial/exact matches but excludes other days and adjacent times', () => {
  const existing = model.saveClassInput(input(), fixedNow, 'a');
  for (const [startTime, endTime] of [['08:30', '09:30'], ['09:30', '10:30'], ['08:00', '11:00'], ['09:15', '09:45'], ['09:00', '10:00']]) {
    assert.equal(model.conflictsFor(input({ startTime, endTime }), [existing]).length, 1);
  }
  assert.equal(model.conflictsFor(input({ startTime: '08:00', endTime: '09:00' }), [existing]).length, 0);
  assert.equal(model.conflictsFor(input({ startTime: '10:00', endTime: '11:00' }), [existing]).length, 0);
  assert.equal(model.conflictsFor(input({ dayOfWeek: 4 }), [existing]).length, 0);
  assert.equal(model.conflictsFor(input(), [existing], 'a').length, 0);
});

test('warning makes no write; Save Anyway saves a separate row and preserves the existing class', async () => {
  const disk = storage(), repo = createDemoScheduleRepository(disk, () => fixedNow);
  const [original] = await repo.create(input());
  const before = disk.values.get(DEMO_CLASSES_KEY), writes = disk.writes;
  const proposed = input({ courseCode: 'MATH', startTime: '09:30', endTime: '10:30' });
  const review = await conflict(() => repo.create(proposed));
  assert.equal(disk.values.get(DEMO_CLASSES_KEY), before);
  assert.equal(disk.writes, writes); // Cancel/change-times needs no write.
  const classes = await repo.create(proposed, review.reviewToken);
  assert.equal(classes.length, 2);
  assert.deepEqual(classes.find(c => c.id === original.id), original);
  assert.notEqual(classes[0].id, classes[1].id);
});

test('a new conflict requires a fresh review instead of accepting an outdated Save Anyway', async () => {
  const disk = storage(), repo = createDemoScheduleRepository(disk, () => fixedNow);
  await repo.create(input());
  const proposed = input({ courseCode: 'MATH', startTime: '09:30', endTime: '10:30' });
  const first = await conflict(() => repo.create(proposed));
  await repo.create(input({ courseCode: 'SCI', startTime: '10:00', endTime: '11:00' }));
  const before = disk.values.get(DEMO_CLASSES_KEY);
  const second = await conflict(() => repo.create(proposed, first.reviewToken));
  assert.equal(second.conflicts.length, 2);
  assert.notEqual(first.reviewToken, second.reviewToken);
  assert.equal(disk.values.get(DEMO_CLASSES_KEY), before);
  assert.equal((await repo.create(proposed, second.reviewToken)).length, 3);
});

test('edits exclude themselves but still warn when moved into a different meeting', async () => {
  const disk = storage(), repo = createDemoScheduleRepository(disk, () => fixedNow);
  const [first] = await repo.create(input());
  await repo.create(input({ courseCode: 'MATH', startTime: '10:00', endTime: '11:00' }));
  await repo.update(first.id, input({ room: 'BLDG 2 413' }));
  const proposed = input({ startTime: '09:30', endTime: '10:30' });
  const review = await conflict(() => repo.update(first.id, proposed));
  assert.equal(review.conflicts.length, 1);
  assert.notEqual(review.conflicts[0].id, first.id);
  assert.equal((await repo.update(first.id, proposed, review.reviewToken)).length, 2);
});

test('repeated subjects stay independent through edits, deletes and repository restart', async () => {
  const disk = storage(), repo = createDemoScheduleRepository(disk, () => fixedNow);
  const [monday] = await repo.create(input());
  const both = await repo.create(input({ dayOfWeek: 4, room: 'HPSB 1004' }));
  const thursday = both.find(c => c.dayOfWeek === 4);
  await repo.update(monday.id, input({ courseName: 'Updated Monday', professorName: 'Professor A' }));
  let restored = await createDemoScheduleRepository(disk).list();
  assert.deepEqual(restored.find(c => c.id === thursday.id), thursday);
  assert.equal(restored.find(c => c.id === monday.id).createdAt, monday.createdAt);
  await repo.remove(monday.id);
  restored = await createDemoScheduleRepository(disk).list();
  assert.deepEqual(restored, [thursday]);
});

test('local weekday is correct across UTC midnight and Sunday has no classes', () => {
  assert.equal(model.dayForDate(new Date('2026-11-01T16:30:00Z')), 1); // Monday Manila
  assert.equal(model.dayForDate(new Date('2026-10-30T16:30:00Z')), 6); // Saturday Manila
  const saturday = model.saveClassInput(input({ dayOfWeek: 6 }), fixedNow, 'a');
  assert.deepEqual(model.classesForDate([saturday], new Date('2026-11-01T04:00:00Z')), []);
  assert.equal(model.initialDay(new Date('2026-11-01T04:00:00Z')), 1); // weekly view starts at Monday
  assert.equal(model.classesForDate([saturday], new Date('2026-10-31T04:00:00Z')).length, 1);
  assert.equal(model.timeLabel('00:00'), '12:00 AM');
  assert.equal(model.timeLabel('12:00'), '12:00 PM');
});

test('weekly view sorts each day by start time', () => {
  const late = model.saveClassInput(input({ startTime: '15:00', endTime: '16:00' }), fixedNow, 'a');
  const early = model.saveClassInput(input(), fixedNow, 'b');
  const otherDay = model.saveClassInput(input({ dayOfWeek: 2 }), fixedNow, 'c');
  assert.deepEqual(model.classesForDay([late, otherDay, early], 1).map(c => c.id), ['b', 'a']);
});

test('failed writes retain saved data and do not poison the next operation', async () => {
  const disk = storage(), repo = createDemoScheduleRepository(disk, () => fixedNow);
  const [item] = await repo.create(input());
  const before = disk.values.get(DEMO_CLASSES_KEY);
  disk.fail = true;
  await assert.rejects(repo.update(item.id, input({ room: 'New room' })), /disk unavailable/);
  assert.equal(disk.values.get(DEMO_CLASSES_KEY), before);
  disk.fail = false;
  assert.equal((await repo.update(item.id, input({ room: 'New room' })))[0].room, 'New room');
});

test('unreadable/newer/Sunday data is not erased or silently overwritten', async () => {
  const sunday = { ...model.saveClassInput(input(), fixedNow, 'bad'), dayOfWeek: 0 };
  for (const raw of ['not JSON', '{"version":2,"classes":[]}', JSON.stringify({ version: 1, classes: [sunday] })]) {
    const disk = storage(); disk.values.set(DEMO_CLASSES_KEY, raw);
    const repo = createDemoScheduleRepository(disk);
    await assert.rejects(repo.list(), /kept unchanged/);
    await assert.rejects(repo.create(input()), /kept unchanged/);
    assert.equal(disk.values.get(DEMO_CLASSES_KEY), raw);
    assert.equal(disk.writes, 0);
  }
});

test('concurrent nonconflicting saves cannot lose meetings', async () => {
  const disk = storage(), repo = createDemoScheduleRepository(disk, () => fixedNow);
  await Promise.all(Array.from({ length: 12 }, (_, i) => repo.create(input({ dayOfWeek: i % 6 + 1, startTime: i < 6 ? '09:00' : '11:00', endTime: i < 6 ? '10:00' : '12:00' }))));
  assert.equal((await repo.list()).length, 12);
});

test('Schedule writes never alter the existing Tasks key or saved task format', async () => {
  const disk = storage(), tasks = createDemoTaskRepository(disk, () => fixedNow), schedule = createDemoScheduleRepository(disk, () => fixedNow);
  await tasks.create({ title: 'Lab', description: '', subjectCode: 'oopRgr', subjectName: 'OOP', dueDate: '2026-11-01', dueTime: null, priority: 'high', status: 'pending' });
  const savedTaskBytes = disk.values.get(DEMO_TASKS_KEY);
  const [meeting] = await schedule.create(input());
  await schedule.update(meeting.id, input({ room: 'BLDG 3 413' }));
  await schedule.remove(meeting.id);
  assert.notEqual(DEMO_CLASSES_KEY, DEMO_TASKS_KEY);
  assert.equal(disk.values.get(DEMO_TASKS_KEY), savedTaskBytes);
  assert.equal((await createDemoTaskRepository(disk).list())[0].title, 'Lab');
  assert.deepEqual(await createDemoScheduleRepository(disk).list(), []);
});
