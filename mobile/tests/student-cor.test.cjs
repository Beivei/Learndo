const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const parser = load(path.resolve(__dirname, '../src/features/student-cor/parser.ts'));
const { parseCorReview, CorReviewChangedError } = load(path.resolve(__dirname, '../src/features/student-cor/contracts.ts'));
const { createStudentFeaturesApi } = load(path.resolve(__dirname, '../src/features/student-features/api.ts'));
const word = (text, x, y, page = 0) => ({ text, x, y, page, width: Math.max(8, text.length * 7), height: 16 });
// Entirely synthetic course text; no student image or academic information is retained.
function table(body, page = 0) {
  return [word('CFN', 0, 0, page), word('Course', 100, 0, page), word('Code', 155, 0, page), word('Descriptive', 260, 0, page), word('Title', 345, 0, page),
    word('Section', 600, 0, page), word('Units', 730, 0, page), word('Time', 800, 0, page), word('Days', 1030, 0, page), word('Room', 1100, 0, page),
    ...body.flatMap((r, i) => [word(r.code, 100, 40 + i * 60, page), word(r.name ?? 'Synthetic course', 260, 40 + i * 60, page),
      word(r.time, 800, 40 + i * 60, page), word(r.days, 1030, 40 + i * 60, page), ...(r.room ? [word(r.room, 1100, 40 + i * 60, page)] : [])])];
}
test('confirmed TH notation stays Thursday, THS Thursday/Saturday; common day forms work', () => {
  for (const [raw, days] of [['TH', [4]], ['THS', [4, 6]], ['TF', [2, 5]], ['WS', [3, 6]], ['MWF', [1, 3, 5]], ['Tue / Thu', [2, 4]], ['Monday, Saturday', [1, 6]]]) assert.deepEqual(parser.parseCorDays(raw), days);
  for (const raw of ['SUN', 'Sunday', '?', 'TBA', 'THX']) assert.deepEqual(parser.parseCorDays(raw), []);
});
test('12-hour ranges require both AM/PM; ambiguous missing values are never guessed', () => {
  assert.deepEqual(parser.parseCorTimes('12:00 PM–01:30 PM'), [{ startTime: '12:00', endTime: '13:30' }]);
  assert.deepEqual(parser.parseCorTimes('07:30 PM-09:00 PM'), [{ startTime: '19:30', endTime: '21:00' }]);
  assert.deepEqual(parser.parseCorTimes('14:00-16:00'), [{ startTime: '14:00', endTime: '16:00' }]);
  for (const raw of ['08:00-09:00', '07:00-09:00 PM', '14:00 PM-16:00 PM', 'TBA', '09:00 PM-08:00 PM']) assert.deepEqual(parser.parseCorTimes(raw), []);
});
test('one shared time expands separately; two ranges pair with two days in printed order', () => {
  const result = parser.parseCor(table([{ code: 'DEMO1', days: 'WS', time: '07:30 PM-09:00 PM', room: 'Example online' },
    { code: 'DEMO2', days: 'THS', time: '06:00 PM-08:00 PM, 03:00 PM-06:00 PM', room: 'Example lab / Online' }]));
  assert.equal(result.length, 4);
  assert.deepEqual(result.map(d => [d.input.dayOfWeek, d.input.startTime]), [[3, '19:30'], [6, '19:30'], [4, '18:00'], [6, '15:00']]);
  assert.ok(result.every(d => !d.selected && parser.validDraft(d.input)));
  assert.ok(result.every(d => d.input.professorName === ''));
});
test('missing fields remain visible but invalid and unselected; no automatic enrollment or defaults', () => {
  const [draft] = parser.parseCor(table([{ code: 'DEMO', days: '?', time: 'TBA' }]));
  assert.equal(draft.input.dayOfWeek, 0); assert.equal(draft.input.startTime, ''); assert.equal(draft.input.room, '');
  assert.equal(parser.validDraft(draft.input), false); assert.equal(draft.selected, false); assert.ok(draft.warnings.length >= 3);
});
test('mismatched day/time counts never silently pair or discard a time range', () => {
  const result = parser.parseCor(table([{ code: 'DEMO', days: 'MWF', time: '01:00 PM-02:00 PM, 03:00 PM-04:00 PM' }]));
  assert.equal(result.length, 3); assert.deepEqual(result.map(d => d.input.dayOfWeek), [1, 3, 5]);
  assert.ok(result.every(d => d.input.startTime === '' && d.input.endTime === '' && d.warnings.some(w => w.includes('pairing'))));
  assert.ok(result.every(d => d.evidence.includes('01:00 PM-02:00 PM, 03:00 PM-04:00 PM')));
});
test('multiline subject names stay together, repeated table headers on different pages are independent', () => {
  const result = parser.parseCor([...table([{ code: 'DEMO', days: 'M', time: '01:00 PM-02:00 PM' }]), word('continued title', 260, 60),
    ...table([{ code: 'OTHER', days: 'S', time: '02:00 PM-03:00 PM' }], 1)]);
  assert.equal(result.length, 2); assert.equal(result[0].input.courseName, 'Synthetic course continued title'); assert.equal(result[1].input.dayOfWeek, 6);
});
test('unsupported or empty documents return no invented classes; invalid and huge OCR payloads are rejected', () => {
  assert.deepEqual(parser.parseCor([]), []); assert.deepEqual(parser.parseCor([word('Unrelated receipt', 0, 0)]), []);
  assert.throws(() => parser.parseCor([word('x', NaN, 0)])); assert.throws(() => parser.parseCor(Array(8001).fill(word('x', 0, 0))));
});
test('full-page COR footer and fee text cannot become schedule drafts after Total Units', () => {
  const words = table([{ code: 'SYN101', name: 'Synthetic course', days: 'M', time: '01:00 PM-02:00 PM', room: 'Demo' }]);
  words.push(word('Total', 0, 90), word('Units:', 55, 90), word('3.0', 730, 90),
    word('TUITION', 100, 125), word('Assessment', 260, 125), word('Fees', 100, 160), word('Cashier', 260, 160));
  const result = parser.parseCor(words);
  assert.equal(result.length, 1); assert.equal(result[0].input.courseCode, 'SYN101'); assert.equal(result[0].input.room, 'Demo');
});
test('different glyph tops do not steal a following row’s day or location', () => {
  const data = table([{ code: 'SYN101', days: 'M', time: '01:00 PM-02:00 PM', room: 'First room' },
    { code: 'SYN202', days: 'TF', time: '03:00 PM-06:00 PM', room: 'Second room' }]);
  for (const w of data.filter(w => w.y === 100 && (w.x === 1030 || w.x === 1100))) { w.y -= 6; w.height += 12; }
  const result = parser.parseCor(data);
  assert.equal(result.length, 3); assert.equal(result[0].input.room, 'First room');
  assert.deepEqual(result.slice(1).map(d => d.input.dayOfWeek), [2, 5]);
  assert.ok(result.slice(1).every(d => d.input.room === 'Second room'));
});
function pdfCells() {
  const data = table([{ code: 'SYN101', days: 'TW', time: '01:30 PM-03:30 PM,\n03:00 PM-06:00 PM', room: 'Right room' }]);
  const course = data.find(w => w.text === 'Course'); course.text = 'Course Code';
  const title = data.find(w => w.text === 'Descriptive'); title.text = 'Descriptive Title';
  return data.filter(w => w.text !== 'Code' && w.text !== 'Title');
}
test('positioned PDF cells preserve both distinct times and override OCR errors as one whole page', () => {
  const { drafts, directPdf } = parser.parseCorDocument({ pdfWords: pdfCells(), words: table([{ code: 'OCRWRONG', days: 'M', time: '01:00 PM-02:00 PM' }]) });
  assert.equal(directPdf, true); assert.equal(drafts.length, 2);
  assert.deepEqual(drafts.map(d => [d.input.courseCode, d.input.dayOfWeek, d.input.startTime, d.input.endTime, d.input.room]),
    [['SYN101', 2, '13:30', '15:30', 'Right room'], ['SYN101', 3, '15:00', '18:00', 'Right room']]);
});
test('image-only or unstructured PDF text falls back to OCR without mixing columns', () => {
  const image = table([{ code: 'SYN101', days: 'W', time: '01:00 PM-02:00 PM' }]);
  const result = parser.parseCorDocument({ words: image, pdfWords: [word('Unpositioned whole-page paragraph', 0, 0)] });
  assert.equal(result.directPdf, false); assert.equal(result.drafts[0].input.dayOfWeek, 3);
});
test('a partially unreadable second time is never silently replaced with the first time', () => {
  const result = parser.parseCor(table([{ code: 'SYN101', days: 'TW', time: '01:30 PM-03:30 PM, 03:00-06:00 PM' }]));
  assert.deepEqual(result.map(d => d.input.dayOfWeek), [2, 3]); assert.ok(result.every(d => d.input.startTime === '' && d.input.endTime === ''));
  assert.ok(result.every(d => d.warnings.some(w => w.includes('unreadable'))));
});
test('a readable day survives missing time, and a readable time survives missing day', () => {
  const timeUnknown = parser.parseCor(table([{ code: 'SYN101', days: 'W', time: 'TBA' }]));
  assert.equal(timeUnknown[0].input.dayOfWeek, 3); assert.equal(timeUnknown[0].input.startTime, '');
  assert.equal(parser.readabilityLabel(timeUnknown[0].input), 'Unreadable: time.');
  const dayUnknown = parser.parseCor(table([{ code: 'SYN202', days: '?', time: '03:00 PM-06:00 PM' }]));
  assert.equal(dayUnknown[0].input.startTime, '15:00'); assert.equal(dayUnknown[0].input.endTime, '18:00');
  assert.equal(parser.readabilityLabel(dayUnknown[0].input), 'Unreadable: day.');
});
test('both unreadable fields are named briefly and the label clears after the user corrects them', () => {
  const [draft] = parser.parseCor(table([{ code: 'SYN101', days: '?', time: 'TBA' }]));
  assert.equal(parser.readabilityLabel(draft.input), 'Unreadable: day and time.');
  assert.equal(parser.validDraft(draft.input), false);
  const corrected = { ...draft.input, dayOfWeek: 2, startTime: '15:00', endTime: '18:00' };
  assert.equal(parser.readabilityLabel(corrected), null); assert.equal(parser.validDraft(corrected), true);
});
const validReview = () => ({ reviewToken: 'A'.repeat(64), rows: [{ index: 0, duplicate: false, conflicts: [] }], newMeetings: 1, duplicates: 0 });
test('server review payload validates counts, indices and token before allowing confirmation', () => {
  assert.deepEqual(parseCorReview(validReview()), validReview());
  for (const change of [{ reviewToken: 'bad' }, { newMeetings: 2 }, { rows: [{ index: 7, duplicate: false, conflicts: [] }] }, { duplicates: -1 }]) assert.throws(() => parseCorReview({ ...validReview(), ...change }));
});
test('authenticated transport sends only reviewed meeting fields, never image/URI/OCR content, and surfaces stale review distinctly', async () => {
  let call;
  const api = createStudentFeaturesApi('https://192.0.2.1:7443', action => action('test-session'), async (url, options) => {
    call = { url, options }; return new Response(JSON.stringify(validReview()), { status: 200 });
  });
  const meetings = [{ courseCode: 'SYN', courseName: 'Synthetic', dayOfWeek: 1, startTime: '08:00', endTime: '09:00', professorName: '', room: '' }];
  await api.schedule.reviewCor(meetings);
  assert.match(call.url, /\/api\/schedule\/cor\/review$/); assert.equal(call.options.headers.Authorization, 'Bearer test-session');
  assert.deepEqual(JSON.parse(call.options.body), { meetings }); assert.equal(call.options.redirect, 'error');
  const stale = createStudentFeaturesApi('https://192.0.2.1:7443', action => action('test-session'), async () => new Response(JSON.stringify({ code: 'cor_review_changed', review: validReview() }), { status: 409 }));
  await assert.rejects(stale.schedule.reviewCor(meetings), e => e instanceof CorReviewChangedError && e.review.newMeetings === 1);
});
