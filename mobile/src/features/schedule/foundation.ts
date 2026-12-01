import type { ClassRecord } from './model';
import { timeMinutes } from './model';

export type TimetableBlock = { meeting: ClassRecord; start: number; duration: number; lane: number; lanes: number; overlap: boolean };
// Half-open intervals: touching endpoints are not overlaps. No subject inference.
export function timetableBlocks(meetings: ClassRecord[]): TimetableBlock[] {
  const sorted = [...meetings].sort((a, b) => timeMinutes(a.startTime)! - timeMinutes(b.startTime)! || timeMinutes(a.endTime)! - timeMinutes(b.endTime)! || a.id.localeCompare(b.id));
  const result: TimetableBlock[] = [];
  let cluster: TimetableBlock[] = [], end = -1;
  function flush() {
    const lanes: number[] = [];
    for (const block of cluster) {
      let lane = lanes.findIndex(until => until <= block.start);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = block.start + block.duration; block.lane = lane;
    }
    for (const block of cluster) { block.lanes = lanes.length; block.overlap = lanes.length > 1; result.push(block); }
    cluster = []; end = -1;
  }
  for (const meeting of sorted) {
    const start = timeMinutes(meeting.startTime)!, until = timeMinutes(meeting.endTime)!;
    if (start >= end) flush();
    cluster.push({ meeting, start, duration: until - start, lane: 0, lanes: 1, overlap: false }); end = Math.max(end, until);
  }
  flush(); return result;
}
export function scheduleFingerprint(meetings: ClassRecord[]) {
  return JSON.stringify([...meetings].sort((a, b) => a.id.localeCompare(b.id)).map(m => [m.id, m.dayOfWeek, m.startTime, m.endTime, m.courseCode, m.courseName, m.professorName, m.room, m.source, m.sectionId]));
}
export function initialTimetableOffset(meetings: ClassRecord[]) {
  return Math.max(0, (meetings.length ? Math.min(...meetings.map(m => timeMinutes(m.startTime)!)) : 480) - 30);
}
