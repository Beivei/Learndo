import { dateKey, deadlineUtc } from '../../lib/calendar-time';
import { mondayFor } from '../tasks/model';
import { LOCAL_USER } from './model';
import type { GroupsState, Section, Subject } from './model';

// Sample classmates/actions, not real accounts or remote activity.
export function sampleGroups(now: Date, id: (kind: string) => string): GroupsState {
  const week = mondayFor(dateKey(now));
  const postedAt = deadlineUtc(week, '00:00')!;
  const joinedAt = new Date(Date.parse(postedAt) - 86400000).toISOString();
  const dueAt = new Date(now.getTime() + 2 * 86400000).toISOString();
  const subject = (code: string, name: string, day: number): Subject => ({ id: id('subject'), code, name,
    meetings: [{ id: id('meeting'), day, start: '09:00', end: '10:30', building: 'Sample Building', room: '204' }],
    meetUrl: 'https://meet.google.com/', materials: [{ id: id('material'), title: 'Sample reference: React Native documentation', url: 'https://reactnative.dev/docs/getting-started' }] });
  const a = [subject('OOPRGR', 'Object-Oriented Programming', 3), subject('MATHE', 'Mathematics', 4)];
  const b = [subject('PURPCOM', 'Purposive Communication', 2), subject('OOPRGR', 'Object-Oriented Programming', 5)];
  function tasks(subjects: Subject[], sampleUser: string) {
    return subjects.map((s, i) => ({ id: id('assignment'), subjectId: s.id, title: i === 0 ? 'Sample assignment: prepare a short outline' : 'Sample project: practice activity',
      description: 'Sample work for the local demo. Check only your own progress; this is not an official submission.', postedAt, dueAt, deletedAt: null,
      completions: i === 0 ? [{ userId: sampleUser, firstCompletedAt: postedAt, checked: true }] : [] }));
  }
  const president: Section = { id: id('section'), name: 'I-ACSAD · Sample', year: Number(dateKey(now).slice(0, 4)), semester: 1, capacity: 6, code: 'LRNAC01', subjects: a,
    members: [
      { userId: LOCAL_USER, name: 'You', role: 'President', joinedAt, subjectIds: a.map(s => s.id) },
      { userId: 'sample-alex', name: 'Alex Reyes (sample)', role: 'Vice President', joinedAt, subjectIds: a.map(s => s.id) },
      { userId: 'sample-bea', name: 'Bea Cruz (sample)', role: 'Secretary', joinedAt, subjectIds: [a[0]!.id] },
      { userId: 'sample-carl', name: 'Carl Santos (sample)', role: 'Member', joinedAt, subjectIds: [a[1]!.id] },
    ], tasks: tasks(a, 'sample-alex') };
  const member: Section = { id: id('section'), name: 'I-ECSAD · Sample', year: president.year, semester: 1, capacity: 4, code: 'LRNEC02', subjects: b,
    members: [
      { userId: 'sample-ben', name: 'Ben Flores (sample)', role: 'President', joinedAt, subjectIds: b.map(s => s.id) },
      { userId: LOCAL_USER, name: 'You', role: 'Member', joinedAt, subjectIds: [b[0]!.id] },
      { userId: 'sample-dana', name: 'Dana Ramos (sample)', role: 'Member', joinedAt, subjectIds: [b[1]!.id] },
    ], tasks: tasks(b, 'sample-ben') };
  return { version: 1, sections: [president, member] };
}
