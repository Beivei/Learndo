const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { React, native, createRenderer } = require('./helpers/render-ui.cjs');
const root = path.resolve(__dirname, '../src');

function fixture() {
  const input = { courseCode: 'SYN', courseName: 'Synthetic subject', professorName: '', room: '', dayOfWeek: 0, startTime: '', endTime: '' };
  const draft = { id: 'synthetic-row', input, selected: false };
  const slots = [];
  let cursor = 0, saved;
  const hooks = { ...React, useState(value) {
    const i = cursor++;
    if (!(i in slots)) slots[i] = typeof value === 'function' ? value() : value;
    return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }];
  } };
  const stubs = names => Object.fromEntries(names.map(name => [name, Object.defineProperty(() => null, 'name', { value: name })]));
  const renderer = createRenderer({
    files: {
      [path.join(root, 'components/ui.tsx')]: { ...stubs(['Button', 'Copy', 'Field', 'Input']), useUiColors: () => ({}) },
      [path.join(root, 'features/schedule/visual-ui.tsx')]: {
        ...stubs(['ScheduleAction', 'ScheduleDaySheet', 'ScheduleFooter', 'ScheduleHeader', 'ScheduleSelectField']), scheduleVisual: {},
      },
      [path.join(root, 'features/schedule/wheel-time-picker.tsx')]: stubs(['WheelTimePicker']),
      [path.join(root, 'features/student-profile/motion.tsx')]: { useAccessibleMotion: () => ({ reduced: true }) },
    },
    modules: { react: hooks, 'react-native': native, 'react-native-safe-area-context': { SafeAreaView: native.View } },
  });
  const { DraftEditor } = renderer.loadComponent(path.join(root, 'features/student-cor/visual-ui.tsx'));
  function elements() {
    cursor = 0;
    const out = [];
    function walk(element) {
      if (!React.isValidElement(element)) return;
      out.push(element);
      React.Children.forEach(element.props.children, walk);
    }
    walk(DraftEditor({ draft, onClose() {}, onSave(value) { saved = value; } }));
    return out;
  }
  const byType = (name, label) => elements().find(e => e.type?.name === name && (label === undefined || e.props.label === label)).props;
  return {
    get saved() { return saved; },
    save: () => byType('Button', 'Save correction'),
    day(value) {
      byType('ScheduleSelectField', 'Day').onPress();
      byType('ScheduleDaySheet').onChoose(value);
    },
    time(field, value) {
      byType('ScheduleSelectField', field).onPress();
      byType('WheelTimePicker').onConfirm(value);
    },
    text(label, value) {
      elements().find(e => e.type?.name === 'Input' && e.props.accessibilityLabel === label).props.onChangeText(value);
    },
  };
}

test('COR correction still accepts day, wheel and professor edits and saves only a valid local draft', () => {
  const f = fixture();
  assert.equal(f.save().disabled, true);
  f.save().onPress();
  assert.equal(f.saved, undefined);
  f.day(3);
  f.time('Start time', '15:00');
  f.time('End time', '18:00');
  f.text('Professor (optional)', 'Synthetic professor');
  assert.equal(f.save().disabled, false);
  f.save().onPress();
  assert.equal(f.saved.dayOfWeek, 3);
  assert.equal(f.saved.startTime, '15:00');
  assert.equal(f.saved.endTime, '18:00');
  assert.equal(f.saved.professorName, 'Synthetic professor');
});

test('COR correction rejects reversed times and missing required subject text', () => {
  const f = fixture();
  f.day(2);
  f.time('Start time', '18:00');
  f.time('End time', '15:00');
  assert.equal(f.save().disabled, true);
  f.time('End time', '19:00');
  f.text('Subject name *', '');
  assert.equal(f.save().disabled, true);
  f.save().onPress();
  assert.equal(f.saved, undefined);
});
