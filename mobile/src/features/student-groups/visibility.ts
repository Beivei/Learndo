import type { ClassRecord } from '../schedule/model';
import type { TaskRecord } from '../tasks/model';

// The server can still return existing Class Group records. Hide them in the student UI.
export function visibleStudentTasks(tasks: TaskRecord[]): TaskRecord[] {
  return tasks.filter(task => task.sharedSource?.kind !== 'section');
}

export function visibleStudentMeetings(meetings: ClassRecord[]): ClassRecord[] {
  return meetings.filter(meeting => meeting.source !== 'section');
}
