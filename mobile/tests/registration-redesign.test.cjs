const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {React,native,createRenderer,renderToStaticMarkup,flattenStyle}=require('./helpers/render-ui.cjs');
const root=path.resolve(__dirname,'..'),authFolder=path.join(root,'src/features/auth');
const colors=createRenderer().loadComponent(path.join(root,'src/theme/ui-tokens.ts')).uiColors('theme_classic_blue');
const {AuthError}=createRenderer().loadComponent(path.join(authFolder,'contracts.ts'));
const now=Date.UTC(2026,10,17,12),password='synthetic learner passphrase',token='ld1_'+'A'.repeat(43);
const receipt={requestToken:token,generation:2,expiresInSeconds:600,message:'Eligibility-only synthetic response'};
const makeChallenge=(wait=60,life=600)=>({email:'learner@example.invalid',receipt:{...receipt},resendAt:now+wait*1000,expiresAt:now+life*1000});
const noop=()=>{},tick=()=>new Promise(resolve=>setImmediate(resolve));
function view(name,overrides={}){
 const nodes=new Map(),inputs=[];
 function host(kind,tag='div'){return function Host(p){if(p.testID)nodes.set(p.testID,p);if(kind==='TextInput')inputs.push(p);const children=typeof p.children==='function'?p.children({pressed:false}):p.children;
  return React.createElement(tag,{'data-native':kind,'data-testid':p.testID,'data-style':p.style?JSON.stringify(flattenStyle(p.style)):undefined,'aria-label':p.accessibilityLabel,'aria-live':p.accessibilityLiveRegion,role:p.accessibilityRole==='alert'?'alert':undefined,value:tag==='input'?p.value:undefined,onChange:tag==='input'?e=>p.onChangeText?.(e.target.value):undefined,disabled:tag==='button'?p.disabled:tag==='input'?!p.editable:undefined,placeholder:p.placeholder},children);
 };}
 const modules={'react-native':{...native,View:host('View'),Text:host('Text','span'),TextInput:host('TextInput','input'),Pressable:host('Pressable','button'),ScrollView:host('ScrollView','section')},'expo-status-bar':{StatusBar:()=>null},'react-native-safe-area-context':{SafeAreaView:host('SafeAreaView')},'@expo/vector-icons/Ionicons':p=>React.createElement('i',{'data-icon':p.name,'aria-hidden':true})};
 const renderer=createRenderer({files:{[path.join(root,'src/components/ui.tsx')]:{useUiColors:()=>colors}},modules});
 const isSignup=name==='SignUpView',file=isSignup?'sign-up-view.tsx':'registration-code-view.tsx';
 const props=isSignup?{name:'',email:'',password:'',errors:{name:null,email:null,password:null},message:null,uncertain:false,busy:false,onName:noop,onEmail:noop,onPassword:noop,onSubmit:noop,onBack:noop,...overrides}:
  {email:'learner@example.invalid',code:'',wait:60,expired:false,operation:null,error:null,errorAt:'code',confirmedResend:false,onCode:noop,onSubmit:noop,onResend:noop,onCancel:noop,...overrides};
 const Component=renderer.loadComponent(path.join(authFolder,file))[name];return {nodes,inputs,props,html:()=>renderToStaticMarkup(React.createElement(Component,props))};
}
function screen(kind,{current=makeChallenge(),register=async()=>receipt,verify=async()=>({id:1}),resend=async()=>({...receipt,generation:3})}={}){
 let index=0,ri=0;const state=[],refs=[],effects=[],routes=[],registrations=[],notices=[],calls=[];
 const auth={registration:current,setRegistration:v=>{registrations.push(v);auth.registration=v;},setNotice:v=>notices.push(v)};
 const hooks={...React,useState:initial=>{const i=index++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return[state[i],v=>state[i]=typeof v==='function'?v(state[i]):v];},useRef:initial=>{const i=ri++;return refs[i]??(refs[i]={current:initial});},useEffect:f=>{if(!effects.includes(f))effects.push(f);}};
 const api={register:async(...v)=>{calls.push(['register',...v]);return register(...v);},verify:async v=>{calls.push(['verify',v]);return verify(v);},resend:async(...v)=>{calls.push(['resend',...v]);return resend(...v);}};
 const renderer=createRenderer({files:{[path.join(authFolder,'provider.tsx')]:{useAuth:()=>auth,authApi:api,challenge:(email,r)=>({email,receipt:r,resendAt:Date.now()+60_000,expiresAt:Date.now()+r.expiresInSeconds*1000})},[path.join(authFolder,'contracts.ts')]:{AuthError,safeAuthMessage:e=>e instanceof AuthError?e.message:'The action could not be completed. Please try again.'}},modules:{react:hooks,'expo-router':{router:{replace:v=>routes.push(v)}},'expo-status-bar':{StatusBar:()=>null},'react-native-safe-area-context':{SafeAreaView:native.View}}});
 const Component=renderer.loadComponent(path.join(authFolder,kind==='signup'?'sign-up-screen.tsx':'registration-code-screen.tsx'))[kind==='signup'?'SignUpScreen':'RegistrationCodeScreen'];
 return {render:()=>{index=0;ri=0;return Component().props;},auth,calls,routes,registrations,notices,effects,state};
}
function fillSignup(s,pw=password){let p=s.render();p.onName(' Synthetic Learner ');p.onEmail('learner@example.invalid');p.onPassword(pw);return s.render();}

