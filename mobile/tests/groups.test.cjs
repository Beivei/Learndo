const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const model = load(path.resolve(__dirname, '../src/features/groups/model.ts'));
const { createGroupsRepository, DEMO_GROUPS_KEY } = load(path.resolve(__dirname, '../src/features/groups/repository.ts'));
const { sampleGroups } = load(path.resolve(__dirname, '../src/features/groups/samples.ts'));
const { LOCAL_USER, SubjectConflictError, validGroups, validateCreate, conflictsFor, sectionForMember, subjectForMember, selectedSubjects, roster, publicSubject, weeklyProgress, safeLink } = model;
const date = '2026-10-29T04:00:00.000Z';
function setup() {
  const data = new Map(['tasks', 'classes', 'focus', 'shop', 'preferences'].map(domain => [`@learndo/demo-${domain}:v1`, 'preserved ' + domain]));
  const writes = []; let fail = false, now = new Date(date), count = 0;
  const id = kind => `${kind}-${++count}`;
  const storage = { getItem: async key => data.get(key) ?? null, setItem: async (key, value) => { if (fail) throw Error('Storage full'); data.set(key, value); writes.push(key); } };
  return { data, writes, storage, id, repo: createGroupsRepository(storage, () => now, id), clock: value => { now = new Date(value); }, fail: value => { fail = value; }, reopen: () => createGroupsRepository(storage, () => now, id) };
}
const input = () => ({ name: '  I-NEW  ', year: '2026', capacity: '2', subjects: [{ key: 'draft-1', code: 'NEW101', name: 'New Subject', selected: true, meetings: [] }] });
const memberSection = state => state.sections.find(s => s.members.some(m => m.userId === LOCAL_USER && m.role === 'Member'));
const presidentSection = state => state.sections.find(s => s.members.some(m => m.userId === LOCAL_USER && m.role === 'President'));

