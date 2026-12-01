import type { ClassRecord } from './model';
export class ScheduleConflictError extends Error {
  constructor(public conflicts: ClassRecord[], public reviewToken: string) {
    super('These class times overlap. Review the conflicts before saving.');
  }
}
