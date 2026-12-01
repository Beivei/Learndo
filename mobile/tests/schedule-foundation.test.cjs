const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./helpers/load-typescript.cjs');
const { timetableBlocks, initialTimetableOffset } = load(path.resolve(__dirname, '../src/features/schedule/foundation.ts'));
const m = (id, startTime, endTime) => ({ id, startTime, endTime, courseCode: 'SAME', courseName: 'Synthetic', professorName: null, dayOfWeek: 1, room: null, source: 'manual', createdAt: '2026-01-01T00:00:00Z' });
test('empty timetable starts at 7:30 without inventing meetings', () => { assert.deepEqual(timetableBlocks([]), []); assert.equal(initialTimetableOffset([]), 450); });
test('midnight and one-minute meetings preserve exact position and duration', () => { const [a,b] = timetableBlocks([m('2','23:58','23:59'),m('1','00:00','00:01')]); assert.equal(a.start,0);assert.equal(a.duration,1);assert.equal(b.start,1438);assert.equal(b.duration,1);assert.equal(initialTimetableOffset([a.meeting]),0); });
test('adjacent meetings never share an overlap cluster', () => { for (const b of timetableBlocks([m('a','08:00','09:00'),m('b','09:00','10:00')])) { assert.equal(b.overlap,false);assert.equal(b.lanes,1); } });
test('nested intervals and chain overlaps retain every identity in safe lanes', () => {
 const input=[m('a','08:00','12:00'),m('b','08:30','09:00'),m('c','08:45','10:00'),m('d','10:00','11:00')], copy=JSON.stringify(input), blocks=timetableBlocks(input);
 assert.equal(JSON.stringify(input),copy);assert.equal(blocks.length,4);assert.ok(blocks.every(b=>b.lanes===3 && b.overlap));
 for (const a of blocks) for (const b of blocks) if(a!==b && a.lane===b.lane) assert.ok(a.start+a.duration<=b.start || b.start+b.duration<=a.start);
});
test('independent clusters do not narrow non-colliding meetings', () => { const b=timetableBlocks([m('a','08:00','10:00'),m('b','09:00','11:00'),m('c','12:00','13:00')]);assert.deepEqual(b.map(x=>x.lanes),[2,2,1]); });
test('matching codes and section IDs never collapse records or establish subject identity', () => { const b=timetableBlocks([m('7','08:00','09:00'),{...m('section:7','08:00','09:00'),source:'section',sectionId:3}]);assert.equal(b.length,2);assert.deepEqual(new Set(b.map(x=>x.meeting.id)),new Set(['7','section:7'])); });
test('stable ordering does not depend on incoming workspace object order', () => { const a=m('b','08:00','09:00'),b=m('a','08:00','09:00');assert.deepEqual(timetableBlocks([a,b]),timetableBlocks([b,a])); });
test('first scroll shows thirty minutes before earliest meeting', () => assert.equal(initialTimetableOffset([m('a','21:30','22:00'),m('b','08:15','09:00')]),465));

const model = load(path.resolve(__dirname, '../src/features/schedule/foundation.ts'));

const { React, native, createRenderer, renderToStaticMarkup } = require('./helpers/render-ui.cjs');
const root = path.resolve(__dirname, '../src');
const { palettes } = load(path.join(root,'theme/palettes.ts'));
for (const code of Object.keys(palettes)) test('actual Schedule controls render full accessible meeting and weekdays in '+code, () => {
 const r=createRenderer({files:{[path.join(root,'theme/presentation.tsx')]:{useAppTheme:()=>palettes[code]},[path.join(root,'features/student-profile/motion.tsx')]:{useAccessibleMotion:()=>({reduced:true,active:true})}},modules:{'react-native':native,'react-native-safe-area-context':{SafeAreaView:native.View}}});
 const ui=r.loadComponent(path.join(root,'features/schedule/foundation-ui.tsx'));
 const meeting={...m('1','08:00','09:00'),courseName:'A long subject title',room:'Lab 4'};
 const html=renderToStaticMarkup(React.createElement(React.Fragment,null,React.createElement(ui.WeekdaySelector,{day:1,onChange(){}}),React.createElement(ui.ScheduleList,{meetings:[meeting],onOpen(){}}),React.createElement(ui.ScheduleTimetable,{meetings:[meeting],onOpen(){},onOffset(){}})));
 for (const word of ['Monday','Saturday','A long subject title','Lab 4','8:00 AM','9:00 AM']) assert.ok(html.includes(word),word);
});
test('scroll dataset fingerprint survives reordered refresh and changes with edited fields',()=>{
 const a=m('a','08:00','09:00'),b=m('b','10:00','11:00');
 assert.equal(model.scheduleFingerprint([a,b]),model.scheduleFingerprint([b,a]));
 assert.notEqual(model.scheduleFingerprint([a]),model.scheduleFingerprint([{...a,room:'Changed'}]));
});
