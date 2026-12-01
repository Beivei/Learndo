import { dateKey, DEMO_TIME_ZONE } from '../../lib/calendar-time';
import { mondayFor } from '../tasks/model';
import { timeMinutes } from '../schedule/model';

export const LOCAL_USER = 'local-user';
export type Role = 'President' | 'Vice President' | 'Secretary' | 'Member';
export interface Meeting { id: string; day: number; start: string; end: string; building: string; room: string }
export interface Subject { id: string; code: string; name: string; meetings: Meeting[]; meetUrl: string | null; materials: { id: string; title: string; url: string }[] }
export interface Member { userId: string; name: string; role: Role; joinedAt: string; subjectIds: string[] }
export interface Completion { userId: string; firstCompletedAt: string; checked: boolean }
export interface Assignment { id: string; subjectId: string; title: string; description: string; postedAt: string; dueAt: string; deletedAt: string | null; completions: Completion[] }
export interface Section { id: string; name: string; year: number; semester: 1 | 2; capacity: number; code: string; subjects: Subject[]; members: Member[]; tasks: Assignment[] }
export interface GroupsState { version: 1; sections: Section[] }
export type MeetingDraft = Omit<Meeting, 'id'> & { key: string };
export interface SubjectDraft { key: string; code: string; name: string; selected: boolean; meetings: MeetingDraft[] }
export interface CreateInput { name: string; year: string; capacity: string; subjects: SubjectDraft[] }
export interface Conflict { subjectId: string; code: string; sectionName: string }
export class SubjectConflictError extends Error {
  constructor(public conflicts: Conflict[]) { super('Some subjects are already selected in another section. Keep the existing selections or cancel.'); }
}
export const normalizeCode = (code: string) => code.normalize('NFKC').trim().toUpperCase();
const text = (value: unknown): value is string => typeof value === 'string';
const nonblank = (value: unknown, max = Number.MAX_SAFE_INTEGER): value is string => text(value) && !!value.trim() && [...value.trim()].length <= max;
const stamp = (value: unknown): value is string => text(value) && value.endsWith('Z') && Number.isFinite(Date.parse(value));
const unique = (values: string[]) => new Set(values).size === values.length;
export function validMeeting(value: Meeting | MeetingDraft) {
  return Number.isInteger(value.day) && value.day >= 1 && value.day <= 6 && timeMinutes(value.start) !== null && timeMinutes(value.end) !== null
    && timeMinutes(value.end)! > timeMinutes(value.start)! && text(value.building) && text(value.room);
}
export function validateCreate(input: CreateInput) {
  if (!nonblank(input.name, 100)) throw Error('Enter a section name, up to 100 characters.');
  if (!/^\d{4}$/.test(input.year) || Number(input.year) < 1000 || Number(input.year) > 9998) throw Error('Enter the four-digit starting school year.');
  if (!/^\d+$/.test(input.capacity) || !Number.isSafeInteger(Number(input.capacity)) || Number(input.capacity) < 1 || Number(input.capacity) > 2147483647) throw Error('Capacity must be a whole number of at least 1, including you.');
  if (!Array.isArray(input.subjects) || !input.subjects.length || !unique(input.subjects.map(s => s.key))) throw Error('Add at least one subject.');
  if (!unique(input.subjects.map(s => normalizeCode(s.code)))) throw Error('Each subject code must be different within this section.');
  for (const subject of input.subjects) {
    if (!nonblank(subject.key) || !nonblank(subject.code, 20) || !nonblank(subject.name, 150) || typeof subject.selected !== 'boolean') throw Error('Each subject needs a code (up to 20 characters) and name (up to 150).');
    if (!Array.isArray(subject.meetings) || !unique(subject.meetings.map(m => m.key)) || subject.meetings.some(m => !nonblank(m.key) || !validMeeting(m))) throw Error('Check each meeting: Monday–Saturday, valid times and an end after the start.');
  }
  if (!input.subjects.some(s => s.selected)) throw Error('Select at least one subject you take. Other offered subjects can remain unselected.');
}
export function conflictsFor(state: GroupsState, section: Pick<Section, 'id' | 'year' | 'semester'>, selected: Pick<Subject, 'id' | 'code'>[]): Conflict[] {
  return selected.flatMap(subject => {
    const source = state.sections.find(other => other.id !== section.id && other.year === section.year && other.semester === section.semester
      && other.members.some(member => member.userId === LOCAL_USER && member.subjectIds.some(id => other.subjects.some(s => s.id === id && normalizeCode(s.code) === normalizeCode(subject.code)))));
    return source ? [{ subjectId: subject.id, code: subject.code, sectionName: source.name }] : [];
  });
}
// Validate local data before accepting it; never turn unreadable/newer storage into a fresh seed.
export function validGroups(value: unknown): value is GroupsState {
  try {
    if (!value || typeof value !== 'object') return false;
    const state = value as GroupsState;
    if (state.version !== 1 || !Array.isArray(state.sections) || !unique(state.sections.map(s => s.id)) || !unique(state.sections.map(s => normalizeCode(s.code)))) return false;
    for (const section of state.sections) {
      if (!nonblank(section.id) || !nonblank(section.name, 100) || !nonblank(section.code, 12) || !Number.isInteger(section.year) || section.year < 1000 || section.year > 9998
        || ![1, 2].includes(section.semester) || !Number.isInteger(section.capacity) || section.capacity < 1 || section.capacity > 2147483647
        || !Array.isArray(section.subjects) || !section.subjects.length || !Array.isArray(section.members) || !Array.isArray(section.tasks)) return false;
      if (!unique(section.subjects.map(s => s.id)) || !unique(section.subjects.map(s => normalizeCode(s.code))) || !unique(section.members.map(m => m.userId)) || !unique(section.tasks.map(t => t.id))) return false;
      for (const s of section.subjects) if (!nonblank(s.id) || !nonblank(s.code, 20) || !nonblank(s.name, 150) || !Array.isArray(s.meetings) || !unique(s.meetings.map(m => m.id))
        || s.meetings.some(m => !nonblank(m.id) || !validMeeting(m)) || !(s.meetUrl === null || text(s.meetUrl)) || !Array.isArray(s.materials)
        || !unique(s.materials.map(r => r.id)) || s.materials.some(r => !nonblank(r.id) || !nonblank(r.title) || !text(r.url))) return false;
      if (section.members.filter(m => m.role === 'President').length !== 1) return false;
      for (const member of section.members) if (!nonblank(member.userId) || !nonblank(member.name, 150) || !['President', 'Vice President', 'Secretary', 'Member'].includes(member.role)
        || !stamp(member.joinedAt) || !Array.isArray(member.subjectIds) || !member.subjectIds.length || !unique(member.subjectIds) || member.subjectIds.some(id => !section.subjects.some(s => s.id === id))) return false;
      for (const task of section.tasks) {
        if (!nonblank(task.id) || !section.subjects.some(s => s.id === task.subjectId) || !nonblank(task.title) || !text(task.description) || !stamp(task.postedAt) || !stamp(task.dueAt)
          || !(task.deletedAt === null || stamp(task.deletedAt)) || !Array.isArray(task.completions) || !unique(task.completions.map(c => c.userId))) return false;
        for (const completion of task.completions) if (!nonblank(completion.userId) || !stamp(completion.firstCompletedAt) || Date.parse(completion.firstCompletedAt) < Date.parse(task.postedAt)
          || typeof completion.checked !== 'boolean' || (completion.checked && !section.members.some(m => m.userId === completion.userId && m.subjectIds.includes(task.subjectId)))) return false;
      }
      const me = section.members.find(m => m.userId === LOCAL_USER);
      if (me && conflictsFor(state, section, section.subjects.filter(s => me.subjectIds.includes(s.id))).length) return false;
    }
    return true;
  } catch { return false; }
}
export function sectionForMember(state: GroupsState, id: string) {
  const section = state.sections.find(s => s.id === id);
  if (!section || !section.members.some(m => m.userId === LOCAL_USER)) throw Error('This section is not available. Join it first.');
  return section;
}
export function subjectForMember(state: GroupsState, sectionId: string, subjectId: string) {
  const section = sectionForMember(state, sectionId);
  const subject = section.subjects.find(s => s.id === subjectId);
  if (!subject || !section.members.find(m => m.userId === LOCAL_USER)!.subjectIds.includes(subject.id)) throw Error('This subject is not available in your selected subjects.');
  return { section, subject };
}
export function selectedSubjects(section: Section) {
  const me = section.members.find(m => m.userId === LOCAL_USER);
  return section.subjects.filter(s => me?.subjectIds.includes(s.id));
}
// Deliberately contains names/roles only, for every role in this milestone.
export function roster(state: GroupsState, sectionId: string, displayName: string) {
  return sectionForMember(state, sectionId).members.map(m => ({ name: m.userId === LOCAL_USER ? displayName : m.name, role: m.role }));
}
export function taskView(section: Section, task: Assignment) {
  const eligible = section.members.filter(m => m.subjectIds.includes(task.subjectId));
  const completedCount = eligible.filter(m => task.completions.some(c => c.userId === m.userId && c.checked)).length;
  return { id: task.id, title: task.title, description: task.description, dueAt: task.dueAt,
    checked: task.completions.some(c => c.userId === LOCAL_USER && c.checked), completedCount, eligibleCount: eligible.length };
}
export function publicSubject(state: GroupsState, sectionId: string, subjectId: string) {
  const { section, subject } = subjectForMember(state, sectionId, subjectId);
  return { id: subject.id, code: subject.code, name: subject.name, meetings: subject.meetings, meetUrl: subject.meetUrl, materials: subject.materials,
    tasks: section.tasks.filter(t => t.subjectId === subjectId && t.deletedAt === null).map(t => taskView(section, t)) };
}
export function weeklyProgress(section: Section, now: Date) {
  const week = mondayFor(dateKey(now, DEMO_TIME_ZONE));
  const eligible = section.members.filter(m => m.subjectIds.length > 0);
  const posted = section.tasks.filter(t => mondayFor(dateKey(new Date(t.postedAt), DEMO_TIME_ZONE)) === week && Date.parse(t.postedAt) <= now.getTime());
  const participants = eligible.filter(m => posted.some(t => !t.deletedAt && m.subjectIds.includes(t.subjectId)
    && t.completions.some(c => c.userId === m.userId && c.checked && Date.parse(c.firstCompletedAt) <= now.getTime() && mondayFor(dateKey(new Date(c.firstCompletedAt), DEMO_TIME_ZONE)) === week))).length;
  const target = Math.ceil(eligible.length / 2);
  return { week, eligible: eligible.length, participants, target, paused: eligible.length === 0 || posted.length === 0,
    reason: eligible.length === 0 ? 'No eligible members' : posted.length === 0 ? 'No new assignments posted this week' : 'Provisional until Sunday ends',
    fraction: target === 0 ? 0 : Math.min(1, participants / target) };
}
export function safeLink(value: string | null): string | null {
  if (!value || /[\s\u0000-\u001f]/.test(value)) return null;
  try { const url = new URL(value); return url.protocol === 'https:' && !!url.hostname && url.hostname.includes('.') && !url.username && !url.password ? url.href : null; } catch { return null; }
}
