const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {load}=require('./helpers/load-typescript.cjs');const {React,native,createRenderer,renderToStaticMarkup}=require('./helpers/render-ui.cjs');
const root=path.resolve(__dirname,'../src'),{palettes}=load(path.join(root,'theme/palettes.ts'));
for(const theme of Object.keys(palettes))for(const scale of [1,1.3,1.6,2])for(const width of [320,390])test(`actual multi-meeting form/wheel ${theme} ${scale} ${width} host fixture`,()=>{
 let sequence=0;const renderer=createRenderer({files:{[path.join(root,'theme/presentation.tsx')]:{useAppTheme:()=>palettes[theme]},[path.join(root,'features/student-profile/motion.tsx')]:{useAccessibleMotion:()=>({reduced:true,active:true})}},modules:{'react-native':{...native,useWindowDimensions:()=>({width,height:568,fontScale:scale,scale:1}),findNodeHandle:()=>null},'react-native-safe-area-context':{SafeAreaView:native.View},'expo-modules-core':{uuid:{v4:()=>`1f131d82-0e67-4613-aacc-${String(++sequence).padStart(12,'0')}`}}}});
 const {PersonalClassForm}=renderer.loadComponent(path.join(root,'features/schedule/personal-form.tsx'));
 const {WheelTimePicker}=renderer.loadComponent(path.join(root,'features/schedule/wheel-time-picker.tsx'));
 const html=renderToStaticMarkup(React.createElement(React.Fragment,null,React.createElement(PersonalClassForm,{mode:'createSubject',day:1,busy:false,onClose(){},onSave:async()=>null}),React.createElement(WheelTimePicker,{value:'23:59',title:'End time',onCancel(){},onConfirm(){}})));
 for(const label of ['Subject information','Weekly meetings','Add another meeting','Hour','Minute','AM or PM','Confirm','Cancel','59'])assert.ok(html.includes(label),label);
 assert.equal(html.includes('900 ms'),false);
});
test('explicit COR duplicate reasons preserve legacy compatibility and reject invented reasons',()=>{
 const {parseCorReview}=load(path.join(root,'features/student-cor/contracts.ts'));
 const base={reviewToken:'A'.repeat(64),rows:[{index:0,duplicate:true,conflicts:[]}],newMeetings:0,duplicates:1};
 assert.equal(parseCorReview(base).duplicates,1);for(const reason of ['already_saved','repeated_in_import'])assert.equal(parseCorReview({...base,rows:[{...base.rows[0],duplicateReason:reason}]}).rows[0].duplicateReason,reason);
 assert.throws(()=>parseCorReview({...base,rows:[{...base.rows[0],duplicateReason:'guessed'}]}));
});
