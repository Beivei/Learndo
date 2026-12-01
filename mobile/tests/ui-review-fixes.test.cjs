const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const { React, createRenderer, renderToStaticMarkup } = require('./helpers/render-ui.cjs');
const source = name => path.resolve(__dirname, '../src', name);
const { createMinuteClock } = load(source('features/tasks/minute-clock.ts'));
const presentation = load(source('features/tasks/presentation.ts'));
const insights = load(source('features/dashboard/insights.ts'));
const { createDashboardReader } = load(source('features/dashboard/reader.ts'));
const dashboard = load(source('features/dashboard/model.ts'));
const schedule = load(source('features/schedule/model.ts'));
const calendar = load(source('lib/calendar-time.ts'));
const tasks = load(source('features/tasks/model.ts'));
const { createDemoTaskRepository, DEMO_TASKS_KEY } = load(source('features/tasks/repository.ts'));
const now = new Date('2026-10-28T04:00:00Z'); // Wednesday noon in Manila.
const task = (id, changes = {}) => tasks.saveTaskInput({ ...tasks.emptyTaskInput(), title: id, dueDate: '2026-10-28', ...changes }, now, id);
const meeting = (id, changes = {}) => schedule.saveClassInput({ ...schedule.emptyClassInput(3), courseCode: 'OOP', courseName: id,
  startTime: '11:00', endTime: '13:00', ...changes }, now, id);
function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }

