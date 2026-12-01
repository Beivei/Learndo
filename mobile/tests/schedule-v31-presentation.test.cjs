const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { React, native, createRenderer, renderToStaticMarkup } = require('./helpers/render-ui.cjs');
const { load } = require('./helpers/load-typescript.cjs');
const root = path.resolve(__dirname, '../src');
const { palettes } = load(path.join(root, 'theme/palettes.ts'));
const { uiColors } = load(path.join(root, 'theme/ui-tokens.ts'));
const noop = () => {};
const sample = {
  id: '11', courseCode: 'CS201', courseName: 'Data Structures', professorName: 'Prof. Reyes', dayOfWeek: 1,
  startTime: '08:00', endTime: '09:30', room: 'Room 204', source: 'manual', createdAt: '2026-11-21T00:00:00Z',
};
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));
function setup(theme = 'theme_classic_blue', { width = 390, fontScale = 1 } = {}) {
  return createRenderer({
    files: {
      [path.join(root, 'theme/presentation.tsx')]: { useAppTheme: () => palettes[theme] },
      [path.join(root, 'features/student-profile/motion.tsx')]: { useAccessibleMotion: () => ({ reduced: true }) },
    },
    modules: {
      'react-native-safe-area-context': { SafeAreaView: native.View },
      'react-native': { ...native, useWindowDimensions: () => ({ width, fontScale, height: 640, scale: 2 }),
        Text: ({ numberOfLines, ...props }) => React.createElement('span', { 'data-lines': numberOfLines }, React.createElement(native.Text, props)) },
    },
  });
}

test('Class Details uses a full screen with the back and management actions and one primary edit', () => {
  const { ScheduleDetails } = setup().loadComponent(path.join(root, 'features/schedule/foundation-ui.tsx'));
  const html = render(ScheduleDetails, {
    meeting: sample, others: [{ ...sample, id: '12', dayOfWeek: 3, room: null }],
    onClose: noop, onOpen: noop, onEdit: noop, onManage: noop,
  });
  for (const text of ['Class details', 'aria-label="Back"', 'aria-label="More actions"', 'Professor', 'Prof. Reyes',
    '8:00 AM to 9:30 AM', 'Room 204', 'Other weekly meetings', 'Wednesday', 'No location', 'aria-label="Edit class"']) {
    assert.ok(html.includes(text), text);
  }
  assert.doesNotMatch(html, /aria-label="Close"|aria-label="Manage class"/);
  const group = render(ScheduleDetails, {
    meeting: { ...sample, source: 'section' }, others: [], onClose: noop, onOpen: noop, onEdit: noop, onManage: noop,
  });
  assert.doesNotMatch(group, /Open Class Group/);
  assert.doesNotMatch(group, /Edit class|More actions|Other weekly meetings/);
});

test('Timetable keeps both midnight labels and complete accessible text for short and overlapping entries', () => {
  const { ScheduleTimetable } = setup().loadComponent(path.join(root, 'features/schedule/foundation-ui.tsx'));
  const html = render(ScheduleTimetable, {
    meetings: [sample, { ...sample, id: '12', courseCode: 'CS202', startTime: '08:30', endTime: '09:00' }], onOpen: noop, onOffset: noop,
  });
  assert.equal((html.match(/>12 AM<\/span>/g) ?? []).length, 2);
  assert.match(html, />CS202<\/span>/);
  assert.match(html, />8:30–9:00 AM<\/span>/);
  assert.match(html, /CS202, Data Structures, Monday, 8:30 AM to 9:00 AM, Room 204, overlapping meeting/);
  assert.match(html, /width&quot;:&quot;50%/);
});

test('Long names wrap in overlap lanes while the time stays visible and the room remains accessible', () => {
  const { ScheduleTimetable } = setup().loadComponent(path.join(root, 'features/schedule/foundation-ui.tsx'));
  const long = { ...sample, courseName: 'Long synthetic subject name for a shared timetable lane' };
  const html = render(ScheduleTimetable, {
    meetings: [long, { ...sample, id: '12', startTime: '08:30', endTime: '10:00' }], onOpen: noop, onOffset: noop,
  });
  assert.match(html, /<span data-lines="2"><span[^>]*>Long synthetic subject name/);
  assert.match(html, />8:00–9:30 AM<\/span>/);
  assert.doesNotMatch(html, />8:00–9:30 AM · Room 204/);
  assert.match(html, /Room 204, overlapping meeting/);

  const wide = render(ScheduleTimetable, { meetings: [long], onOpen: noop, onOffset: noop });
  assert.match(wide, />8:00 AM–9:30 AM · Room 204<\/span>/);
});

