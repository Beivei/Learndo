const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const { React, native, loadComponent, renderToStaticMarkup } = require('./helpers/render-ui.cjs');
const source = name => path.resolve(__dirname, '../src', name);
const tasks = load(source('features/tasks/model.ts'));
const { isTaskOverdue } = load(source('features/tasks/presentation.ts'));
const { partitionHomeTasks, nextTaskSuggestion, todayClassRows, nextClassMeeting, millisecondsUntilNextMinute } = load(source('features/dashboard/insights.ts'));
const schedule = load(source('features/schedule/model.ts'));
const { taskEntry } = load(source('features/tasks/entry.ts'));
const { createTaskFeedback, SUCCESS_FEEDBACK_MS } = load(source('features/tasks/feedback.ts'));
const { createDemoTaskRepository, DEMO_TASKS_KEY } = load(source('features/tasks/repository.ts'));
const { TaskListArea } = loadComponent(source('features/tasks/task-list-area.tsx'));
const { TaskCard } = loadComponent(source('features/tasks/task-card.tsx'));
const now = new Date('2026-10-28T04:00:00Z'); // Wednesday, 12:00 Manila.
const task = (id, changes = {}, created = now) => tasks.saveTaskInput({ ...tasks.emptyTaskInput(), title: id, dueDate: '2026-10-28', ...changes }, created, id);
const meeting = (id, changes = {}) => schedule.saveClassInput({ ...schedule.emptyClassInput(3), courseCode: 'OOP', courseName: id,
  startTime: '13:00', endTime: '14:00', ...changes }, now, id);
const ids = items => items.map(item => item.id);

test('Home refreshes just after the minute boundary rather than one arbitrary minute later', () => {
  assert.equal(millisecondsUntilNextMinute(new Date('2026-10-28T03:59:59.999Z')), 2);
  assert.equal(millisecondsUntilNextMinute(new Date('2026-10-28T04:00:00.000Z')), 1);
  assert.equal(millisecondsUntilNextMinute(new Date('2026-10-28T04:00:00.001Z')), 60000);
  assert.equal(millisecondsUntilNextMinute(new Date('2026-10-28T04:00:30.000Z')), 30001);
});

test('deadline time outranks High priority and creation time', () => {
  const items = [task('later-high', { dueTime: '14:00', priority: 'high' }, new Date('2026-10-20T00:00:00Z')),
    task('earlier-normal', { dueTime: '13:00' })];
  assert.deepEqual(ids(tasks.visibleTasks(items, 'pending', null)), ['earlier-normal', 'later-high']);
});

test('High sorts before Normal only when actual deadlines are identical', () => {
  const normal = task('normal', {}, new Date('2026-10-20T00:00:00Z')), high = task('high', { priority: 'high' });
  assert.deepEqual(ids(tasks.visibleTasks([normal, high], 'pending', null)), ['high', 'normal']);
});

test('same deadline and priority use creation time, then a deterministic ID tie-break', () => {
  const older = task('z-old', {}, new Date('2026-10-20T00:00:00Z'));
  const items = [task('b'), task('a'), older];
  assert.deepEqual(ids(tasks.visibleTasks(items, 'pending', null)), ['z-old', 'a', 'b']);
});

test('repeated and permuted evaluations keep identical-deadline order without mutating records', () => {
  const items = [task('c'), task('b', { priority: 'high' }), task('a', { priority: 'high' })];
  const before = JSON.stringify(items);
  for (let i = 0; i < 10; i++) assert.deepEqual(ids(tasks.visibleTasks(i % 2 ? [...items].reverse() : items, 'pending', null)), ['a', 'b', 'c']);
  assert.equal(JSON.stringify(items), before);
});