// Pure controller tests with an injected clock: no native focus/AppState lifecycle is simulated.
function clockAt(iso) {
  let time = Date.parse(iso), sequence = 0;
  const jobs = new Map(), callbacks = new Map();
  return {
    now: () => new Date(time),
    set(fn, delay) { const id = ++sequence; jobs.set(id, { at: time + delay, fn }); callbacks.set(id, fn); return id; },
    clear(id) { jobs.delete(id); }, pending: () => jobs.size, latest: () => sequence,
    fireStale(id) { callbacks.get(id)(); }, jump(ms) { time += ms; },
    advance(ms) {
      const until = time + ms;
      while (true) {
        const next = [...jobs].filter(([, j]) => j.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        jobs.delete(next[0]); time = next[1].at; next[1].fn();
      }
      time = until;
    },
  };
}

test('Tasks owns the minute helper and Dashboard preserves the same public function', () => {
  assert.equal(presentation.millisecondsUntilNextMinute, insights.millisecondsUntilNextMinute);
  assert.equal(presentation.millisecondsUntilNextMinute(new Date('2026-10-28T03:59:59.999Z')), 2);
  assert.equal(presentation.millisecondsUntilNextMinute(now), 1);
});

test('focused active clock publishes immediately and reschedules at the true boundary', () => {
  const clock = clockAt('2026-10-28T03:59:30Z'), states = [];
  const controller = createMinuteClock(value => states.push(value.toISOString()), clock.now, clock);
  controller.update(true, true);
  assert.deepEqual(states, ['2026-10-28T03:59:30.000Z']); assert.equal(clock.pending(), 1);
  clock.advance(30000); assert.equal(states.length, 1);
  clock.advance(1); assert.equal(states.at(-1), '2026-10-28T04:00:00.001Z'); assert.equal(clock.pending(), 1);
  clock.advance(60000); assert.equal(states.at(-1), '2026-10-28T04:01:00.001Z'); controller.stop();
});

test('foreground resume refreshes immediately and starts only one timer', () => {
  const clock = clockAt(now.toISOString()), states = [], controller = createMinuteClock(d => states.push(d.getTime()), clock.now, clock);
  controller.update(true, true); controller.update(true, false);
  assert.equal(clock.pending(), 0); clock.jump(120123);
  controller.update(true, true);
  assert.equal(states.at(-1), clock.now().getTime()); assert.equal(clock.pending(), 1);
  controller.stop();
});

test('duplicate active notifications do not create extra timers or clock updates', () => {
  const clock = clockAt(now.toISOString()), states = [], controller = createMinuteClock(d => states.push(d), clock.now, clock);
  controller.update(true, true); const timer = clock.latest();
  for (let i = 0; i < 10; i++) controller.update(true, true);
  assert.equal(clock.latest(), timer); assert.equal(clock.pending(), 1); assert.equal(states.length, 1); controller.stop();
});

test('background stops ticks and rejects a previously queued callback', () => {
  const clock = clockAt(now.toISOString()), states = [], controller = createMinuteClock(d => states.push(d), clock.now, clock);
  controller.update(true, true); const timer = clock.latest(), count = states.length;
  controller.update(true, false); clock.fireStale(timer); clock.advance(180000);
  assert.equal(states.length, count); assert.equal(clock.pending(), 0); controller.stop();
});

test('blur/stop prevents late ticks and refocus receives the current time', () => {
  const clock = clockAt(now.toISOString()), states = [], controller = createMinuteClock(d => states.push(d.getTime()), clock.now, clock);
  controller.update(true, true); const old = clock.latest();
  controller.stop(); const count = states.length;
  clock.jump(70000); clock.fireStale(old); assert.equal(states.length, count);
  controller.update(true, true); assert.equal(states.at(-1), clock.now().getTime()); assert.equal(clock.pending(), 1); controller.stop();
});

test('a focused but inactive app can refresh once without running a timer', () => {
  const clock = clockAt(now.toISOString()), states = [], controller = createMinuteClock(d => states.push(d), clock.now, clock);
  controller.update(true, false); assert.equal(states.length, 1); assert.equal(clock.pending(), 0);
  controller.update(true, false); assert.equal(states.length, 1);
  controller.update(true, true); assert.equal(states.length, 2); assert.equal(clock.pending(), 1); controller.stop();
});

test('clock continues using correct Manila urgency across midnight without storage access', () => {
  const clock = clockAt('2026-10-28T15:59:59Z'), item = task('default-time'), labels = [];
  const controller = createMinuteClock(d => labels.push(presentation.taskStatusLabel(item, d).label), clock.now, clock);
  controller.update(true, true); clock.advance(1001);
  assert.equal(calendar.dateKey(clock.now()), '2026-10-29'); assert.equal(labels.at(-1), 'Overdue'); controller.stop();
});

test('Dashboard warm refresh keeps ready content and advances its clock before reads settle', async () => {
  const pending = deferred(), states = []; let calls = 0, instant = now;
  const reader = createDashboardReader({ tasks: { list: () => ++calls === 1 ? [task('old')] : pending.promise },
    schedule: { list: async () => [meeting('class')] } }, s => states.push(s), () => instant);
  await reader.refresh(); instant = new Date(now.getTime() + 60000);
  const refresh = reader.refresh(); const warm = states.at(-1);
  assert.equal(warm.tasks.status, 'ready'); assert.equal(warm.tasks.data[0].id, 'old');
  assert.equal(warm.classes.status, 'ready'); assert.equal(warm.now, instant);
  pending.resolve([task('new')]); await refresh;
  assert.equal(states.at(-1).tasks.data[0].id, 'new');
});

test('Dashboard warm failure becomes a real error and does not hide the healthy source', async () => {
  const pending = deferred(), states = []; let calls = 0;
  const reader = createDashboardReader({ tasks: { list: () => ++calls === 1 ? [task('old')] : pending.promise },
    schedule: { list: async () => [meeting('healthy')] } }, s => states.push(s), () => now);
  await reader.refresh(); const refresh = reader.refresh(); pending.reject(Error('private detail')); await refresh;
  assert.equal(states.at(-1).tasks.status, 'error'); assert.equal('data' in states.at(-1).tasks, false);
  assert.equal(states.at(-1).classes.data[0].id, 'healthy');
  assert.equal(states.at(-1).tasks.message.includes('private detail'), false);
});

test('a cancelled warm refresh cannot replace cached content with a late result', async () => {
  const pending = deferred(), states = []; let calls = 0;
  const reader = createDashboardReader({ tasks: { list: () => ++calls === 2 ? pending.promise : [task(calls === 1 ? 'first' : 'latest')] },
    schedule: { list: async () => [] } }, s => states.push(s), () => now);
  await reader.refresh(); const old = reader.refresh(); reader.cancel(); const count = states.length;
  pending.resolve([task('late')]); await old; assert.equal(states.length, count);
  await reader.refresh(); assert.equal(states.at(-1).tasks.data[0].id, 'latest');
});

test('Dashboard and Schedule agree at Saturday/Sunday/Monday Manila boundaries', () => {
  const items = [meeting('Saturday', { dayOfWeek: 6 }), meeting('Monday', { dayOfWeek: 1 })];
  for (const [instant, day, expected] of [
    ['2026-10-31T15:59:59Z', 6, ['Saturday']], ['2026-10-31T16:00:00Z', 0, []], ['2026-11-01T16:00:00Z', 1, ['Monday']],
  ]) {
    const date = new Date(instant); assert.equal(schedule.dayForDate(date), day);
    assert.deepEqual(dashboard.todayClasses(items, date).map(c => c.id), expected);
    assert.deepEqual(schedule.classesForDate(items, date).map(c => c.id), expected);
  }
});

function pageRenderer({ taskState, dashboardState } = {}) {
  const router = { navigate() {}, push() {}, setParams() {} };
  return createRenderer({ modules: {
    'expo-router': { useRouter: () => router, useLocalSearchParams: () => ({}), useFocusEffect() {} },
    'expo-status-bar': { StatusBar: () => null },
    'react-native-safe-area-context': { SafeAreaView: require('./helpers/render-ui.cjs').native.View },
    '@react-native-community/datetimepicker': () => null,
  }, files: {
    [source('features/dashboard/use-dashboard.ts')]: { useDashboard: () => dashboardState },
    [source('features/tasks/use-tasks.ts')]: { useTasks: () => ({ tasks: [], loading: false, refreshing: false, busy: false, error: null, refresh: async () => {}, change: async () => true, ...taskState }) },
    [source('features/shop/completion-audio.tsx')]: { useCompletionAudio: () => ({ completed() {} }) },
  } });
}
function parentAttributes(markup, testID) {
  const stack = [];
  for (const token of markup.matchAll(/<(\/?)([a-z][\w-]*)([^>]*)>/g)) {
    const [, closing, tag, attributes] = token;
    if (closing) { stack.pop(); continue; }
    if (/data-testid="([^"]+)"/.exec(attributes)?.[1] === testID) return stack.at(-1)?.attributes;
    if (!['input', 'br', 'img', 'hr', 'meta', 'link'].includes(tag)) stack.push({ tag, attributes });
  }
}
function styleFrom(attributes) {
  const encoded = /data-style="([^"]+)"/.exec(attributes)?.[1];
  return encoded ? JSON.parse(encoded.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#x27;/g, "'")) : {};
}

