const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const source = name => path.resolve(__dirname, '../src', name);
const { nextTaskSuggestion, nextClassMeeting } = load(source('features/dashboard/insights.ts'));
const { taskStatusLabel } = load(source('features/tasks/presentation.ts'));
const { taskEntry } = load(source('features/tasks/entry.ts'));
const taskModel = load(source('features/tasks/model.ts'));
const schedule = load(source('features/schedule/model.ts'));
const { createDemoTaskRepository, DEMO_TASKS_KEY } = load(source('features/tasks/repository.ts'));
const { uiColors, uiMetrics } = load(source('theme/ui-tokens.ts'));
const { contrastRatio, palettes } = load(source('theme/palettes.ts'));
const now = new Date('2026-10-28T04:00:00Z'); // Wednesday, noon in Manila.
const task = (id, changes = {}) => taskModel.saveTaskInput({ ...taskModel.emptyTaskInput(), title: id, dueDate: '2026-10-28', ...changes }, now, id);
const meeting = (id, changes = {}) => schedule.saveClassInput({ ...schedule.emptyClassInput(3), courseCode: 'OOP', courseName: id,
  startTime: '13:00', endTime: '14:00', ...changes }, now, id);

test('Home suggests the real earliest upcoming deadline without promoting a later High task', () => {
  const items = [task('high-later', { dueDate: '2026-11-02', priority: 'high' }), task('first', { dueDate: '2026-10-27' }),
    task('in-progress', { status: 'inProgress' }), task('completed', { dueDate: '2026-10-20', status: 'completed' }),
    { ...task('deleted', { dueDate: '2026-10-19' }), deletedAt: now.toISOString() }];
  const before = JSON.stringify(items);
  const result = nextTaskSuggestion(items, now);
  assert.equal(result.task.id, 'in-progress');
  assert.equal(result.task, items[2]);
  assert.match(result.reason, /^Due today/);
  assert.equal(JSON.stringify(items), before);
});

test('Home does not invent a suggestion when all tasks are completed, deleted or absent', () => {
  for (const items of [[], [task('done', { status: 'completed' })], [{ ...task('deleted'), deletedAt: now.toISOString() }]])
    assert.equal(nextTaskSuggestion(items, now), null);
});

test('suggestion explanations exclude elapsed deadlines and distinguish today from future work', () => {
  assert.equal(nextTaskSuggestion([task('late-today', { dueTime: '11:59' })], now), null);
  assert.match(nextTaskSuggestion([task('today', { dueTime: '12:01' })], now).reason, /^Due today/);
  assert.match(nextTaskSuggestion([task('future', { dueDate: '2026-10-29' })], now).reason, /work ahead/);
  assert.match(nextTaskSuggestion([task('exact', { dueTime: '12:00' })], now).reason, /^Due today/);
});

test('next-class panel chooses a current meeting over a later saved meeting', () => {
  const first = meeting('Current', { startTime: '11:00', endTime: '12:30', room: '401' });
  const result = nextClassMeeting([meeting('Later'), first], now);
  assert.equal(result.meeting, first); assert.equal(result.happeningNow, true); assert.equal(result.dayLabel, 'Today');
  assert.equal(result.meeting.room, '401');
});

test('a meeting is current at its start and stops being current at its end', () => {
  const first = meeting('First', { startTime: '11:00', endTime: '12:00' }), second = meeting('Second');
  assert.equal(nextClassMeeting([first, second], new Date('2026-10-28T03:00:00Z')).happeningNow, true);
  assert.equal(nextClassMeeting([first, second], now).meeting.id, 'Second');
  assert.equal(nextClassMeeting([first, second], now).happeningNow, false);
});

test('next-class selection rolls forward after today and preserves the weekly schedule', () => {
  const items = [meeting('Finished', { startTime: '09:00', endTime: '10:00' }), meeting('Thursday', { dayOfWeek: 4 })];
  const before = JSON.stringify(items), result = nextClassMeeting(items, now);
  assert.equal(result.meeting.id, 'Thursday'); assert.equal(result.dayLabel, 'Tomorrow');
  assert.equal(JSON.stringify(items), before);
});

test('next-class selection skips Sunday and can find the same weekday next week', () => {
  const monday = meeting('Monday', { dayOfWeek: 1 });
  const sundayResult = nextClassMeeting([monday], new Date('2026-11-01T04:00:00Z'));
  assert.equal(sundayResult.meeting.id, 'Monday'); assert.equal(sundayResult.dayLabel, 'Tomorrow');
  const nextWeek = nextClassMeeting([meeting('Weekly', { startTime: '09:00', endTime: '10:00' })], now);
  assert.equal(nextWeek.meeting.id, 'Weekly'); assert.equal(nextWeek.happeningNow, false);
  assert.match(nextWeek.dayLabel, /Wednesday/); assert.match(nextWeek.dayLabel, /Nov 4/);
  assert.equal(nextClassMeeting([], now), null);
});