test('Narrow overlapping cards reserve complete clock lines within fixed 24-hour geometry at 200% text', () => {
  const { ScheduleTimetable } = setup('theme_classic_blue', { width: 320, fontScale: 2 })
    .loadComponent(path.join(root, 'features/schedule/foundation-ui.tsx'));
  const long = { ...sample, startTime: '11:30', endTime: '14:15' };
  const html = render(ScheduleTimetable, {
    meetings: [long, { ...long, id: '12' }, { ...long, id: '13' }], onOpen: noop, onOffset: noop,
  });
  assert.match(html, /height&quot;:1440/);
  assert.match(html, /top&quot;:690,&quot;height&quot;:163/);
  assert.match(html, /<span data-lines="2"><span[^>]*>11:30 AM–\s+2:15 PM<\/span>/);
  assert.match(html, /overlapping meeting/);
});

test('COR review marks unreadable fields in amber and prevents incomplete selection', () => {
  const { CorDraftRow } = setup().loadComponent(path.join(root, 'features/student-cor/visual-ui.tsx'));
  const props = { blocked: false, onToggle: noop, onEdit: noop, onRemove: noop };
  const draft = { id: 'd1', selected: false, warnings: [], evidence: '', input: { ...sample, room: '', endTime: '' } };
  const html = render(CorDraftRow, { ...props, draft });
  assert.match(html, /End time missing/);
  assert.match(html, /Needs an end time before it can be selected/);
  assert.match(html, new RegExp(uiColors('theme_classic_blue').urgency.yellow.text));
  assert.match(html, /aria-label="Select [^"]+" disabled=""/);
  const complete = render(CorDraftRow, { ...props, draft: { ...draft, input: { ...draft.input, endTime: '09:30' } } });
  assert.doesNotMatch(complete, /before it can be selected|aria-label="Select [^"]+" disabled=""/);
  assert.match(complete, /No location/);
});

test('COR confirmation hides an empty duplicate group and uses singular, plural and saving labels', () => {
  const { CorConfirmRows, CorImportFooter, CorStepIndicator } = setup().loadComponent(path.join(root, 'features/student-cor/visual-ui.tsx'));
  const row = { index: 0, conflicts: [], duplicate: false };
  const details = { reviewToken: 'A'.repeat(64), newMeetings: 1, duplicates: 0, rows: [row] };
  const confirm = (value, open = false) => render(CorConfirmRows, { details: value, plan: [sample, sample], open, onToggle: noop });
  assert.doesNotMatch(confirm(details), /Duplicates to skip/);
  const mixed = { ...details, duplicates: 1, rows: [row, { ...row, index: 1, duplicate: true, duplicateReason: 'repeated_in_import' }] };
  assert.match(confirm(mixed), /1 duplicate skipped/);
  assert.doesNotMatch(confirm(mixed), /repeated in this import/);
  assert.match(confirm(mixed, true), /repeated in this import/);
  assert.match(confirm({ ...mixed, newMeetings: 0, rows: [mixed.rows[1]] }), /No new meetings/);
  const footer = (count, busy = false) => render(CorImportFooter, { count, busy, blocked: false, onImport: noop, onBack: noop, onChange: noop });
  assert.match(footer(1), /aria-label="Import 1 meeting"/);
  assert.match(footer(2), /aria-label="Import 2 meetings"/);
  assert.match(footer(1, true), /aria-label="Importing…" disabled=""/);
  assert.match(footer(0), /aria-label="Back to schedule"/);
  assert.doesNotMatch(footer(0), /Import 0/);
  for (const [stage, label] of [[1, 'Choose file'], [2, 'Review'], [3, 'Confirm']]) {
    assert.match(render(CorStepIndicator, { stage }), new RegExp('Step ' + stage + ' of 3, ' + label));
  }
});