test('CA-01 card-free default uses Username, real theme and contextual password policy',()=>{
 const f=view('SignUpView'),html=f.html();for(const label of ['Create Account','Use your email to get started.','Username','Email','Password','Create account','Back to sign in'])assert.ok(html.includes(label),label);
 assert.ok(!html.includes('Full name'));assert.ok(!html.includes('15–128'));assert.ok(!html.includes('Start your journey'));assert.equal(f.inputs.length,3);assert.equal(colors.primary,'#2142B1');
 assert.equal(f.nodes.get('signup-name').autoComplete,'name');assert.equal(f.nodes.get('signup-password').autoComplete,'new-password');assert.equal(f.nodes.get('signup-name').maxLength,300);
 assert.equal(flattenStyle(f.nodes.get('signup-submit').style).backgroundColor,colors.primary);assert.equal(f.nodes.get('signup-password').contextMenuHidden,undefined);
});
test('CA-02 simultaneous field errors are local, red and accessible',()=>{
 const f=view('SignUpView',{errors:{name:'Enter your username (up to 150 characters).',email:'Enter a valid email address without surrounding spaces.',password:'Use at least 15 characters. Spaces and passphrases are welcome.'}}),html=f.html();
 for(const key of ['name','email','password']){assert.ok(f.nodes.has('signup-'+key+'-error'));assert.equal(flattenStyle(f.nodes.get('signup-'+key+'-box').style).borderColor,colors.error);assert.ok(f.nodes.get('signup-'+key).accessibilityHint);}
 assert.ok(!html.includes('signup-failure'));assert.ok(html.includes('alert-circle-outline'));
});
test('CA-03 spinner-only loading preserves scalable geometry and blocks every control',()=>{
 const ready=view('SignUpView');ready.html();const f=view('SignUpView',{busy:true}),html=f.html();
 assert.equal(f.nodes.get('signup-submit').accessibilityLabel,'Creating account');assert.equal(f.nodes.get('signup-submit').accessibilityState.busy,true);assert.ok(html.includes('signup-submit-spinner-static'));
 assert.deepEqual(flattenStyle(f.nodes.get('signup-submit').style),flattenStyle(ready.nodes.get('signup-submit').style));assert.equal(flattenStyle(f.nodes.get('signup-submit-label').style).opacity,0);
 for(const id of ['signup-submit','signup-back','signup-visibility'])assert.equal(f.nodes.get(id).disabled,true);
 for(const id of ['signup-name','signup-email','signup-password'])assert.equal(f.nodes.get(id).editable,false);
 assert.equal(flattenStyle(f.nodes.get('signup-visibility').style).width,44);
});
test('CA-04 uses supported error text; unconfirmed outcome is informational and not E3A',()=>{
 const failed=view('SignUpView',{message:'Email delivery is unavailable. Please try again shortly.'});failed.html();assert.ok(failed.nodes.has('signup-failure'));
 const unknown=view('SignUpView',{message:'Cannot reach LearnDO securely.',uncertain:true}),html=unknown.html();assert.ok(unknown.nodes.has('signup-uncertain'));assert.ok(!unknown.nodes.has('signup-failure'));
 assert.ok(html.includes('Registration was not confirmed. Do not submit repeatedly.'));assert.ok(!html.includes('Review my details'));
});
test('field focus and password visibility use actual handlers; busy eye cannot toggle',()=>{
 let index=0;const slots=[],nodes=new Map();
 const hooks={...React,useState:initial=>{const i=index++;if(!(i in slots))slots[i]=initial;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v];}};
 const renderer=createRenderer({files:{[path.join(root,'src/components/ui.tsx')]:{useUiColors:()=>colors}},modules:{react:hooks,'expo-status-bar':{StatusBar:()=>null},'react-native-safe-area-context':{SafeAreaView:native.View},'react-native':{...native,TextInput:p=>{nodes.set('input',p);return null;},Pressable:p=>{nodes.set('eye',p);return null;},View:p=>{if(p.testID)nodes.set(p.testID,p);return React.createElement('div',null,p.children);}}}});
 const {RegistrationField}=renderer.loadComponent(path.join(authFolder,'registration-ui.tsx'));
 function draw(busy=false){index=0;renderToStaticMarkup(React.createElement(RegistrationField,{kind:'password',value:password,error:null,busy,onChangeText:noop}));}
 draw();assert.equal(nodes.get('input').secureTextEntry,true);nodes.get('eye').onPress();draw();assert.equal(nodes.get('input').secureTextEntry,false);
 nodes.get('input').onFocus();draw();assert.equal(flattenStyle(nodes.get('signup-password-box').style).borderColor,colors.primary);
 draw(true);nodes.get('eye').onPress();draw(true);assert.equal(nodes.get('input').secureTextEntry,false);assert.equal(nodes.get('eye').disabled,true);
});
test('actual signup collects all existing validation results without sending',()=>{
 const s=screen('signup');s.render().onSubmit();const p=s.render();assert.ok(p.errors.name&&p.errors.email&&p.errors.password);assert.equal(s.calls.length,0);assert.equal(s.registrations.length,0);
});
test('actual signup preserves name/email/password bytes and clears password before dispatch',async t=>{
 t.mock.method(Date,'now',()=>now);let s;s=screen('signup',{register:async()=>{assert.equal(s.render().password,'');return receipt;}});
 const raw='  synthetic passphrase  ';fillSignup(s,raw).onSubmit();await tick();assert.deepEqual(s.calls,[['register',' Synthetic Learner ','learner@example.invalid',raw]]);
 assert.equal(s.render().password,'');assert.equal(s.render().name,' Synthetic Learner ');assert.equal(s.render().email,'learner@example.invalid');
 assert.equal(s.registrations[0].receipt.generation,2);assert.equal(s.registrations[0].resendAt,now+60_000);assert.deepEqual(s.routes,['/(auth)/verify-email']);assert.deepEqual(s.notices,[]);
});
test('signup retains Unicode-scalar name and existing 15–128 password validation',()=>{
 const s=screen('signup');fillSignup(s,'short').onSubmit();assert.ok(s.render().errors.password.includes('15'));
 s.render().onName('😀'.repeat(150));s.render().onPassword('p'.repeat(129));s.render().onSubmit();assert.equal(s.render().errors.name,null);assert.ok(s.render().errors.password.includes('128'));
 s.render().onName('😀'.repeat(151));s.render().onSubmit();assert.ok(s.render().errors.name);assert.equal(s.calls.length,0);
});
test('signup ignores duplicate pending submission and does not auto-resubmit after failure',async()=>{
 let reject;const pending=new Promise((_,r)=>reject=r);const s=screen('signup',{register:()=>pending});const p=fillSignup(s);p.onSubmit();p.onSubmit();assert.equal(s.calls.length,1);assert.equal(s.render().busy,true);
 reject(new AuthError('network','Cannot reach LearnDO securely.'));await tick();assert.equal(s.calls.length,1);assert.equal(s.render().password,'');assert.equal(s.render().uncertain,true);
});
for(const [code,status,uncertain]of[['password_rejected',400,false],['email_unavailable',503,false],['too_many_requests',429,false],['network',0,true],['invalid_response',0,true],['authentication_unavailable',503,true]]){
 test('actual signup classifies '+code+' without inventing account status',async()=>{
  const s=screen('signup',{register:async()=>{throw new AuthError(code,'Existing safe message',status);}});fillSignup(s).onSubmit();await tick();const p=s.render();assert.equal(p.message,'Existing safe message');assert.equal(p.uncertain,uncertain);assert.equal(p.password,'');assert.equal(s.routes.length,0);assert.equal(s.calls.length,1);
 });
}
test('signup Back clears the password and retains the existing route',()=>{
 const s=screen('signup');fillSignup(s).onBack();assert.equal(s.render().password,'');assert.deepEqual(s.routes,['/(auth)/sign-in']);
});
test('VE-01 six visual boxes share one editable logical input with paste/autofill props',()=>{
 const f=view('RegistrationCodeView'),html=f.html();assert.equal(f.inputs.length,1);assert.equal([...f.nodes.keys()].filter(k=>/^registration-code-box-\d$/.test(k)).length,6);
 const p=f.nodes.get('registration-code-input');assert.equal(p.keyboardType,'number-pad');assert.equal(p.maxLength,6);assert.equal(p.autoComplete,'one-time-code');assert.equal(p.textContentType,'oneTimeCode');assert.equal(p.contextMenuHidden,false);assert.equal(p.accessibilityValue.text,'0 of 6 digits');
 assert.equal(f.nodes.get('registration-verify-submit').disabled,true);assert.equal(f.nodes.get('registration-resend').disabled,true);assert.ok(html.includes('Resend in 60s'));assert.ok(!html.includes('five incorrect attempts'));assert.ok(!html.includes(token));
});
test('VE-02 native keyboard events hide/restore the brand; partial code never submits',()=>{
 let i=0;const slots=[],listeners={},effects=[];const hooks={...React,useState:initial=>{const n=i++;if(!(n in slots))slots[n]=initial;return[slots[n],v=>slots[n]=v];},useRef:()=>({current:null}),useEffect:f=>effects.push(f)};
 const r=createRenderer({files:{[path.join(root,'src/components/ui.tsx')]:{useUiColors:()=>colors}},modules:{react:hooks,'expo-status-bar':{StatusBar:()=>null},'react-native-safe-area-context':{SafeAreaView:native.View},'react-native':{...native,Keyboard:{addListener:(n,f)=>{listeners[n]=f;return{remove(){delete listeners[n];}};}}}}});
 const {RegistrationCodeView}=r.loadComponent(path.join(authFolder,'registration-code-view.tsx'));
 const props=view('RegistrationCodeView',{code:'4829'}).props;const draw=()=>{i=0;return RegistrationCodeView(props);};assert.equal(draw().props.hideBrand,false);
 const cleanup=effects[0]();listeners.keyboardDidShow();assert.equal(draw().props.hideBrand,true);listeners.keyboardDidHide();assert.equal(draw().props.hideBrand,false);cleanup();assert.deepEqual(listeners,{});
 const f=view('RegistrationCodeView',{code:'4829'});f.html();assert.equal(f.nodes.get('registration-verify-submit').disabled,true);assert.equal(f.nodes.get('registration-code-input').accessibilityValue.text,'4 of 6 digits');
});
test('six digits enable only explicit Verify; typing and keypad action do not submit',()=>{
 let count=0;const f=view('RegistrationCodeView',{code:'482913',onSubmit:()=>count++});f.html();assert.equal(f.nodes.get('registration-verify-submit').disabled,false);
 f.nodes.get('registration-code-input').onSubmitEditing();assert.equal(count,0);f.nodes.get('registration-verify-submit').onPress();assert.equal(count,1);
});
test('VE-03 retains generic safe invalid-code wording and no fabricated retained digits',()=>{
 const message='The code or request is invalid, expired, or already used. Try again or request a new code.';
 const f=view('RegistrationCodeView',{error:message}),html=f.html();assert.ok(html.includes(message));assert.ok(!html.includes("That code isn't right"));
 for(let i=0;i<6;i++)assert.equal(flattenStyle(f.nodes.get('registration-code-box-'+i).style).borderColor,colors.error);
 assert.equal(f.nodes.get('registration-code-input').value,'');assert.equal(f.nodes.get('registration-verify-submit').disabled,true);
});
test('VE-04 expired presentation does not skip a still-active resend cooldown',()=>{
 const f=view('RegistrationCodeView',{expired:true,wait:31}),html=f.html();assert.ok(html.includes('This code may have expired. Request a new one.'));assert.ok(html.includes('Resend in 31s'));
 assert.equal(f.nodes.get('registration-code-input').editable,false);assert.equal(f.nodes.get('registration-verify-submit').disabled,true);assert.equal(f.nodes.get('registration-resend').disabled,true);
 const available=view('RegistrationCodeView',{expired:true,wait:0});available.html();assert.equal(available.nodes.get('registration-resend').disabled,false);assert.equal(available.nodes.get('registration-verify-submit').disabled,true);
});
test('VE-05 resend action is compact, blue and at least 48 high',()=>{
 const f=view('RegistrationCodeView',{wait:0}),html=f.html();assert.ok(html.includes('refresh-outline'));assert.equal(f.nodes.get('registration-resend').disabled,false);assert.equal(flattenStyle(f.nodes.get('registration-resend').style).minHeight,48);
});
test('VE-06 confirmed resend note is informational and absent on default/error states',()=>{
 const f=view('RegistrationCodeView',{confirmedResend:true,wait:58}),html=f.html();assert.ok(html.includes('Use the latest code from your email.'));assert.ok(f.nodes.has('registration-resend-confirmed'));
 const error=view('RegistrationCodeView',{error:'Please wait before requesting another code.',errorAt:'resend'});error.html();assert.ok(!error.nodes.has('registration-resend-confirmed'));assert.ok(error.nodes.has('registration-resend-error'));
});
test('actual code editing filters pasted input and supports deletion without sending',t=>{
 t.mock.method(Date,'now',()=>now);const s=screen('verify');s.render().onCode('0a1b2 3-4/56');assert.equal(s.render().code,'012345');s.render().onCode('01234');assert.equal(s.render().code,'01234');assert.equal(s.calls.length,0);
});
test('actual verification preserves receipt/generation and clears code before dispatch',async t=>{
 t.mock.method(Date,'now',()=>now);let s;s=screen('verify',{verify:async()=>{assert.equal(s.render().code,'');throw new AuthError('invalid_code','Existing generic invalid/expired/used message',400);}});
 s.render().onCode('012345');s.render().onSubmit();await tick();assert.deepEqual(s.calls,[['verify',{email:'learner@example.invalid',requestToken:token,generation:2,code:'012345'}]]);assert.equal(s.render().code,'');assert.equal(s.render().errorAt,'code');assert.equal(s.registrations.length,0);assert.equal(s.notices.length,0);
});
test('verification success clears temporary registration and returns to Sign in without login',async t=>{
 t.mock.method(Date,'now',()=>now);const s=screen('verify');s.render().onCode('012345');s.render().onSubmit();await tick();assert.deepEqual(s.registrations,[null]);assert.deepEqual(s.notices,['Email verified. You can now sign in.']);assert.deepEqual(s.routes,['/(auth)/sign-in']);assert.equal(s.calls.length,1);assert.equal(s.calls[0][0],'verify');
});
test('resend stays blocked during cooldown even if callback is invoked directly',async t=>{
 t.mock.method(Date,'now',()=>now);const s=screen('verify');s.render().onResend();await tick();assert.equal(s.calls.length,0);assert.equal(s.render().confirmedResend,false);
});
test('resend confirmation appears only after response and is removed permanently when typing starts',async t=>{
 t.mock.method(Date,'now',()=>now);let resolve;const pending=new Promise(r=>resolve=r);const s=screen('verify',{current:makeChallenge(0),resend:()=>pending});
 s.render().onResend();assert.equal(s.render().operation,'resend');assert.equal(s.render().confirmedResend,false);resolve({...receipt,generation:3});await tick();assert.equal(s.render().confirmedResend,true);assert.equal(s.auth.registration.receipt.generation,3);assert.equal(s.render().wait,60);
 assert.equal(s.calls[0][2],false);assert.equal(s.calls[0][1].requestToken,token);s.render().onCode('1');assert.equal(s.render().confirmedResend,false);s.render().onCode('');assert.equal(s.render().confirmedResend,false);
});
test('failed resend never confirms delivery and respects returned Retry-After without changing expiry',async t=>{
 t.mock.method(Date,'now',()=>now);const s=screen('verify',{current:makeChallenge(0),resend:async()=>{throw new AuthError('resend_cooldown','Please wait before requesting another code.',429,73);}});
 s.render().onCode('123');s.render().onResend();await tick();assert.equal(s.render().confirmedResend,false);assert.equal(s.render().errorAt,'resend');assert.equal(s.render().wait,73);assert.equal(s.auth.registration.expiresAt,now+600_000);assert.equal(s.render().code,'');
});
test('shared in-flight gate prevents duplicate verify and concurrent resend/cancel actions',async t=>{
 t.mock.method(Date,'now',()=>now);let resolve;const pending=new Promise(r=>resolve=r);const s=screen('verify',{current:makeChallenge(0),verify:()=>pending});s.render().onCode('012345');const p=s.render();p.onSubmit();p.onSubmit();p.onResend();p.onCancel();assert.equal(s.calls.length,1);assert.equal(s.registrations.length,0);assert.equal(s.render().operation,'verify');resolve({id:1});await tick();
});
test('known expiry disables verification without auto-resend; clock refresh cleans up its interval',t=>{
 t.mock.method(Date,'now',()=>now);let callback,cleared=false;t.mock.method(global,'setInterval',f=>{callback=f;return 19;});t.mock.method(global,'clearInterval',id=>{assert.equal(id,19);cleared=true;});
 const s=screen('verify',{current:makeChallenge(0,1)});s.render();const cleanup=s.effects[0]();t.mock.method(Date,'now',()=>now+1000);callback();assert.equal(s.render().expired,true);s.render().onSubmit();assert.equal(s.calls.length,0);cleanup();assert.equal(cleared,true);
});
test('verification network error remains general, keeps the challenge and does not auto-retry',async t=>{
 t.mock.method(Date,'now',()=>now);const s=screen('verify',{verify:async()=>{throw new AuthError('network','Cannot reach LearnDO securely.');}});s.render().onCode('012345');s.render().onSubmit();await tick();assert.equal(s.render().errorAt,'general');assert.equal(s.render().code,'');assert.equal(s.calls.length,1);assert.equal(s.auth.registration.receipt.generation,2);assert.deepEqual(s.routes,[]);
});
test('Cancel only clears registration state and returns to the existing Sign in route',t=>{
 t.mock.method(Date,'now',()=>now);const s=screen('verify');s.render().onCode('123');s.render().onCancel();assert.deepEqual(s.registrations,[null]);assert.deepEqual(s.routes,['/(auth)/sign-in']);assert.equal(s.calls.length,0);
});
test('lost temporary registration retains the existing restart request and Sign in actions',()=>{
 const s=screen('verify',{current:null});const p=s.render();assert.equal(p.title,'Start a new request');const children=React.Children.toArray(p.children);children[0].props.onPress();children[1].props.onPress();assert.deepEqual(s.routes,['/(auth)/sign-up','/(auth)/sign-in']);assert.equal(s.calls.length,0);
});
test('verification busy state disables code/resend/cancel and preserves spinner-only geometry',()=>{
 const f=view('RegistrationCodeView',{code:'012345',operation:'verify',wait:0});f.html();assert.equal(f.nodes.get('registration-verify-submit').accessibilityLabel,'Verifying email');assert.equal(f.nodes.get('registration-code-input').editable,false);
 for(const id of ['registration-verify-submit','registration-resend','registration-cancel'])assert.equal(f.nodes.get(id).disabled,true);assert.equal(flattenStyle(f.nodes.get('registration-verify-submit-label').style).opacity,0);
});
test('actual palette contrast supports text, identified errors and disabled verification',()=>{
 const {contrastRatio}=createRenderer().loadComponent(path.join(root,'src/theme/palettes.ts'));
 for(const [a,b]of[[colors.primary,colors.onPrimary],[colors.text,colors.background],[colors.muted,colors.subtle],[colors.error,colors.urgency.red.background]])assert.ok(contrastRatio(a,b)>=4.5,`${a}/${b}`);
});