test('rendered overdue action starts with the complete visible label and actual count', () => {
  const items = [task('past-a', { dueTime: '10:00' }), task('past-b', { dueTime: '11:00' }), task('past-c', { dueDate: '2026-10-27' }), task('future', { dueTime: '14:00' })];
  const renderer = pageRenderer({ dashboardState: { tasks: { status: 'ready', data: items }, classes: { status: 'ready', data: [] }, now, refresh() {} } });
  const { DashboardScreen } = renderer.loadComponent(source('features/dashboard/dashboard-screen.tsx'));
  const html = renderToStaticMarkup(React.createElement(DashboardScreen));
  assert.match(html, /aria-label="Review overdue tasks, 3 unfinished"/);
  assert.match(html, />Review overdue tasks<\/span>/);
});

test('rendered highlighted daily rows keep the Surface radius and explicit clipping', () => {
  const renderer = pageRenderer({ dashboardState: { tasks: { status: 'ready', data: [] }, classes: { status: 'ready', data: [meeting('current')] }, now, refresh() {} } });
  const { DashboardScreen } = renderer.loadComponent(source('features/dashboard/dashboard-screen.tsx'));
  const html = renderToStaticMarkup(React.createElement(DashboardScreen));
  const surface = styleFrom(parentAttributes(html, 'today-class-current'));
  assert.equal(surface.borderRadius, 16); assert.equal(surface.overflow, 'hidden');
});

test('rendered Tasks warm-refresh state keeps FlatList in the existing flex layout', () => {
  const renderer = pageRenderer({ taskState: { tasks: [task('saved work')], loading: false, refreshing: true } });
  const { TasksDemoScreen } = renderer.loadComponent(source('features/tasks/tasks-screen.tsx'));
  const html = renderToStaticMarkup(React.createElement(TasksDemoScreen));
  assert.match(html, /data-native="FlatList"/); assert.match(html, /saved work/); assert.match(html, /aria-label="Refreshing tasks"/);
  assert.equal(styleFrom(parentAttributes(html, 'task-scroll-region')).flex, 1);
  assert.equal(styleFrom(parentAttributes(html, 'task-list-area')).flex, 1);
});

test('rendered Tasks save state keeps the list while cold loading remains explicit', () => {
  const saving = pageRenderer({ taskState: { tasks: [task('saved')], busy: true } });
  const SaveScreen = saving.loadComponent(source('features/tasks/tasks-screen.tsx')).TasksDemoScreen;
  assert.match(renderToStaticMarkup(React.createElement(SaveScreen)), /data-native="FlatList"/);
  const cold = pageRenderer({ taskState: { loading: true, refreshing: true } });
  const ColdScreen = cold.loadComponent(source('features/tasks/tasks-screen.tsx')).TasksDemoScreen;
  const html = renderToStaticMarkup(React.createElement(ColdScreen));
  assert.doesNotMatch(html, /data-native="FlatList"/); assert.match(html, /Loading your tasks/);
});

test('actual repository list excludes soft-deleted records from rendered pending counts', async () => {
  const disk = new Map();
  const repo = createDemoTaskRepository({ async getItem(k) { return disk.get(k) ?? null; }, async setItem(k, v) { disk.set(k, v); } }, () => now);
  const [first] = await repo.create({ ...tasks.emptyTaskInput(), title: 'delete me', dueDate: '2026-10-28' });
  await repo.create({ ...tasks.emptyTaskInput(), title: 'keep me', dueDate: '2026-10-28' }); await repo.remove(first.id);
  const listed = await repo.list(); assert.equal(listed.length, 1);
  assert.equal(JSON.parse(disk.get(DEMO_TASKS_KEY)).tasks.length, 2);
  const renderer = pageRenderer({ taskState: { tasks: listed } });
  const { TasksDemoScreen } = renderer.loadComponent(source('features/tasks/tasks-screen.tsx'));
  const html = renderToStaticMarkup(React.createElement(TasksDemoScreen));
  assert.match(html, /1 pending · 0 completed/); assert.doesNotMatch(html, />delete me</);
});
