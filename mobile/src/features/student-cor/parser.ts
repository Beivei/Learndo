import type { ClassInput } from '../schedule/model';
import { timeMinutes, validateClassInput, weekdays } from '../schedule/model';

export type OcrWord = { text: string; page: number; x: number; y: number; width: number; height: number };
export type CorDraftInput = Omit<ClassInput, 'dayOfWeek'> & { dayOfWeek: number };
export type CorDraft = { id: string; input: CorDraftInput; selected: boolean; warnings: string[]; evidence: string };
const cleaned = (s: string) => s.replace(/\s+/g, ' ').trim();
const label = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
function rows(words: OcrWord[]) {
  const lines: OcrWord[][] = [];
  for (const word of [...words].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const line = lines.find(l => Math.abs(l[0]!.y - word.y) <= Math.max(4, Math.min(l[0]!.height, word.height) * 0.55));
    if (line) line.push(word); else lines.push([word]);
  }
  return lines.map(l => l.sort((a, b) => a.x - b.x));
}
const text = (words: OcrWord[]) => cleaned(rows(words).map(l => l.map(w => w.text).join(' ')).join(' '));

// School notation confirmed by the user: TH = Thursday, THS = Thursday/Saturday.
// Consume TH before T; never interpret TH as Tuesday + Thursday.
export function parseCorDays(value: string): number[] {
  const full: Record<string, number> = { monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3,
    thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6 };
  const pieces = value.toLowerCase().trim().split(/[\s,/&+]+/).filter(Boolean), result: number[] = [];
  for (const piece of pieces) {
    if (full[piece]) { result.push(full[piece]); continue; }
    let rest = piece.toUpperCase();
    while (rest) {
      const token = /^(TH|M|T|W|F|S)/.exec(rest)?.[0];
      if (!token) return [];
      result.push(({ M: 1, T: 2, W: 3, TH: 4, F: 5, S: 6 } as Record<string, number>)[token]!); rest = rest.slice(token.length);
    }
  }
  return [...new Set(result)];
}
export function parseCorTimes(value: string) {
  const results: { startTime: string; endTime: string }[] = [];
  // Both meridiems must be present for a 12-hour range; no inferred AM/PM.
  const pattern = /(\d{1,2}):([0-5]\d)\s*(AM|PM)?\s*[-–—]\s*(\d{1,2}):([0-5]\d)\s*(AM|PM)?/gi;
  for (const m of value.matchAll(pattern)) {
    const a = Number(m[1]), b = Number(m[4]);
    if (Boolean(m[3]) !== Boolean(m[6])) continue;
    if (m[3] ? a < 1 || a > 12 || b < 1 || b > 12 : a > 23 || b > 23 || a < 13 && b < 13) continue;
    const hour = (h: number, ampm?: string) => ampm ? h % 12 + (ampm.toUpperCase() === 'PM' ? 12 : 0) : h;
    const startTime = `${String(hour(a, m[3])).padStart(2, '0')}:${m[2]}`, endTime = `${String(hour(b, m[6])).padStart(2, '0')}:${m[5]}`;
    if (startTime < endTime) results.push({ startTime, endTime });
  }
  return results;
}
export function parseCor(words: OcrWord[]): CorDraft[] {
  if (!Array.isArray(words) || words.length > 8000 || words.some(w => typeof w.text !== 'string' || w.text.length > 500
    || ![w.x, w.y, w.width, w.height, w.page].every(Number.isFinite))) throw Error('Invalid scan result. Try a clearer document.');
  const drafts: CorDraft[] = [];
  for (const page of [...new Set(words.map(w => w.page))]) {
    const pageWords = words.filter(w => w.page === page), lines = rows(pageWords);
    const header = lines.find(l => l.some(w => label(w.text) === 'time') && l.some(w => label(w.text) === 'days')
      && l.some(w => label(w.text) === 'room') && l.some(w => ['descriptive', 'title', 'subject', 'descriptivetitle', 'subjectname'].includes(label(w.text))));
    if (!header) continue;
    const at = (...names: string[]) => header.find(w => names.includes(label(w.text)))?.x;
    const codeX = at('course', 'code', 'coursecode', 'subjectcode'), nameX = at('descriptive', 'title', 'subject', 'descriptivetitle', 'subjectname'), sectionX = at('section'), timeX = at('time'), dayX = at('days'), roomX = at('room');
    if ([codeX, nameX, sectionX, timeX, dayX, roomX].some(x => x === undefined)) continue;
    const margin = Math.max(2, header[0]!.height * 0.25), headerBottom = Math.max(...header.map(w => w.y + w.height));
    const belowHeader = pageWords.filter(w => w.y > headerBottom);
    // CORs also contain fee/account/registrar tables. Stop at the course table's
    // total, not at the bottom of the PDF page.
    const footer = rows(belowHeader).find(l => /^total\s*(?:units?|credits?|load)\b/i.test(text(l))
      && l.some(w => w.x < nameX!));
    const tableBottom = footer ? Math.min(...footer.map(w => w.y)) : Infinity;
    const body = belowHeader.filter(w => w.y < tableBottom);
    const codeWords = body.filter(w => w.x >= codeX! - margin && w.x < nameX! - margin);
    const anchors = rows(codeWords).filter(l => /^[A-Z][A-Z0-9 ._-]{0,19}$/i.test(text(l)) && !/^(total|units)$/i.test(text(l)));
    const start = (anchor: OcrWord[]) => {
      const height = Math.max(...anchor.map(w => w.height));
      const center = anchor.reduce((sum, w) => sum + w.y + w.height / 2, 0) / anchor.length;
      return center - height * 0.6;
    };
    for (let i = 0; i < anchors.length; i++) {
      const top = start(anchors[i]!);
      const bottom = i + 1 < anchors.length ? start(anchors[i + 1]!) : Infinity;
      // Glyph tops differ (a short TF/W versus a tall course code). Their centers
      // share the printed row; using tops can steal a day/room from the next row.
      const band = body.filter(w => w.y + w.height / 2 >= top && w.y + w.height / 2 < bottom && !/^total$/i.test(w.text));
      const cell = (start: number, end = Infinity) => text(band.filter(w => w.x >= start - margin && w.x < end - margin));
      const courseCode = text(anchors[i]!), courseName = cell(nameX!, sectionX!);
      const rawTime = cell(timeX!, dayX!), rawDay = cell(dayX!, roomX!), room = cell(roomX!);
      const days = parseCorDays(rawDay), times = parseCorTimes(rawTime);
      const timeTokens = rawTime.match(/\d{1,2}:[0-5]\d/g)?.length ?? 0;
      const incompleteRanges = timeTokens > times.length * 2;
      const ambiguousPairing = incompleteRanges || times.length > 1 && days.length > 0 && times.length !== days.length;
      const count = Math.max(days.length, times.length, Math.ceil(timeTokens / 2), 1);
      for (let k = 0; k < count; k++) {
        const time = ambiguousPairing ? undefined : times.length === 1 ? times[0] : times[k];
        const input = { courseCode, courseName, professorName: '', room, dayOfWeek: days[k] ?? 0,
          startTime: time?.startTime ?? '', endTime: time?.endTime ?? '' };
        const warnings: string[] = [];
        if (!days.length) warnings.push('Choose the meeting day.');
        if (!times.length) warnings.push('Choose the start and end times; the printed time was unclear.');
        if (incompleteRanges) warnings.push('Part of a time range was unreadable. Confirm each day and time manually.');
        if (times.length === 1 && days.length > 1) warnings.push('One time range was read for several days. Check that it applies to each day.');
        if (ambiguousPairing) warnings.push('Confirm the day/time pairing manually.');
        if (!room) warnings.push('No location was read. Add it if known.');
        drafts.push({ id: `p${page}-r${i}-m${k}`, input, selected: false, warnings,
          evidence: cleaned(`Days: ${rawDay || 'unreadable'} · Time: ${rawTime || 'unreadable'} · Location: ${room || 'unreadable'}`) });
        if (drafts.length > 60) throw Error('More than 60 meetings were found. Select a smaller document.');
      }
    }
  }
  return drafts;
}
export function draftErrors(input: CorDraftInput) { return validateClassInput(input as ClassInput); }
export function validDraft(input: CorDraftInput): input is ClassInput { return Object.keys(draftErrors(input)).length === 0; }
export function readabilityLabel(input: CorDraftInput) {
  const day = !weekdays.some(d => d.value === input.dayOfWeek);
  const start = timeMinutes(input.startTime), end = timeMinutes(input.endTime);
  const time = start === null || end === null || end <= start;
  return day && time ? 'Unreadable: day and time.' : day ? 'Unreadable: day.' : time ? 'Unreadable: time.' : null;
}

export function parseCorDocument(result: { words: OcrWord[]; pdfWords?: OcrWord[] }) {
  const direct = parseCor(result.pdfWords ?? []), scanned = parseCor(result.words);
  const pagesWithDirectTable = new Set(direct.map(d => d.id.split('-')[0]).filter(page =>
    direct.filter(d => d.id.split('-')[0] === page).every(d => !!d.input.courseName.trim())));
  // Choose a whole structured page, never mix fields across PDF/OCR rows.
  const drafts = [...direct.filter(d => pagesWithDirectTable.has(d.id.split('-')[0])), ...scanned.filter(d => !pagesWithDirectTable.has(d.id.split('-')[0]))];
  if (drafts.length > 60) throw Error('More than 60 meetings were found. Select a smaller document.');
  drafts.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  return { drafts, directPdf: pagesWithDirectTable.size > 0 };
}