test('All retains unfinished-before-completed grouping; Pending excludes completed/deleted', () => {
  const pending = task('pending'), complete = task('done', { dueDate: '2026-10-01', status: 'completed' });
  const deleted = { ...task('deleted'), deletedAt: now.toISOString() };
  assert.deepEqual(ids(tasks.visibleTasks([complete, deleted, pending], 'all', null)), ['pending', 'done']);
  assert.deepEqual(ids(tasks.visibleTasks([complete, deleted, pending], 'pending', null)), ['pending']);
});

test('Home upcoming and overdue sections share the approved equal-deadline order', () => {
  const items = [task('future-normal', { dueTime: '13:00' }), task('past-normal', { dueTime: '11:00' }),
    task('future-high', { dueTime: '13:00', priority: 'high' }), task('past-high', { dueTime: '11:00', priority: 'high' })];
  const result = partitionHomeTasks(items, now);
  assert.deepEqual(ids(result.overdue), ['past-high', 'past-normal']);
  assert.deepEqual(ids(result.upcoming), ['future-high', 'future-normal']);
  assert.equal(nextTaskSuggestion(items, now).task.id, 'future-high');
});

test('overdue classification uses time as well as calendar day', () => {
  assert.equal(isTaskOverdue(task('passed', { dueTime: '11:59' }), now), true);
  assert.equal(isTaskOverdue(task('later-today', { dueTime: '12:01' }), now), false);
  assert.equal(isTaskOverdue(task('tomorrow', { dueDate: '2026-10-29' }), now), false);
});

test('the exact deadline is not yet passed; one millisecond later is overdue', () => {
  const item = task('boundary', { dueTime: '12:00' });
  assert.equal(isTaskOverdue(item, now), false);
  assert.equal(nextTaskSuggestion([item], now).task.id, item.id);
  assert.equal(isTaskOverdue(item, new Date(now.getTime() + 1)), true);
  assert.equal(nextTaskSuggestion([item], new Date(now.getTime() + 1)), null);
});

test('old overdue work never displaces a real later-today recommendation', () => {
  const items = [task('old', { dueDate: '2026-09-01', priority: 'high' }), task('today', { dueTime: '13:00' })];
  assert.deepEqual(ids(partitionHomeTasks(items, now).overdue), ['old']);
  assert.equal(nextTaskSuggestion(items, now).task.id, 'today');
});

test('only-overdue and completely empty data do not invent upcoming recommendations', () => {
  const items = [task('past', { dueDate: '2026-10-27' })];
  assert.equal(partitionHomeTasks(items, now).overdue.length, 1);
  assert.deepEqual(partitionHomeTasks(items, now).upcoming, []);
  assert.equal(nextTaskSuggestion(items, now), null);
  assert.deepEqual(partitionHomeTasks([], now), { overdue: [], upcoming: [] });
});

test('overdue counts exclude completed and deleted tasks, while keeping In Progress', () => {
  const items = [task('working', { dueTime: '11:00', status: 'inProgress' }), task('done', { dueTime: '11:00', status: 'completed' }),
    { ...task('deleted', { dueTime: '11:00' }), deletedAt: now.toISOString() }];
  assert.deepEqual(ids(partitionHomeTasks(items, now).overdue), ['working']);
});

test('Manila midnight and default 23:59 time move records without rewriting their deadlines', () => {
  const a = task('yesterday-default'), b = task('new-day', { dueDate: '2026-10-29', dueTime: '00:01' });
  const before = JSON.stringify([a, b]);
  assert.equal(isTaskOverdue(a, new Date('2026-10-28T15:59:00Z')), false);
  const result = partitionHomeTasks([a, b], new Date('2026-10-28T16:00:00Z'));
  assert.deepEqual(ids(result.overdue), ['yesterday-default']); assert.deepEqual(ids(result.upcoming), ['new-day']);
  assert.equal(JSON.stringify([a, b]), before);
});

