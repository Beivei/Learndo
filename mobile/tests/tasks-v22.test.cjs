const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { React, native, createRenderer, loadComponent, renderToStaticMarkup } = require('./helpers/render-ui.cjs');
const features = path.resolve(__dirname, '../src/features');
const file = name => path.join(features, 'student-tasks', name);
const { emptyTaskInput } = loadComponent(path.join(features, 'tasks/model.ts'));
const { taskSections, deadlinePresentation, subjectChoices, calendarMonth, calendarDays, taskDraftChanged, taskTime } =
  loadComponent(file('v22-model.ts'));
const { createTaskOperations, confirmsTaskChange, completionMessage, isTaskRefusal } = loadComponent(file('v22-operations.ts'));
const { AuthError } = loadComponent(path.join(features, 'auth/contracts.ts'));

const now = new Date('2026-11-18T04:00:00Z');
const draft = { ...emptyTaskInput(), title: 'Read discussion notes', dueDate: '2026-11-18', dueTime: '13:00' };
const task = {
  id: '1', title: draft.title, description: null, subjectCode: null, subjectName: null, priority: 'normal', status: 'pending',
  timeZone: 'Asia/Manila', dueAt: '2026-11-18T05:00:00Z', dueTimeIsDefault: false, originalDueAt: '2026-11-18T05:00:00Z',
  originalDueWeekStart: '2026-11-16', completedAt: null, deletedAt: null,
  createdAt: '2026-11-17T20:00:00Z', updatedAt: '2026-11-17T20:00:00Z',
};
const workspace = (tasks, notice = null) => ({
  tasks, notice, pointsBalance: 60, taskPointsThisPeriod: 40, rewardDate: '2026-11-18', serverNow: now.toISOString(),
});

test('Tasks buckets leave data intact, keep in-progress under Pending and sort by deadline before priority', () => {
  const tasks = [
    { ...task, id: '7', status: 'completed' },
    { ...task, id: '4', dueAt: '2026-11-19T04:00:00Z', priority: 'high' },
    { ...task, id: '3', status: 'inProgress', priority: 'high' },
    { ...task, id: '5', dueAt: '2026-11-18T03:59:59Z', priority: 'high' },
    { ...task, id: '2', dueAt: now.toISOString() },
    task,
  ];
  const index = (filter, high) => taskSections(tasks, filter, high, now).map(s => [s.title, s.data.map(t => t.id)]);
  assert.deepEqual(index('all', false), [['Overdue', ['5']], ['Today', ['2', '3', '1']], ['Upcoming', ['4']], ['Completed', ['7']]]);
  assert.deepEqual(index('pending', true), [['Overdue', ['5']], ['Today', ['3']], ['Upcoming', ['4']]]);
  assert.deepEqual(index('completed', false), [['Completed', ['7']]]);
  assert.deepEqual(index('completed', true), []);
  assert.deepEqual(tasks.map(t => t.id), ['7', '4', '3', '5', '2', '1']);
});

test('deadline labels use account-local dates, exact minutes and distinct urgency wording', () => {
  assert.match(deadlinePresentation(task, now).label, /Due today, 1:00 PM/);
  assert.match(deadlinePresentation(task, now).full, /Wednesday, Nov 18, 2026.*1:00 PM/);
  assert.equal(deadlinePresentation({ ...task, dueAt: now.toISOString() }, now).urgency, 'Due today');
  assert.equal(deadlinePresentation({ ...task, dueAt: '2026-11-18T03:59:59Z' }, now).urgency, 'Overdue');
  assert.deepEqual(deadlinePresentation({ ...task, dueAt: '2026-11-18T16:05:00Z' }, now).label, 'Due tomorrow, 12:05 AM');
  assert.equal(deadlinePresentation({ ...task, status: 'completed' }, now).tone, 'neutral');
});

