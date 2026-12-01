const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {React,native,createRenderer,renderToStaticMarkup,flattenStyle}=require('./helpers/render-ui.cjs');
const root=path.resolve(__dirname,'..'),file=path.join(root,'src/features/auth/sign-in-view.tsx');
const colors=createRenderer().loadComponent(path.join(root,'src/theme/ui-tokens.ts')).uiColors('theme_classic_blue');
const END='Your session ended. Please sign in again.';
const noop=()=>{};
function fixture(overrides={},reactOverride) {
 const nodes=new Map();
 function host(name,tag='div') {return function Host(p){if(p.testID)nodes.set(p.testID,p);const body=typeof p.children==='function'?p.children({pressed:false}):p.children;
  return React.createElement(tag,{'data-native':name,'data-testid':p.testID,'data-style':p.style?JSON.stringify(flattenStyle(p.style)):undefined,'aria-label':p.accessibilityLabel,'aria-live':p.accessibilityLiveRegion,role:p.accessibilityRole==='alert'?'alert':undefined,disabled:tag==='button'?p.disabled:tag==='input'?!p.editable:undefined,value:tag==='input'?p.value:undefined,onChange:tag==='input'?e=>p.onChangeText?.(e.target.value):undefined,type:tag==='input'&&p.secureTextEntry?'password':undefined,placeholder:p.placeholder},p.contentContainerStyle?React.createElement('div',{'data-native':'ScrollContent','data-style':JSON.stringify(flattenStyle(p.contentContainerStyle))},body):body);
 };}
 const modules={'react-native':{...native,View:host('View'),Text:host('Text','span'),TextInput:host('TextInput','input'),Pressable:host('Pressable','button'),ScrollView:host('ScrollView','section')},'expo-status-bar':{StatusBar:()=>null},'react-native-safe-area-context':{SafeAreaView:host('SafeAreaView')},'@expo/vector-icons/Ionicons':p=>React.createElement('span',{'data-icon':p.name,'aria-hidden':true})};
 if(reactOverride)modules.react=reactOverride;
 const renderer=createRenderer({files:{[path.join(root,'src/components/ui.tsx')]:{useUiColors:()=>colors}},modules});
 const view=renderer.loadComponent(file);
 const props={email:'',password:'',errors:{email:null,password:null},busy:false,message:null,notice:null,onEmail:noop,onPassword:noop,onSubmit:noop,onForgot:noop,onCreate:noop,onDismissNotice:noop,...overrides};
 return {nodes,view,props,html:()=>renderToStaticMarkup(React.createElement(view.SignInView,props))};
}
function screenFixture({busy=false,error=null,notice=null,login=async()=>false}={}) {
 let index=0,ri=0;const slots=[],refs=[],routes=[],notices=[];
 const auth={state:{stage:'signedOut',user:null,busy,error},notice,setNotice:v=>{notices.push(v);auth.notice=v;},session:{login}};
 const hooks={...React,useState:initial=>{const i=index++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},useRef:initial=>{const i=ri++;return refs[i]??(refs[i]={current:initial});}};
 const renderer=createRenderer({files:{[path.join(root,'src/features/auth/provider.tsx')]:{useAuth:()=>auth}},modules:{react:hooks,'expo-router':{router:{push:p=>routes.push(p)}},'expo-status-bar':{StatusBar:()=>null},'react-native-safe-area-context':{SafeAreaView:native.View}}});
 const {SignInScreen}=renderer.loadComponent(path.join(root,'src/features/auth/sign-in-screen.tsx'));
 const render=()=>{index=0;ri=0;return SignInScreen().props;};
 return {render,auth,routes,notices};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('S1 empty hints, existing blue tokens, card-free layout and bottom footer',()=>{
 const f=fixture(),html=f.html();assert.equal(colors.primary,'#2142B1');
 for(const text of ['Welcome back','Sign in to your student account.','student@example.invalid','Enter your password','Create an account'])assert.ok(html.includes(text));
 assert.equal(f.nodes.get('signin-email').value,'');assert.equal(f.nodes.get('signin-password').value,'');
 assert.equal(flattenStyle(f.nodes.get('signin-submit').style).backgroundColor,colors.primary);
 assert.equal(flattenStyle(f.nodes.get('signin-create').style).backgroundColor,'transparent');
 assert.equal(flattenStyle(f.nodes.get('signin-create').style).borderColor,colors.primary);
 assert.equal(flattenStyle(f.nodes.get('signin-footer-space').style).flexGrow,1);
 assert.ok(html.indexOf('signin-header')<html.indexOf('signin-form'));assert.ok(html.indexOf('signin-form')<html.indexOf('signin-create'));
});
test('S2 only the existing session-ended error is informational; clearing remains provider-owned',()=>{
 const f=fixture({message:END});f.html();assert.ok(f.nodes.has('signin-info'));assert.ok(!f.nodes.has('signin-general-error'));
 const child=f.nodes.get('signin-info').children.find(x=>x?.props?.accessibilityLiveRegion);
 assert.equal(child.props.accessibilityLiveRegion,'polite');assert.equal(child.props.accessibilityRole,undefined);
 const s=screenFixture({error:END});s.render().onEmail('new@example.invalid');assert.equal(s.auth.state.error,END);assert.deepEqual(s.notices,[]);
});
test('S3 actual focus handlers produce blue inner border, label and keyboard/autofill props',()=>{
 let focus=false,visible=false,i=0;
 const f=fixture({}, {...React,useState:initial=>{const n=i++;return[n===0?focus:visible,v=>{if(n===0)focus=typeof v==='function'?v(focus):v;else visible=typeof v==='function'?v(visible):v;}];}});
 function draw(){i=0;return renderToStaticMarkup(React.createElement(f.view.SignInField,{kind:'email',value:'student@',error:null,busy:false,onChangeText:noop}));}
 draw();f.nodes.get('signin-email').onFocus();draw();
 assert.equal(flattenStyle(f.nodes.get('signin-email-box').style).borderColor,colors.primary);assert.ok(f.nodes.has('signin-email-inner-border'));
 const input=f.nodes.get('signin-email');assert.equal(input.keyboardType,'email-address');assert.equal(input.autoCapitalize,'none');assert.equal(input.autoCorrect,false);assert.equal(input.autoComplete,'email');
 assert.equal(flattenStyle(f.nodes.get('signin-email-box').style).minHeight,56);
});
for(const [state,errors]of[['S4 invalid email',{email:'Enter a valid email address without surrounding spaces.',password:null}],['S7 empty email',{email:'Enter a valid email address without surrounding spaces.',password:null}],['S8 empty password',{email:null,password:'Enter your password.'}],['S9 both empty',{email:'Enter a valid email address without surrounding spaces.',password:'Enter your password.'}]]) {
 test(state+' renders only identifiable inline errors and associates them with inputs',()=>{
  const f=fixture({email:state.startsWith('S4')?'student@':state.startsWith('S8')?'student@example.invalid':'',errors}),html=f.html();
  for(const kind of ['email','password']){
   assert.equal(f.nodes.has('signin-'+kind+'-error'),!!errors[kind]);
   assert.equal(flattenStyle(f.nodes.get('signin-'+kind+'-box').style).borderColor,errors[kind]?colors.error:colors.outline);
   assert.equal(f.nodes.get('signin-'+kind).accessibilityHint,errors[kind]??undefined);
  }
  assert.ok(!html.includes('signin-general-error'));
 });
}
test('S5 invalid credentials stay generic with both fields neutral; other safe failures preserved',()=>{
 for(const message of ['The email or password is incorrect, or your email has not been verified.','Too many attempts. Please wait and try again.','Secure session storage is unavailable. Please retry.','Cannot reach LearnDO securely. Check Wi-Fi and that the backend is running, then try again.']){
  const f=fixture({message,email:'student@example.invalid'}),html=f.html();assert.ok(html.includes(message));assert.ok(f.nodes.has('signin-general-error'));
  for(const kind of ['email','password'])assert.equal(flattenStyle(f.nodes.get('signin-'+kind+'-box').style).borderColor,colors.outline);
 }
});
test('S6 spinner-only button keeps dimensions and all controls including eye disabled',()=>{
 const normal=fixture();normal.html();const f=fixture({busy:true}),html=f.html();
 assert.equal(f.nodes.get('signin-submit').accessibilityLabel,'Signing in');assert.equal(f.nodes.get('signin-submit').accessibilityState.busy,true);
 assert.ok(html.includes('signin-static-busy'));assert.ok(f.nodes.has('signin-busy-overlay'));
 const busyLabel=flattenStyle(f.nodes.get('signin-submit-label').style),normalLabel=flattenStyle(normal.nodes.get('signin-submit-label').style);
 assert.equal(busyLabel.opacity,0);assert.equal(f.nodes.get('signin-submit-label').importantForAccessibility,'no');
 assert.deepEqual({...busyLabel,opacity:1},normalLabel); // Same scalable text geometry, including wrapping at large fonts.
 assert.equal(flattenStyle(f.nodes.get('signin-busy-overlay').style).position,'absolute');
 assert.deepEqual(flattenStyle(f.nodes.get('signin-submit').style),flattenStyle(normal.nodes.get('signin-submit').style));
 for(const id of ['signin-submit','signin-forgot','signin-create','signin-visibility'])assert.equal(f.nodes.get(id).disabled,true);
 assert.equal(f.nodes.get('signin-email').editable,false);assert.equal(f.nodes.get('signin-password').editable,false);
});
test('password eye toggles secure entry but cannot toggle while busy',()=>{
 let focused=false,visible=false,i=0;
 const f=fixture({}, {...React,useState:()=>{const n=i++;return[n===0?focused:visible,v=>{if(n===0)focused=v;else visible=typeof v==='function'?v(visible):v;}];}});
 function draw(busy=false){i=0;renderToStaticMarkup(React.createElement(f.view.SignInField,{kind:'password',value:'synthetic test input',error:null,busy,onChangeText:noop}));}
 draw();assert.equal(f.nodes.get('signin-password').secureTextEntry,true);f.nodes.get('signin-visibility').onPress();draw();assert.equal(f.nodes.get('signin-password').secureTextEntry,false);
 assert.equal(f.nodes.get('signin-visibility').accessibilityLabel,'Hide Password');draw(true);f.nodes.get('signin-visibility').onPress();draw(true);assert.equal(f.nodes.get('signin-password').secureTextEntry,false);
});
test('actual submit collects both existing errors without calling login or clearing notices',()=>{
 let calls=0;const f=screenFixture({notice:'Email verified. Please sign in.',login:async()=>{calls++;}});f.render().onSubmit();const p=f.render();
 assert.ok(p.errors.email);assert.equal(p.errors.password,'Enter your password.');assert.equal(p.message,null);assert.equal(calls,0);assert.deepEqual(f.notices,[]);
});
test('actual submit preserves email/password bytes and clears password before dispatch',async()=>{
 let f,calls=[];f=screenFixture({login:async(email,password)=>{assert.equal(f.render().password,'');calls.push({email,password});return false;}});
 let p=f.render();p.onEmail('student@example.invalid');p.onPassword(' short ');p=f.render();p.onSubmit();await tick();
 assert.deepEqual(calls,[{email:'student@example.invalid',password:' short '}]);assert.equal(f.render().email,'student@example.invalid');assert.equal(f.render().password,'');assert.deepEqual(f.notices,[null]);
 // Sign in still permits any nonempty existing password;15–128 applies to creation/reset.
});
test('actual pending submit ignores duplicate presses; busy submit makes no request',async()=>{
 let finish,calls=0;const pending=new Promise(r=>{finish=r;});const f=screenFixture({login:async()=>{calls++;await pending;}});
 f.render().onEmail('student@example.invalid');f.render().onPassword('synthetic passphrase');const p=f.render();p.onSubmit();p.onSubmit();assert.equal(calls,1);finish();await tick();
 f.auth.state.busy=true;f.render().onSubmit();assert.equal(calls,1);
});
test('existing route destinations and notice dismissal remain unchanged',()=>{
 const f=screenFixture({notice:'Email verified. Please sign in.'});const p=f.render();p.onForgot();p.onCreate();p.onDismissNotice();
 assert.deepEqual(f.routes,['/(auth)/forgot-password','/(auth)/sign-up']);assert.deepEqual(f.notices,[null]);
});
test('new fields preserve password autofill, paste defaults and accessibility labels',()=>{
 const f=fixture();f.html();const p=f.nodes.get('signin-password');assert.equal(p.autoComplete,'current-password');assert.equal(p.contextMenuHidden,undefined);assert.equal(p.maxLength,undefined);assert.equal(p.autoCorrect,false);assert.equal(p.accessibilityLabel,'Password');
 assert.equal(flattenStyle(f.nodes.get('signin-visibility').style).minHeight,48);assert.equal(flattenStyle(f.nodes.get('signin-visibility').style).minWidth,48);
});
test('actual token contrast meets text and field-border thresholds',()=>{
 const {contrastRatio}=createRenderer().loadComponent(path.join(root,'src/theme/palettes.ts'));
 for(const [a,b,min]of[[colors.primary,colors.onPrimary,4.5],[colors.text,colors.background,4.5],[colors.muted,colors.surface,4.5],[colors.outline,colors.background,3],[colors.error,colors.urgency.red.background,4.5]])assert.ok(contrastRatio(a,b)>=min,`${a}/${b}`);
});

test('resolved Sign in errors clear individually and editing hides only stale server feedback',()=>{
 const s=screenFixture({error:'Incorrect email or password.'});s.render().onSubmit();assert.ok(s.render().errors.email);assert.ok(s.render().errors.password);
 s.render().onEmail('learner@example.invalid');assert.equal(s.render().errors.email,null);assert.ok(s.render().errors.password);
 s.render().onPassword('synthetic');assert.equal(s.render().errors.password,null);assert.equal(s.render().message,null);assert.equal(s.auth.state.error,'Incorrect email or password.');
});
test('editing preserves the provider-owned informational session-ended notice',()=>{
 const s=screenFixture({error:END});s.render().onEmail('learner@example.invalid');s.render().onPassword('synthetic');assert.equal(s.render().message,END);assert.equal(s.auth.state.error,END);assert.deepEqual(s.notices,[]);
});