test('next-class day uses Manila even while the UTC date is still yesterday', () => {
  const result = nextClassMeeting([meeting('Wednesday'), meeting('Thursday', { dayOfWeek: 4, startTime: '00:01', endTime: '01:00' })],
    new Date('2026-10-28T16:01:00Z'));
  assert.equal(result.meeting.id, 'Thursday'); assert.equal(result.happeningNow, true); assert.equal(result.dayLabel, 'Today');
});

test('text urgency labels retain red/yellow/green rules independently of priority', () => {
  const cases = [
    [{ dueDate: '2026-10-27' }, 'Overdue', 'red'],
    [{ dueTime: '11:00' }, 'Overdue', 'red'],
    [{ dueTime: '13:00' }, 'Due today', 'red'],
    [{ dueDate: '2026-10-29' }, 'Due tomorrow', 'yellow'],
    [{ dueDate: '2026-10-30', priority: 'high' }, 'Due later', 'green'],
    [{ status: 'completed', dueDate: '2026-10-20' }, 'Completed', 'neutral'],
  ];
  for (const [changes, label, tone] of cases) assert.deepEqual(taskStatusLabel(task('one', changes), now), { label, tone });
});

test('Home task entry resolves the current saved version and never creates a replacement for a missing ID', async () => {
  const original = task('real', { subjectCode: 'OOP', priority: 'high' });
  let raw = JSON.stringify({ version: 1, tasks: [original] }), writes = 0;
  const repository = createDemoTaskRepository({ async getItem(key) { assert.equal(key, DEMO_TASKS_KEY); return raw; },
    async setItem(key, value) { assert.equal(key, DEMO_TASKS_KEY); writes++; raw = value; } }, () => now);
  await repository.update('real', { ...taskModel.taskToInput(original), title: 'Updated after Home loaded' });
  const before = raw, oldWrites = writes, saved = await repository.list();
  const result = taskEntry(saved, { taskId: 'real' });
  assert.equal(result.kind, 'edit'); assert.equal(result.task.title, 'Updated after Home loaded');
  assert.equal(result.task.originalDueAt, original.originalDueAt);
  assert.equal(result.task.originalDueWeekStart, original.originalDueWeekStart);
  assert.deepEqual(taskEntry(saved, { taskId: 'not-present' }), { kind: 'unavailable' });
  nextTaskSuggestion(saved, now); taskStatusLabel(saved[0], now);
  assert.equal(raw, before); assert.equal(writes, oldWrites);
  assert.equal(JSON.parse(raw).version, 1);
});

test('task entry refuses deleted records and ambiguous parameters; Add remains explicit', () => {
  assert.deepEqual(taskEntry([{ ...task('deleted'), deletedAt: now.toISOString() }], { taskId: 'deleted' }), { kind: 'unavailable' });
  assert.equal(taskEntry([task('real')], { taskId: ['real', 'other'] }), null);
  assert.equal(taskEntry([task('real')], {}), null);
  assert.deepEqual(taskEntry([], { create: 'yes' }), { kind: 'create' });
  assert.equal(taskEntry([], { create: 'no' }), null);
});

for (const code of Object.keys(palettes)) {
  test(`${code}: normal text, actions and urgency labels meet 4.5:1 in the new UI`, () => {
    const c = uiColors(code);
    for (const surface of [c.surface, c.background, c.subtle]) {
      for (const ink of [c.text, c.muted, c.action, c.star, c.error]) assert.ok(contrastRatio(ink, surface) >= 4.5, `${ink} on ${surface}`);
    }
    assert.ok(contrastRatio(c.onPrimary, c.primary) >= 4.5);
    for (const status of Object.values(c.urgency)) assert.ok(contrastRatio(status.text, status.background) >= 4.5);
    assert.ok(contrastRatio(c.error, c.surface) >= 4.5);
    assert.ok(contrastRatio(c.outline, c.surface) >= 3);
  });
}

test('the opt-in foundation retains all four purchased theme identities and minimum control size', () => {
  assert.equal(Object.keys(palettes).length, 4);
  for (const code of Object.keys(palettes)) {
    assert.equal(uiColors(code).primary, palettes[code].primary);
    assert.equal(uiColors(code).dark, palettes[code].dark);
  }
  assert.ok(uiMetrics.touch >= 48);
});