test('edits, completion and deletion immediately change the next recommendation on a new read', () => {
  const first = task('first', { dueTime: '13:00' }), second = task('second', { dueTime: '14:00' });
  assert.equal(nextTaskSuggestion([first, second], now).task.id, 'first');
  const moved = tasks.saveTaskInput({ ...tasks.taskToInput(first), dueTime: '15:00' }, now, first.id, first);
  assert.equal(nextTaskSuggestion([moved, second], now).task.id, 'second');
  assert.equal(nextTaskSuggestion([{ ...first, status: 'completed' }, second], now).task.id, 'second');
  assert.equal(nextTaskSuggestion([{ ...first, deletedAt: now.toISOString() }, second], now).task.id, 'second');
});

test('overdue review entry is explicit and does not introduce a task status or storage field', () => {
  assert.deepEqual(taskEntry([], { review: 'overdue' }), { kind: 'review-overdue' });
  assert.equal(taskEntry([], { review: ['overdue', 'all'] }), null);
  assert.equal(taskEntry([], { review: 'other' }), null);
});

test("Today's Classes retains every actual daily meeting in chronological order", () => {
  const items = [meeting('Late', { startTime: '15:00', endTime: '16:00' }), meeting('Early', { startTime: '09:00', endTime: '10:00' }),
    meeting('Tomorrow', { dayOfWeek: 4 }), meeting('Middle')];
  const before = JSON.stringify(items), rows = todayClassRows(items, now);
  assert.deepEqual(rows.map(r => r.meeting.id), ['Early', 'Middle', 'Late']);
  assert.equal(new Set(rows.map(r => r.meeting.id)).size, 3); assert.equal(JSON.stringify(items), before);
});

test('current class is highlighted in place while earlier and later classes stay visible', () => {
  const items = [meeting('Past', { startTime: '09:00', endTime: '10:00' }), meeting('Current', { startTime: '11:00', endTime: '12:30', room: 'Room 401' }), meeting('Later')];
  const rows = todayClassRows(items, now);
  assert.deepEqual(rows.map(r => r.highlight), [null, 'current', null]);
  assert.equal(rows[1].meeting.room, 'Room 401');
  assert.equal(nextClassMeeting(items, now).meeting.id, rows[1].meeting.id);
});

test('when no class is running only the next class is highlighted', () => {
  const rows = todayClassRows([meeting('Later', { startTime: '15:00', endTime: '16:00' }), meeting('Next')], now);
  assert.deepEqual(rows.map(r => [r.meeting.id, r.highlight]), [['Next', 'next'], ['Later', null]]);
});

test('daily highlight changes at inclusive start and exclusive end boundaries', () => {
  const items = [meeting('One', { startTime: '11:00', endTime: '12:00' }), meeting('Two', { startTime: '12:00', endTime: '13:00' })];
  assert.deepEqual(todayClassRows(items, new Date('2026-10-28T02:59:00Z')).map(r => r.highlight), ['next', null]);
  assert.deepEqual(todayClassRows(items, new Date('2026-10-28T03:00:00Z')).map(r => r.highlight), ['current', null]);
  assert.deepEqual(todayClassRows(items, now).map(r => r.highlight), [null, 'current']);
});

test('after all daily classes end none is incorrectly highlighted as upcoming', () => {
  const items = [meeting('Done', { startTime: '09:00', endTime: '10:00' })];
  assert.deepEqual(todayClassRows(items, now).map(r => r.highlight), [null]);
  assert.equal(nextClassMeeting(items, now).dayOffset, 7);
});

test('Sunday and empty days have no daily rows but retain a real future weekly meeting', () => {
  const sunday = new Date('2026-11-01T04:00:00Z'), items = [meeting('Monday', { dayOfWeek: 1 })];
  assert.deepEqual(todayClassRows(items, sunday), []);
  assert.equal(nextClassMeeting(items, sunday).dayOffset, 1);
  assert.deepEqual(todayClassRows([], now), []); assert.equal(nextClassMeeting([], now), null);
});

