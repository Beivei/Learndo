import type { ClassRecord } from '../schedule/model';
export type CorReview = { reviewToken: string; rows: { index: number; duplicate: boolean; duplicateReason?: 'already_saved'|'repeated_in_import'|null; conflicts: ClassRecord[] }[]; newMeetings: number; duplicates: number };
export function parseCorReview(value: unknown): CorReview {
  const r = value as CorReview;
  if (!r || typeof r.reviewToken !== 'string' || !/^[A-F0-9]{64}$/.test(r.reviewToken) || !Array.isArray(r.rows) || r.rows.length < 1 || r.rows.length > 60
    || !Number.isSafeInteger(r.newMeetings) || !Number.isSafeInteger(r.duplicates) || r.newMeetings < 0 || r.duplicates < 0 || r.newMeetings + r.duplicates !== r.rows.length) throw Error('Invalid COR review');
  for (let i = 0; i < r.rows.length; i++) {
    const row = r.rows[i]!;
    if (row.duplicateReason !== undefined && row.duplicateReason !== null && (!row.duplicate || !['already_saved','repeated_in_import'].includes(row.duplicateReason))) throw Error('Invalid duplicate reason');
    if (row.index !== i || typeof row.duplicate !== 'boolean' || !Array.isArray(row.conflicts) || row.conflicts.some(c => !c || typeof c.id !== 'string'
      || typeof c.courseCode !== 'string' || typeof c.courseName !== 'string' || !Number.isInteger(c.dayOfWeek) || c.dayOfWeek < 1 || c.dayOfWeek > 6
      || !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.endTime) || c.startTime >= c.endTime)) throw Error('Invalid COR review row');
  }
  if (r.rows.filter(x => x.duplicate).length !== r.duplicates) throw Error('Invalid duplicate count');
  return r;
}
export class CorReviewChangedError extends Error {
  constructor(public review: CorReview) { super('Your schedule changed. Review the updated duplicates and overlaps before saving.'); this.name = 'CorReviewChangedError'; }
}