test('Create Account resolves only corrected fields with approved minimum-password copy',()=>{
 const s=screen('signup');s.render().onSubmit();assert.equal(s.render().errors.password,'Password must be at least 15 characters.');
 s.render().onName('Synthetic Student');assert.equal(s.render().errors.name,null);assert.ok(s.render().errors.email);assert.ok(s.render().errors.password);
 s.render().onEmail('learner@example.invalid');assert.equal(s.render().errors.email,null);s.render().onPassword('A safe synthetic passphrase');assert.equal(s.render().errors.password,null);assert.equal(s.calls.length,0);
});
test('editing never hides the neutral uncertain registration notice or resubmits',async()=>{
 const s=screen('signup',{register:async()=>{throw new AuthError('network','Cannot reach LearnDO securely.');}});fillSignup(s).onSubmit();await tick();s.render().onEmail('other@example.invalid');assert.equal(s.render().uncertain,true);assert.equal(s.render().message,'Cannot reach LearnDO securely.');assert.equal(s.calls.length,1);
});

test('registration alone presents server invalid_name as Username feedback',async()=>{
 const s=screen('signup',{register:async()=>{throw new AuthError('invalid_name','Enter your full name (up to 150 characters).',400);}});
 fillSignup(s).onSubmit();await tick();assert.equal(s.render().message,'Enter your username (up to 150 characters).');assert.equal(s.render().uncertain,false);assert.equal(s.calls.length,1);
});
