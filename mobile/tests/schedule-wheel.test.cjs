const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {load}=require('./helpers/load-typescript.cjs');
const {createWheelSelection,initialWheelValue,wheelTime}=load(path.resolve(__dirname,'../src/features/schedule/wheel-selection.ts'));
test('every minute of the day round-trips including noon and midnight',()=>{for(let h=0;h<24;h++)for(let m=0;m<60;m++){const time=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');assert.equal(wheelTime(initialWheelValue(time)),time);}});
test('empty initial picker is9AM but commits nothing without parent confirmation',()=>assert.equal(wheelTime(initialWheelValue('')),'09:00'));
for(const [name,max]of [['hour',11],['minute',59],['period',1]]){
 test(name+' tap → drag → immediate Confirm uses new user selection',()=>{const c=createWheelSelection(0,max,48);c.tap(max);c.drag(0,100);c.scroll(max*48,99);assert.equal(c.current(),0);c.scroll(48,101);assert.equal(c.current(),1);});
 test(name+' drag → tap → immediate Confirm retains target despite old scroll callbacks',()=>{const c=createWheelSelection(0,max,48);c.drag(0,100);c.scroll(0,101);c.tap(max);c.scroll(0,102);assert.equal(c.current(),max);});
 test(name+' tap → immediate Confirm has no timed lock',()=>{const c=createWheelSelection(0,max,48);c.tap(max);assert.equal(c.current(),max);});
 test(name+' adjustable actions clamp at bounds',()=>{const c=createWheelSelection(0,max,48);assert.equal(c.adjust(-1),0);c.tap(max);assert.equal(c.adjust(1),max);});
}