test('Groups seeds exactly two sample sections with one local user in different roles and no conflicts', async () => {
  const s = setup(), state = await s.repo.get(); assert.equal(state.version, 1); assert.equal(state.sections.length, 2); assert.equal(validGroups(state), true);
  assert.equal(presidentSection(state).members.find(m => m.userId === LOCAL_USER).role, 'President'); assert.equal(memberSection(state).members.find(m => m.userId === LOCAL_USER).role, 'Member');
  for (const section of state.sections) assert.deepEqual(conflictsFor(state, section, selectedSubjects(section)), []);
  assert.deepEqual(s.writes, [DEMO_GROUPS_KEY]);
});
test('Reopening Groups preserves saved samples and never seeds new IDs or work again', async () => {
  const s = setup(); await s.repo.get(); const raw = s.data.get(DEMO_GROUPS_KEY); s.clock('2026-11-05T04:00:00Z'); await s.reopen().get(); assert.equal(s.data.get(DEMO_GROUPS_KEY), raw); assert.equal(s.writes.length, 1);
});
test('Create section persists a President membership counting toward capacity and generates a unique local code', async () => {
  const s = setup(); await s.repo.get(); const state = await s.repo.create(input()); const added = state.sections.at(-1);
  assert.equal(added.name, 'I-NEW'); assert.equal(added.members.length, 1); assert.equal(added.members[0].role, 'President'); assert.equal(added.capacity, 2); assert.equal(added.semester, 1);
  assert.equal(added.tasks.length, 0); assert.equal(added.subjects[0].meetUrl, null); assert.equal(new Set(state.sections.map(section => section.code)).size, 3);
  assert.deepEqual((await s.reopen().get()).sections.at(-1), added);
});
test('Create accepts zero or multiple independent meetings, with separate building and room', async () => {
  const s = setup(); await s.repo.get(); const draft = input(); draft.subjects[0].meetings = [
    { key: 'm1', day: 3, start: '09:00', end: '12:00', building: '  Building 3 ', room: '204' },
    { key: 'm2', day: 4, start: '10:00', end: '13:00', building: 'HPSB', room: '1004' },
  ];
  const section = (await s.repo.create(draft)).sections.at(-1); assert.equal(section.subjects[0].meetings.length, 2); assert.equal(section.subjects[0].meetings[0].building, 'Building 3'); assert.equal(section.subjects[0].meetings[1].room, '1004');
});
test('Offered subjects remain distinct from President personal selections', async () => {
  const s = setup(); await s.repo.get(); const draft = input(); draft.subjects.push({ key: 'offered-only', code: 'OOPRGR', name: 'Offered but not taken', selected: false, meetings: [] });
  const section = (await s.repo.create(draft)).sections.at(-1); assert.equal(section.subjects.length, 2); assert.equal(selectedSubjects(section).length, 1); assert.equal(selectedSubjects(section)[0].code, 'NEW101');
});
test('Create rejects missing/invalid year, capacity, subject, duplicate codes and zero personal subjects without writes', async () => {
  const s = setup(); await s.repo.get(); const before = s.data.get(DEMO_GROUPS_KEY);
  const variants = [{ ...input(), name: ' ' }, { ...input(), year: '2026-2027' }, { ...input(), capacity: '0' }, { ...input(), capacity: '1.5' }, { ...input(), capacity: '2147483648' }, { ...input(), subjects: [] }, { ...input(), subjects: [{ ...input().subjects[0], selected: false }] }, { ...input(), subjects: [input().subjects[0], { ...input().subjects[0], key: 'other', code: ' new101 ' }] }];
  for (const draft of variants) await assert.rejects(s.repo.create(draft)); assert.equal(s.data.get(DEMO_GROUPS_KEY), before);
});
test('Meetings require supported weekday and increasing valid times; no overlap policy is invented', () => {
  const draft = input(); const meeting = { key: 'm1', day: 1, start: '09:00', end: '10:00', building: '', room: '' };
  for (const patch of [{ day: 0 }, { day: 7 }, { start: '25:00' }, { end: '09:00' }]) { draft.subjects[0].meetings = [{ ...meeting, ...patch }]; assert.throws(() => validateCreate(draft)); }
  draft.subjects[0].meetings = [meeting, { ...meeting, key: 'm2', start: '09:30' }]; assert.doesNotThrow(() => validateCreate(draft));
});
test('Below-capacity join requires explicit valid subjects and persists only a Member membership', async () => {
  const s = setup(); const state = await s.repo.get(), target = memberSection(state), chosen = selectedSubjects(target)[0];
  await s.repo.leave(target.id); const joined = await s.repo.join(' lrnec02 ', [chosen.id]); const section = joined.sections.find(section => section.id === target.id);
  assert.equal(section.members.find(m => m.userId === LOCAL_USER).role, 'Member'); assert.deepEqual(section.members.find(m => m.userId === LOCAL_USER).subjectIds, [chosen.id]);
  assert.equal((await s.reopen().get()).sections.find(section => section.id === target.id).members.length, target.members.length);
});
test('Invalid code, duplicate membership, zero subjects and unknown subject IDs make no join changes', async () => {
  const s = setup(); const state = await s.repo.get(), target = memberSection(state), subject = target.subjects[0];
  await assert.rejects(s.repo.join('wrong', [subject.id]), /not available/); await assert.rejects(s.repo.join(target.code, [subject.id]), /already belong/); await s.repo.leave(target.id);
  const before = s.data.get(DEMO_GROUPS_KEY); for (const ids of [[], ['guessed'], [subject.id, subject.id]]) await assert.rejects(s.repo.join(target.code, ids)); assert.equal(s.data.get(DEMO_GROUPS_KEY), before);
});
test('Full sections never bypass capacity or manufacture an approval/request', async () => {
  const s = setup(); const state = await s.repo.get(), target = memberSection(state); await s.repo.leave(target.id);
  const saved = JSON.parse(s.data.get(DEMO_GROUPS_KEY)), section = saved.sections.find(section => section.id === target.id); section.capacity = section.members.length; s.data.set(DEMO_GROUPS_KEY, JSON.stringify(saved));
  const before = s.data.get(DEMO_GROUPS_KEY); await assert.rejects(s.repo.join(section.code, [section.subjects[0].id]), /full.*62-B/); assert.equal(s.data.get(DEMO_GROUPS_KEY), before); assert.equal(s.data.get(DEMO_GROUPS_KEY).includes('Pending'), false);
});
test('Normalized code conflict identifies the source; refused join leaves both sections untouched', async () => {
  const s = setup(); const state = await s.repo.get(), target = memberSection(state); await s.repo.leave(target.id); const before = s.data.get(DEMO_GROUPS_KEY);
  await assert.rejects(s.repo.join(target.code, target.subjects.map(s => s.id)), error => error instanceof SubjectConflictError && error.conflicts[0].code === 'OOPRGR' && error.conflicts[0].sectionName.includes('ACSAD'));
  assert.equal(s.data.get(DEMO_GROUPS_KEY), before);
});
test('Keep Existing can drop incoming conflicts and explicitly join the remaining subject; no silent switch', async () => {
  const s = setup(); const state = await s.repo.get(), target = memberSection(state), source = presidentSection(state); await s.repo.leave(target.id);
  const chosen = target.subjects.filter(subject => !conflictsFor(state, target, [subject]).length).map(subject => subject.id);
  const joined = await s.repo.join(target.code, chosen); assert.deepEqual(selectedSubjects(joined.sections.find(section => section.id === source.id)), selectedSubjects(source)); assert.equal(selectedSubjects(joined.sections.find(section => section.id === target.id)).length, 1);
});
test('Create conflict also preserves existing selection until the user changes their own draft', async () => {
  const s = setup(); await s.repo.get(); const draft = input(); draft.subjects[0].code = '  ｏｏｐｒｇｒ  '; const before = s.data.get(DEMO_GROUPS_KEY);
  await assert.rejects(s.repo.create(draft), SubjectConflictError); assert.equal(s.data.get(DEMO_GROUPS_KEY), before);
});
test('Subject uniqueness is scoped to school year and semester, not subject display name', async () => {
  const s = setup(), state = await s.repo.get(), source = presidentSection(state); const proposed = [{ id: 'incoming', code: ' ooprgr ' }];
  assert.equal(conflictsFor(state, { id: 'new', year: source.year, semester: source.semester }, proposed).length, 1);
  assert.deepEqual(conflictsFor(state, { id: 'new', year: source.year + 1, semester: source.semester }, proposed), []);
  assert.deepEqual(conflictsFor(state, { id: 'new', year: source.year, semester: 2 }, proposed), []);
});
test('Serialized concurrent duplicate joins have one winner and cannot duplicate membership', async () => {
  const s = setup(), state = await s.repo.get(), target = memberSection(state); await s.repo.leave(target.id);
  const results = await Promise.allSettled([s.repo.join(target.code, [target.subjects[0].id]), s.repo.join(target.code, [target.subjects[0].id])]); assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((await s.repo.get()).sections.find(section => section.id === target.id).members.filter(m => m.userId === LOCAL_USER).length, 1);
});
test('Regular-member roster exposes only names and role titles, with local Profile display name read through', async () => {
  const s = setup(), state = await s.repo.get(), target = memberSection(state), members = roster(state, target.id, 'My local display name');
  assert.equal(members.some(m => m.name === 'My local display name'), true); for (const member of members) assert.deepEqual(Object.keys(member).sort(), ['name', 'role']);
});
test('Unselected subject content and guessed section IDs are refused, including for a President', async () => {
  const s = setup(), state = await s.repo.get(), target = memberSection(state); const hidden = target.subjects.find(subject => !selectedSubjects(target).some(s => s.id === subject.id));
  assert.throws(() => publicSubject(state, target.id, hidden.id), /not available/); assert.throws(() => sectionForMember(state, 'guessed'), /not available/);
  const draft = input(); draft.subjects.push({ key: 'unselected', code: 'OTHER', name: 'Other', selected: false, meetings: [] }); const created = await s.repo.create(draft), section = created.sections.at(-1); assert.throws(() => subjectForMember(created, section.id, section.subjects[1].id));
});
test('Public assignment presentation contains aggregate counts and own check only, never completion identities', async () => {
  const s = setup(), state = await s.repo.get(), section = presidentSection(state), subject = selectedSubjects(section)[0], view = publicSubject(state, section.id, subject.id), task = view.tasks[0];
  assert.equal(task.completedCount, 1); assert.equal(task.eligibleCount, 3); assert.equal(task.checked, false); assert.equal('completions' in task, false); assert.equal(JSON.stringify(view).includes('sample-alex'), false);
});
test('Checking and unchecking own assignment changes only own check and aggregate, and survives reopening', async () => {
  const s = setup(), state = await s.repo.get(), section = presidentSection(state), subject = selectedSubjects(section)[0], task = section.tasks.find(t => t.subjectId === subject.id), others = task.completions;
  await s.repo.setCompleted(section.id, subject.id, task.id, true); let saved = await s.reopen().get(); let view = publicSubject(saved, section.id, subject.id).tasks[0]; assert.equal(view.checked, true); assert.equal(view.completedCount, 2);
  await s.repo.setCompleted(section.id, subject.id, task.id, false); saved = await s.repo.get(); view = publicSubject(saved, section.id, subject.id).tasks[0]; assert.equal(view.completedCount, 1); assert.equal(view.checked, false); assert.deepEqual(saved.sections.find(s => s.id === section.id).tasks.find(t => t.id === task.id).completions.filter(c => c.userId !== LOCAL_USER), others);
});
test('First-completion time remains unchanged after undo/recheck; no new reward/history is fabricated', async () => {
  const s = setup(), state = await s.repo.get(), section = presidentSection(state), subject = selectedSubjects(section)[0], task = section.tasks[0];
  await s.repo.setCompleted(section.id, subject.id, task.id, true); s.clock('2026-10-30T04:00:00Z'); await s.repo.setCompleted(section.id, subject.id, task.id, false); const saved = await s.repo.setCompleted(section.id, subject.id, task.id, true);
  assert.equal(saved.sections.find(s => s.id === section.id).tasks[0].completions.find(c => c.userId === LOCAL_USER).firstCompletedAt, date);
});
test('Task writes reject another subject, missing assignment and invalid completion state', async () => {
  const s = setup(), state = await s.repo.get(), section = memberSection(state), hidden = section.subjects[1], before = s.data.get(DEMO_GROUPS_KEY);
  await assert.rejects(s.repo.setCompleted(section.id, hidden.id, section.tasks[1].id, true)); await assert.rejects(s.repo.setCompleted(section.id, section.subjects[0].id, 'guessed', true)); await assert.rejects(s.repo.setCompleted(section.id, section.subjects[0].id, section.tasks[0].id, 'yes')); assert.equal(s.data.get(DEMO_GROUPS_KEY), before);
});
test('Weekly progress uses rounded-up half and distinct eligible participants across all selected subjects', async () => {
  const s = setup(), state = await s.repo.get(), section = presidentSection(state); const initial = weeklyProgress(section, new Date(date)); assert.equal(initial.eligible, 4); assert.equal(initial.target, 2); assert.equal(initial.participants, 1);
  for (const subject of selectedSubjects(section)) await s.repo.setCompleted(section.id, subject.id, section.tasks.find(t => t.subjectId === subject.id).id, true);
  const updated = (await s.repo.get()).sections.find(s => s.id === section.id); assert.equal(weeklyProgress(updated, new Date(date)).participants, 2);
  updated.members.pop(); assert.equal(weeklyProgress(updated, new Date(date)).target, 2);
});
test('Weekly progress pauses with no new work or zero eligible members, and is never finalized', async () => {
  const s = setup(); await s.repo.get(); const section = (await s.repo.create(input())).sections.at(-1); assert.equal(weeklyProgress(section, new Date(date)).paused, true);
  section.members = []; assert.equal(weeklyProgress(section, new Date(date)).target, 0); assert.equal(weeklyProgress(section, new Date(date)).paused, true); assert.equal('streak' in weeklyProgress(section, new Date(date)), false);
});
test('Deleted posted work does not create a pause, but its checked completions never count', async () => {
  const s = setup(), state = await s.repo.get(), section = presidentSection(state); for (const task of section.tasks) task.deletedAt = date;
  const progress = weeklyProgress(section, new Date(date)); assert.equal(progress.paused, false); assert.equal(progress.participants, 0);
});
test('Next-week rechecking cannot move original post or first completion into a newer week', async () => {
  const s = setup(), state = await s.repo.get(), section = presidentSection(state); s.clock('2026-11-05T04:00:00Z'); await s.repo.setCompleted(section.id, section.subjects[0].id, section.tasks[0].id, true);
  const saved = (await s.repo.get()).sections.find(s => s.id === section.id), progress = weeklyProgress(saved, new Date('2026-11-05T04:00:00Z')); assert.equal(progress.paused, true); assert.equal(progress.participants, 0);
});
test('Member leave clears own current checks/access, retains first history and preserves other memberships', async () => {
  const s = setup(), state = await s.repo.get(), target = memberSection(state), source = presidentSection(state), subject = selectedSubjects(target)[0], task = target.tasks.find(t => t.subjectId === subject.id);
  await s.repo.setCompleted(target.id, subject.id, task.id, true); const after = await s.repo.leave(target.id); const left = after.sections.find(s => s.id === target.id);
  assert.throws(() => publicSubject(after, target.id, subject.id)); assert.equal(left.tasks.find(t => t.id === task.id).completions.find(c => c.userId === LOCAL_USER).checked, false); assert.equal(left.tasks.find(t => t.id === task.id).completions.find(c => c.userId === LOCAL_USER).firstCompletedAt, date);
  assert.deepEqual(after.sections.find(s => s.id === source.id), source);
});
test('President cannot leave through the Member leave operation', async () => {
  const s = setup(), section = presidentSection(await s.repo.get()), before = s.data.get(DEMO_GROUPS_KEY); await assert.rejects(s.repo.leave(section.id), /President cannot leave/); assert.equal(s.data.get(DEMO_GROUPS_KEY), before);
});
test('Restore requires explicit confirmation; cancellation changes nothing', async () => {
  const s = setup(); await s.repo.get(); await s.repo.create(input()); const before = new Map(s.data); await assert.rejects(s.repo.restoreSamples(false)); await assert.rejects(s.repo.restoreSamples(undefined)); assert.deepEqual(s.data, before);
});
test('Confirmed restore replaces Groups changes with two samples and touches only the Groups key', async () => {
  const s = setup(); await s.repo.get(); await s.repo.create(input()); const before = new Map(s.data); const restored = await s.repo.restoreSamples(true); assert.equal(restored.sections.length, 2);
  for (const [key, raw] of before) if (key !== DEMO_GROUPS_KEY) assert.equal(s.data.get(key), raw); assert.equal(s.writes.every(key => key === DEMO_GROUPS_KEY), true);
});
test('Corrupt/unknown-version and cross-reference-invalid Groups never auto-reset', async () => {
  const s = setup(); const seed = sampleGroups(new Date(date), s.id); seed.sections[0].members[0].subjectIds = ['missing'];
  for (const raw of ['{broken', JSON.stringify({ version: 2, sections: [] }), JSON.stringify(seed)]) {
    s.data.set(DEMO_GROUPS_KEY, raw); await assert.rejects(s.repo.get()); await assert.rejects(s.repo.create(input())); assert.equal(s.data.get(DEMO_GROUPS_KEY), raw);
  }
});
test('Explicit confirmed restore can recover corrupt Groups without clearing any other domain', async () => {
  const s = setup(); s.data.set(DEMO_GROUPS_KEY, '{broken'); const before = new Map(s.data); assert.equal(validGroups(await s.repo.restoreSamples(true)), true);
  for (const [key, raw] of before) if (key !== DEMO_GROUPS_KEY) assert.equal(s.data.get(key), raw);
});
test('Failed persistence preserves the prior Groups value and later saves recover', async () => {
  const s = setup(); await s.repo.get(); const before = s.data.get(DEMO_GROUPS_KEY); s.fail(true); await assert.rejects(s.repo.create(input())); assert.equal(s.data.get(DEMO_GROUPS_KEY), before); s.fail(false); assert.equal((await s.repo.create(input())).sections.length, 3);
});
test('All Groups operations preserve other domains byte-for-byte, with no storage clear API', async () => {
  const s = setup(), baseline = new Map(s.data), state = await s.repo.get(), member = memberSection(state), president = presidentSection(state);
  await s.repo.create(input()); await s.repo.setCompleted(president.id, president.subjects[0].id, president.tasks[0].id, true); await s.repo.leave(member.id); await s.repo.join(member.code, [member.subjects[0].id]); await s.repo.restoreSamples(true);
  for (const [key, raw] of baseline) assert.equal(s.data.get(key), raw); assert.equal(Object.hasOwn(s.storage, 'clear'), false);
});
test('Link presentation allows only safe HTTPS URLs and refuses absent/malformed/active schemes', () => {
  for (const value of [null, '', 'javascript:alert(1)', 'file:///secret', 'data:text/html,hi', 'http://example.com', 'https://test-user:fixture-only@example.com', 'https://exa mple.com', 'not a link']) assert.equal(safeLink(value), null);
  assert.equal(safeLink('https://meet.google.com/'), 'https://meet.google.com/'); assert.equal(safeLink('https://example.com/path?q=1'), 'https://example.com/path?q=1');
});