test('Schedule choices preserve distinct stable subjects with the same code, name and professor', () => {
  const original = { id: 41, code: 'CALC', name: 'Calculus', professor: null, version: 2,
    meetings: [{ dayOfWeek: 1 }, { dayOfWeek: 3 }, { dayOfWeek: 1 }] };
  const options = subjectChoices([original, { ...original, id: 42, meetings: [{ dayOfWeek: 6 }] }]);
  assert.deepEqual(options.map(s => s.id), [41, 42]);
  assert.match(options[0].detail, /Mon · Wed.*Separate subject #41/);
  assert.match(options[1].detail, /Sat.*Separate subject #42/);
  assert.equal(options[0].name, options[1].name);
});

test('calendar uses complete Monday-first months and preserves explicit midnight and default time', () => {
  const feb = calendarDays(calendarMonth('2028-01-31', 1));
  assert.deepEqual(feb.slice(0, 3), [null, '2028-02-01', '2028-02-02']);
  assert.ok(feb.includes('2028-02-29'));
  assert.equal(feb.length % 7, 0);
  assert.equal(taskTime('00:00'), '12:00 AM');
  assert.equal(taskTime('12:00'), '12:00 PM');
  assert.equal(taskTime(null), '11:59 PM');
  assert.equal(taskDraftChanged(draft, { ...draft, dueTime: null }), true);
  assert.equal(taskDraftChanged(draft, { ...draft }), false);
});

test('an ambiguous response freezes only its draft or exact task and never releases the lock on a list refresh', () => {
  const operations = createTaskOperations();
  operations.sync('ready', 7);
  const submitted = { ...draft };
  const create = operations.begin(7, { kind: 'create', draft: submitted });
  submitted.title = 'changed';
  assert.equal(create.operation.draft.title, draft.title);
  assert.equal(operations.begin(7, { kind: 'delete', task }), null);
  assert.equal(operations.settle(7, create, true), true);
  assert.equal(operations.begin(7, { kind: 'create', draft }), null);
  const complete = operations.begin(7, { kind: 'complete', task });
  assert.ok(complete);
  assert.equal(operations.settle(7, complete, true), true);
  assert.equal(operations.begin(7, { kind: 'edit', task, draft }), null);
  assert.equal(operations.snapshot(7).length, 2);
});

test('operations can survive offline restoration for the same owner; stale results cannot cross an owner boundary', () => {
  const operations = createTaskOperations();
  operations.sync('ready', 7);
  const request = operations.begin(7, { kind: 'edit', task, draft });
  operations.sync('unavailable', undefined);
  assert.deepEqual(operations.snapshot(8), []);
  assert.equal(operations.settle(7, request, true), true);
  operations.sync('ready', 7);
  assert.equal(operations.snapshot(7)[0].state, 'uncertain');
  operations.sync('ready', 8);
  operations.sync('ready', 7);
  assert.equal(operations.settle(7, request, false), false);
  assert.deepEqual(operations.snapshot(7), []);
});

test('only an exact successful mutation response confirms a task change', () => {
  assert.equal(confirmsTaskChange({ kind: 'create', draft }, workspace([task], 'Task saved.'), []), true);
  assert.equal(confirmsTaskChange({ kind: 'create', draft }, workspace([task], 'Task saved.'), [task]), false);
  assert.equal(confirmsTaskChange({ kind: 'edit', task, draft }, workspace([task], 'Task saved.'), [task]), true);
  assert.equal(confirmsTaskChange({ kind: 'edit', task, draft }, workspace([{ ...task, dueTimeIsDefault: true }], 'Task saved.'), [task]), false);
  assert.equal(confirmsTaskChange({ kind: 'complete', task }, workspace([{ ...task, status: 'completed' }]), [task]), true);
  assert.equal(confirmsTaskChange({ kind: 'complete', task }, workspace([{ ...task, createdAt: now.toISOString(), status: 'completed' }]), [task]), false);
  assert.equal(confirmsTaskChange({ kind: 'delete', task }, workspace([]), [task]), false);
  assert.equal(confirmsTaskChange({ kind: 'delete', task }, workspace([], 'Task removed from your list. Its history is preserved.'), [task]), true);
});

test('only confirmed pre-write refusals are clearable and rewards use the server notice, never the balance', () => {
  assert.equal(isTaskRefusal(new AuthError('invalid_task', 'Check the date.', 400)), true);
  assert.equal(isTaskRefusal(new AuthError('invalid_task', 'Unknown API response.', 503)), false);
  for (const code of ['network', 'invalid_tasks', 'task_unavailable', 'stale_account'])
    assert.equal(isTaskRefusal(new AuthError(code, 'Refresh.')), false);
  assert.equal(completionMessage(task, 'Completed. +7 points.'), 'Task completed. +7 points.');
  assert.match(completionMessage(task, 'Completed. Daily task points limit reached; first completion recorded.'), /points limit reached/);
  assert.match(completionMessage(task, null), /reward amount is unavailable/);
  assert.match(completionMessage({ ...task, sharedSource: { kind: 'section' } }, 'Class task completion saved.'), /reward amount is unavailable/);
});

test('an empty 401 response expires the authenticated Tasks session', async () => {
  const { createStudentTasksApi } = loadComponent(file('api.ts'));
  const { createSession } = loadComponent(path.join(features, 'auth/session.ts'));
  let stored = 'ld1_' + 'H'.repeat(43);
  const owner = { id: 7, email: 'fixture@example.invalid', timeZoneId: 'Asia/Manila', fullName: 'Fixture' };
  const session = createSession({ me: async () => owner }, {
    get: async () => stored, set: async value => { stored = value; }, remove: async () => { stored = null; },
  });
  await session.restore();
  const api = createStudentTasksApi('https://example.invalid', session.request, async () => new Response(null, { status: 401 }));
  await assert.rejects(api.list(), error => error.code === 'invalid_session' && error.status === 401);
  assert.equal(session.getState().stage, 'signedOut');
  assert.equal(stored, null);
});

function renderList(tasks, fontScale = 1) {
  const rn = { ...native, useWindowDimensions: () => ({ width: 320, height: 568, fontScale }),
    SectionList: ({ sections, renderItem, renderSectionHeader, ListEmptyComponent }) => React.createElement('section', null,
      sections.length ? sections.map(section => React.createElement(React.Fragment, { key: section.title }, renderSectionHeader({ section }),
        ...section.data.map(item => React.createElement(React.Fragment, { key: item.id }, renderItem({ item }))))) : ListEmptyComponent),
  };
  function fail() { throw Error('A rendered fixture must not contact the API'); }
  const state = { user: { id: 7, timeZoneId: 'Asia/Manila' }, stage: 'ready', busy: false };
  const renderer = createRenderer({
    files: {
      [file('provider.tsx')]: { useStudentWorkspace: () => ({ data: workspace(tasks), busy: false, error: null, refresh: fail, change: fail }) },
      [file('use-minute.ts')]: { useMinute: () => now },
      [path.join(features, 'auth/provider.tsx')]: { useAuth: () => ({ state, session: { getState: () => state, request: fail } }) },
      [path.join(features, 'auth/config.ts')]: { authBaseUrl: 'https://example.invalid' },
      [path.join(features, 'shop/audio-player-provider.tsx')]: { useCompletionAudio: () => ({ completed: fail }) },
    },
    modules: {
      'react-native': rn, 'react-native-safe-area-context': { SafeAreaView: rn.View },
      'expo-router': { useFocusEffect() {}, useLocalSearchParams: () => ({}), useRouter: () => ({}) },
      'expo-status-bar': { StatusBar: () => null },
    },
  });
  return renderToStaticMarkup(React.createElement(renderer.loadComponent(file('tasks-screen.tsx')).StudentTasksScreen));
}

test('rendered Tasks card shows deadline, priority, full accessible title and in-progress tag with no direct edit/delete buttons', () => {
  const html = renderList([{ ...task, priority: 'high', status: 'inProgress', subjectCode: 'CALC', subjectName: 'Calculus' }], 2);
  assert.match(html, /Mark as completed: Read discussion notes/);
  assert.match(html, /High priority\./);
  assert.match(html, /CALC · Calculus/);
  assert.match(html, /In progress/);
  assert.match(html, /Due today, 1:00 PM/);
  assert.match(html, /aria-label="Add task"/);
  assert.doesNotMatch(html, /Open your profile|Your Tasks|Delete task|Edit task|Default/);
});

test('rendered empty Tasks uses the approved text and keeps Add task accessible', () => {
  const html = renderList([]);
  assert.match(html, /No tasks yet/);
  assert.match(html, /Add a task to get started/);
  assert.match(html, /aria-label="Add task"/);
});

