const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {fixture,task,meeting,now,resource}=require('./helpers/dashboard-visual-fixture.cjs');
const {React,flattenStyle,createRenderer}=require('./helpers/render-ui.cjs'),{load}=require('./helpers/load-typescript.cjs');
const root=path.resolve(__dirname,'../src'),model=load(path.join(root,'features/student-tasks/home-model.ts')),shared=load(path.join(root,'features/tasks/model.ts'));
const style=(f,id)=>flattenStyle(f.nodes.get(id).style);
test('Dashboard alone omits default suffix, with deadline, urgency, ordering and source flag unchanged',()=>{
 const t=Object.freeze(task(1));assert.ok(shared.dueLabel(t,now).endsWith(' (Default)'));
 assert.equal(model.homeDeadlineLabel(t,now),shared.dueLabel({...t,dueTimeIsDefault:false},now));assert.equal(t.dueTimeIsDefault,true);
 const f=fixture({tasks:[t,task(2,{priority:'high'})]});const html=f.html();assert.ok(!html.includes('(Default)'));
 assert.ok(f.nodes.get('home-task-2').accessibilityLabel.startsWith('High priority.'));assert.ok(f.nodes.get('home-task-1').accessibilityLabel.includes('November 17, 2026'));assert.ok(html.includes('Due today'));
});
for(const count of [0,1,3,5])test('schedule preserves '+count+' meetings, right times, connected rail and natural final row',()=>{
 const f=fixture({classes:Array.from({length:count},(_,i)=>meeting(i+1))});const html=f.html();
 assert.equal(f.all.filter(n=>/^home-class-\d+$/.test(n.p.testID??'')).length,Math.min(count,3));
 if(!count)assert.ok(html.includes('No classes today'));else{
  const last=Math.min(count,3);assert.equal(style(f,'home-class-'+last).minHeight,48);assert.equal(style(f,'home-class-text-'+last).paddingBottom,0);
  assert.ok(!f.nodes.has('home-class-line-'+last));
  for(let i=1;i<=last;i++){
   assert.equal(style(f,'home-class-start-'+i).textAlign,'right');assert.equal(style(f,'home-class-end-'+i).textAlign,'right');
   assert.equal(style(f,'home-class-start-'+i).fontSize,15);assert.equal(style(f,'home-class-end-'+i).fontSize,13);
   assert.equal(style(f,'home-class-dot-'+i).marginTop,5);assert.equal(f.nodes.has('home-class-line-'+i),i<last);
  }
 }
 assert.equal(f.nodes.has('home-more-classes'),count>3);assert.ok(html.includes('Tuesday, November 17, 2026'));
 if(count>3){f.nodes.get('home-more-classes').onPress();f.html();assert.ok(f.nodes.has('home-class-5'));assert.equal(style(f,'home-class-5').minHeight,48);assert.ok(f.nodes.has('home-class-line-3'));f.nodes.get('home-more-classes').onPress();f.html();assert.ok(!f.nodes.has('home-class-5'));}
});
test('schedule has no hidden expansion spacer for three or fewer meetings',()=>{
 const f=fixture({classes:[meeting(1)]});f.html();const schedule=f.nodes.get('home-schedule');
 assert.equal(React.Children.toArray(schedule.children).length,2);assert.equal(style(f,'home-shortcuts').marginTop,24);
 assert.equal(style(f,'home-all-schedule').marginTop,-6);assert.equal(style(f,'home-schedule-heading').alignItems,'flex-start');assert.equal(style(f,'home-schedule-heading').marginBottom,16);
});
test('shortcut real navigation, expired notice and reconnect controls remain callable',()=>{
 const calls=[];const f=fixture({onGroups:()=>calls.push('groups'),onFocus:route=>calls.push(route),focusState:{data:{session:{status:'paused'},expiredNotices:[{id:'expired'}]},error:'Offline',refresh:()=>calls.push('refresh'),change:()=>{calls.push('dismiss');return Promise.resolve();}}});
 const html=f.html();f.nodes.get('home-groups-shortcut').onPress();f.nodes.get('home-focus-shortcut').onPress();
 assert.deepEqual(calls,['groups','/student-focus']);assert.equal(f.nodes.get('home-focus-shortcut').accessibilityLabel,'Resume your Focus session. Open Focus Timer');
 f.all.find(n=>n.p.accessibilityLabel==='Reconnect Focus').p.onPress();f.all.find(n=>n.p.accessibilityLabel==='Dismiss Focus notice').p.onPress();assert.deepEqual(calls,['groups','/student-focus','refresh','dismiss']);
});
const {contrastRatio}=load(path.join(root,'theme/palettes.ts'));
const themes=['theme_classic_blue','theme_lavender_dreams','theme_mint_breeze','theme_cosmic_galaxy'];
for(const theme of themes)for(const fontScale of [1,1.3,1.6,2])for(const width of [320,390])test('theme/scalable-style fixture '+theme+' '+fontScale+'x '+width+'px',()=>{
 const long='A long subject and display name with accessible wrapping '.repeat(3),f=fixture({theme,fontScale,width,name:long,classes:[meeting(1,{courseName:long,room:long}),meeting(2)],tasks:[task(1,{title:long})]});const html=f.html();
 assert.ok(html.includes(long));assert.equal(style(f,'home-class-times-1').width,78*fontScale);
 assert.equal(style(f,'home-class-text-2').paddingBottom,0);assert.equal(style(f,'home-class-text-1').minWidth,0);
 for(const id of ['home-groups-shortcut','home-focus-shortcut']){
  assert.equal(f.nodes.get(id).accessibilityRole,'button');assert.equal(style(f,id).minHeight,60);assert.equal(style(f,id).borderColor,f.colors.border);assert.equal(style(f,id).backgroundColor,f.colors.surface);
  assert.equal(style(f,id+'-icon-box').backgroundColor,f.colors.subtle);assert.equal(style(f,id+'-icon').tintColor,f.colors.action);assert.ok(contrastRatio(f.colors.action,f.colors.subtle)>=3);assert.ok(contrastRatio(f.colors.text,f.colors.surface)>=4.5);assert.equal(style(f,id+'-icon-box').borderRadius,10);
 }
 for(const n of f.all.filter(n=>n.kind==='Text')){
  const s=flattenStyle(n.p.style);assert.notEqual(n.p.allowFontScaling,false);
  if(!n.p.maxFontSizeMultiplier){assert.notEqual(s.height,0);assert.equal(n.p.numberOfLines,undefined);}
 }
 const labels=f.all.filter(n=>n.kind==='Text'&&['Focus Timer','My Groups'].includes(n.p.children));
 assert.equal(labels.length,2);for(const n of labels){assert.equal(flattenStyle(n.p.style).color,f.colors.text);assert.equal(flattenStyle(n.p.style).fontSize,16);assert.equal(flattenStyle(n.p.style).minWidth,0);}
 assert.ok(f.nodes.has('home-progress-ring'));assert.equal(f.nodes.get('home-progress-ring').accessibilityValue.now,0);
});
test('progress annotation and legend follow V9 lighter hierarchy while smooth geometry is retained',()=>{
 const f=fixture();f.html();const texts=f.all.filter(n=>n.kind==='Text'),find=s=>texts.find(n=>n.p.children===s);
 assert.equal(flattenStyle(find('done').p.style).fontSize,12);assert.equal(flattenStyle(find('done').p.style).fontWeight,'400');
 assert.equal(flattenStyle(find('Your tasks').p.style).fontWeight,'500');
 const legends=texts.filter(n=>Array.isArray(n.p.children)&&n.p.children.some(c=>['Completed','Pending'].includes(c)));assert.equal(legends.length,2);
 for(const n of legends)assert.equal(flattenStyle(n.p.style).fontWeight,'400');
 assert.ok(f.nodes.has('ring-arc-0')||f.all.some(n=>n.p.testID?.startsWith('ring-arc')));
});
test('Username feedback preserves existing FullName Unicode/length policy and API serialization',()=>{
 const {fullNameError}=load(path.join(root,'features/auth/validation.ts'));
 assert.equal(fullNameError(' '),'Enter your username (up to 150 characters).');assert.equal(fullNameError('😀'.repeat(150)),null);assert.ok(fullNameError('😀'.repeat(151)));
 const api=fs.readFileSync(path.join(root,'features/auth/api.ts'),'utf8');assert.ok(api.includes("request('register', { fullName, email, password })"));
 assert.ok(!fs.readFileSync(path.join(root,'features/auth/registration-ui.tsx'),'utf8').includes('Enter your full name'));
});