test('daily rows follow the Manila date rather than the still-earlier UTC date', () => {
  const items = [meeting('Wed'), meeting('Thu', { dayOfWeek: 4, startTime: '00:01', endTime: '01:00' })];
  const rows = todayClassRows(items, new Date('2026-10-28T16:01:00Z'));
  assert.deepEqual(rows.map(r => [r.meeting.id, r.highlight]), [['Thu', 'current']]);
});

test('overlapping saved classes remain visible without changing existing overlap rules', () => {
  const rows = todayClassRows([meeting('First', { startTime: '11:00', endTime: '13:00' }), meeting('Second', { startTime: '11:30', endTime: '12:30' })], now);
  assert.equal(rows.length, 2); assert.deepEqual(rows.map(r => r.highlight), ['current', null]);
});

function clock() {
  let time = 0, sequence = 0;
  const scheduled = new Map(), callbacks = new Map();
  return { set(fn, delay) { const id = ++sequence; scheduled.set(id, { at: time + delay, fn }); callbacks.set(id, fn); return id; },
    clear(id) { scheduled.delete(id); }, advance(ms) { time += ms; for (const [id, timer] of [...scheduled]) if (timer.at <= time) { scheduled.delete(id); timer.fn(); } },
    fireCancelled(id) { callbacks.get(id)(); }, latest() { return sequence; }, pending() { return scheduled.size; } };
}

test('success feedback appears immediately then auto-dismisses after the default interval', () => {
  const scheduler = clock(), states = [], feedback = createTaskFeedback(n => states.push(n), scheduler);
  feedback.success('Task saved.'); assert.equal(states.at(-1).message, 'Task saved.');
  scheduler.advance(SUCCESS_FEEDBACK_MS - 1); assert.notEqual(states.at(-1), null);
  scheduler.advance(1); assert.equal(states.at(-1), null);
});

test('new feedback replaces the earlier message and cannot be removed by its old timer', () => {
  const scheduler = clock(), states = [], feedback = createTaskFeedback(n => states.push(n), scheduler);
  feedback.success('First'); const oldTimer = scheduler.latest();
  feedback.success('Second'); scheduler.fireCancelled(oldTimer);
  assert.equal(states.at(-1).message, 'Second'); assert.equal(scheduler.pending(), 1);
});

test('Android accessibility timeout extension invalidates the shorter timer for the same notice', () => {
  const scheduler = clock(), states = [], feedback = createTaskFeedback(n => states.push(n), scheduler);
  const id = feedback.success('Saved'), oldTimer = scheduler.latest();
  feedback.extendSuccessTimeout(id, 20000); scheduler.fireCancelled(oldTimer);
  scheduler.advance(SUCCESS_FEEDBACK_MS); assert.equal(states.at(-1).message, 'Saved');
  scheduler.advance(20000 - SUCCESS_FEEDBACK_MS); assert.equal(states.at(-1), null);
});

test('clearing for filters/new operations prevents stale callbacks and timeout replies from restoring feedback', () => {
  const scheduler = clock(), states = [], feedback = createTaskFeedback(n => states.push(n), scheduler);
  const id = feedback.success('Old'), oldTimer = scheduler.latest();
  feedback.clear(); feedback.extendSuccessTimeout(id, 60000); scheduler.fireCancelled(oldTimer);
  assert.equal(states.at(-1), null); assert.equal(scheduler.pending(), 0);
});

test('meaningful error feedback stays until dismissal or a new operation, not a success timeout', () => {
  const scheduler = clock(), states = [], feedback = createTaskFeedback(n => states.push(n), scheduler);
  feedback.error('Task no longer available.'); scheduler.advance(1000000);
  assert.equal(states.at(-1).kind, 'error'); assert.equal(scheduler.pending(), 0);
  feedback.clear(); assert.equal(states.at(-1), null);
});

