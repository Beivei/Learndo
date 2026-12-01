import { createSerialQueue } from '../../data/local-storage';
import type { LocalStorage } from '../../data/local-storage';
import { LOCAL_USER, conflictsFor, normalizeCode, sectionForMember, subjectForMember, SubjectConflictError, validateCreate, validGroups } from './model';
import type { CreateInput, GroupsState, Section } from './model';
import { sampleGroups } from './samples';

export const DEMO_GROUPS_KEY = '@learndo/demo-groups:v1';
let sequence = 0;
const newId = (kind: string) => `${kind}_${Date.now().toString(36)}_${(++sequence).toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
export function createGroupsRepository(storage: LocalStorage, clock = () => new Date(), id = newId) {
  const serial = createSerialQueue();
  async function save(state: GroupsState) {
    if (!validGroups(state)) throw Error('Groups data failed validation. The previous saved data was kept.');
    await storage.setItem(DEMO_GROUPS_KEY, JSON.stringify(state)); return state;
  }
  async function read() {
    const raw = await storage.getItem(DEMO_GROUPS_KEY);
    if (raw === null) return save(sampleGroups(clock(), id));
    try { const parsed: unknown = JSON.parse(raw); if (!validGroups(parsed)) throw Error(); return parsed; }
    catch { throw Error('Saved Groups data could not be read. It has not been replaced. Try again, or explicitly restore sample Groups data.'); }
  }
  const change = (apply: (state: GroupsState) => GroupsState) => serial(async () => save(apply(await read())));
  return {
    get: () => serial(read),
    create: (input: CreateInput) => change(state => {
      validateCreate(input);
      const proposed = { id: id('section'), year: Number(input.year), semester: 1 as const };
      const conflicts = conflictsFor(state, proposed, input.subjects.filter(s => s.selected).map(s => ({ id: s.key, code: s.code })));
      if (conflicts.length) throw new SubjectConflictError(conflicts);
      let code = '';
      for (let i = 0; i < 32; i++) { code = `LD${id('code').replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase()}`; if (!state.sections.some(s => normalizeCode(s.code) === code)) break; code = ''; }
      if (!code) throw Error('A local join code could not be made. Please try again.');
      const subjects = input.subjects.map(s => ({ id: id('subject'), code: s.code.trim(), name: s.name.trim(),
        meetings: s.meetings.map(m => ({ id: id('meeting'), day: m.day, start: m.start, end: m.end, building: m.building.trim(), room: m.room.trim() })), meetUrl: null, materials: [] }));
      const section: Section = { ...proposed, name: input.name.trim(), capacity: Number(input.capacity), code, subjects,
        members: [{ userId: LOCAL_USER, name: 'You', role: 'President', joinedAt: clock().toISOString(), subjectIds: subjects.filter((_, i) => input.subjects[i]!.selected).map(s => s.id) }], tasks: [] };
      return { ...state, sections: [...state.sections, section] };
    }),
    join: (code: string, selected: string[]) => change(state => {
      const section = state.sections.find(s => normalizeCode(s.code) === normalizeCode(code));
      if (!section) throw Error('This local demo code is not available.');
      if (section.members.some(m => m.userId === LOCAL_USER)) throw Error('You already belong to this section.');
      if (section.members.length >= section.capacity) throw Error('This section is full. Overflow requests are deferred to 62-B; nobody was joined.');
      if (!Array.isArray(selected) || !selected.length || new Set(selected).size !== selected.length || selected.some(id => !section.subjects.some(s => s.id === id))) throw Error('Select at least one valid subject.');
      const conflicts = conflictsFor(state, section, section.subjects.filter(s => selected.includes(s.id)));
      if (conflicts.length) throw new SubjectConflictError(conflicts);
      section.members.push({ userId: LOCAL_USER, name: 'You', role: 'Member', joinedAt: clock().toISOString(), subjectIds: [...selected] });
      return state;
    }),
    setCompleted: (sectionId: string, subjectId: string, taskId: string, checked: boolean) => change(state => {
      if (typeof checked !== 'boolean') throw Error('Choose complete or incomplete.');
      const { section } = subjectForMember(state, sectionId, subjectId);
      const task = section.tasks.find(t => t.id === taskId && t.subjectId === subjectId && t.deletedAt === null);
      if (!task) throw Error('This assignment is not available.');
      const existing = task.completions.find(c => c.userId === LOCAL_USER);
      if (existing) existing.checked = checked;
      else if (checked) task.completions.push({ userId: LOCAL_USER, firstCompletedAt: clock().toISOString(), checked: true });
      return state;
    }),
    leave: (sectionId: string) => change(state => {
      const section = sectionForMember(state, sectionId);
      if (section.members.find(m => m.userId === LOCAL_USER)!.role === 'President') throw Error('The President cannot leave here. Ownership transfer or section deletion is deferred.');
      section.members = section.members.filter(m => m.userId !== LOCAL_USER);
      for (const task of section.tasks) { const record = task.completions.find(c => c.userId === LOCAL_USER); if (record) record.checked = false; }
      return state;
    }),
    restoreSamples: (confirmed: boolean) => serial(async () => {
      if (confirmed !== true) throw Error('Restore needs your explicit confirmation. Nothing was replaced.');
      return save(sampleGroups(clock(), id));
    }),
  };
}
export type GroupsRepository = ReturnType<typeof createGroupsRepository>;