test('disposed task screens cannot publish delayed feedback or leave timers running', () => {
  const scheduler = clock(), states = [], feedback = createTaskFeedback(n => states.push(n), scheduler);
  const id = feedback.success('Old'), oldTimer = scheduler.latest(), count = states.length;
  feedback.dispose(); scheduler.fireCancelled(oldTimer); feedback.extendSuccessTimeout(id, 60000); feedback.success('Too late');
  assert.equal(states.length, count); assert.equal(scheduler.pending(), 0);
  feedback.activate(); feedback.success('Fresh'); assert.equal(states.at(-1).message, 'Fresh');
});

test('a delayed accessibility reply for an old operation never changes the new notice', () => {
  const scheduler = clock(), states = [], feedback = createTaskFeedback(n => states.push(n), scheduler);
  const oldId = feedback.success('Old'); feedback.success('New');
  feedback.extendSuccessTimeout(oldId, 60000); scheduler.advance(SUCCESS_FEEDBACK_MS);
  assert.equal(states.at(-1), null);
});

function parentOf(markup, testID) {
  const stack = [];
  for (const token of markup.matchAll(/<(\/?)([a-z][\w-]*)([^>]*)>/g)) {
    const [, closing, tag, attributes] = token;
    if (closing) { stack.pop(); continue; }
    const id = /data-testid="([^"]+)"/.exec(attributes)?.[1];
    if (id === testID) return stack.at(-1)?.id;
    if (!['input', 'br', 'img', 'hr', 'meta', 'link'].includes(tag)) stack.push({ tag, id });
  }
}

test('rendered task feedback is outside the long scroll region with one polite announcement and a dismiss control', () => {
  const records = Array.from({ length: 60 }, (_, i) => task('Task ' + i));
  const scroll = React.createElement(native.ScrollView, { testID: 'task-scroll-region' }, records.map(item => React.createElement(TaskCard, {
    key: item.id, task: item, now, disabled: false, onToggle() {}, onEdit() {}, onDelete() {},
  })));
  const html = renderToStaticMarkup(React.createElement(TaskListArea, { notice: { id: 1, kind: 'success', message: 'Task marked as completed.' }, onDismiss() {} }, scroll));
  assert.equal(parentOf(html, 'task-scroll-region'), 'task-list-area');
  assert.equal(parentOf(html, 'task-feedback-region'), 'task-list-area');
  assert.equal((html.match(/Task marked as completed\./g) || []).length, 1);
  assert.match(html, /aria-live="polite"/); assert.match(html, /aria-label="Dismiss message"/);
});

test('rendered errors keep alert semantics while an absent notice adds no banner', () => {
  const error = renderToStaticMarkup(React.createElement(TaskListArea, { notice: { id: 2, kind: 'error', message: 'Please review this error.' }, onDismiss() {} }));
  assert.match(error, /role="alert"/); assert.match(error, /Please review this error\./);
  const empty = renderToStaticMarkup(React.createElement(TaskListArea, { notice: null, onDismiss() {} }));
  assert.doesNotMatch(empty, /task-feedback-region/);
});

test('new selectors and overdue review keep v1 storage bytes, original dates and unrelated keys unchanged', async () => {
  const record = task('saved', { dueDate: '2026-10-27', priority: 'high' });
  const raw = JSON.stringify({ version: 1, tasks: [record] });
  const disk = new Map([[DEMO_TASKS_KEY, raw], ['@learndo/demo-shop:v1', 'wallet sentinel']]); let writes = 0;
  const repo = createDemoTaskRepository({ async getItem(key) { return disk.get(key) ?? null; }, async setItem(key, value) { writes++; disk.set(key, value); } });
  const saved = await repo.list(); partitionHomeTasks(saved, now); nextTaskSuggestion(saved, now); taskEntry(saved, { review: 'overdue' });
  assert.equal(writes, 0); assert.equal(disk.get(DEMO_TASKS_KEY), raw); assert.equal(disk.get('@learndo/demo-shop:v1'), 'wallet sentinel');
  assert.equal(saved[0].originalDueAt, record.originalDueAt); assert.equal(saved[0].originalDueWeekStart, record.originalDueWeekStart);
});
