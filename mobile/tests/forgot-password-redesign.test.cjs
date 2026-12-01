const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {React,native,createRenderer,renderToStaticMarkup,flattenStyle}=require('./helpers/render-ui.cjs');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'src/features/auth');
const contracts=createRenderer().loadComponent(path.join(folder,'contracts.ts'));
const {AuthError}=contracts;
const {uiColors}=createRenderer().loadComponent(path.join(root,'src/theme/ui-tokens.ts'));
const receipt={requestToken:'ld1_'+'R'.repeat(43),generation:3,expiresInSeconds:600,message:'Eligibility-neutral synthetic response'};
const noop=()=>{},tick=()=>new Promise(resolve=>setImmediate(resolve));
// Actual existing helper; replace only inactive session/configuration dependencies.
const realChallenge=createRenderer({files:{[path.join(folder,'config.ts')]:{authBaseUrl:'https://example.invalid'},[path.join(folder,'secure-session.ts')]:{secureSession:{}},[path.join(folder,'session.ts')]:{createSession:()=>({})}}}).loadComponent(path.join(folder,'provider.tsx')).challenge;
const createApi=createRenderer({files:{[path.join(folder,'contracts.ts')]:contracts}}).loadComponent(path.join(folder,'api.ts')).createAuthApi;
function fixture(overrides={},theme='theme_classic_blue',reactOverride){
 const nodes=new Map(),inputs=[],colors=uiColors(theme);let status;
 function host(kind,tag='div'){return function Host(p){if(p.testID)nodes.set(p.testID,p);if(kind==='TextInput')inputs.push(p);const body=typeof p.children==='function'?p.children({pressed:false}):p.children;
  return React.createElement(tag,{'data-native':kind,'data-testid':p.testID,'data-style':p.style?JSON.stringify(flattenStyle(p.style)):undefined,'aria-label':p.accessibilityLabel,'aria-live':p.accessibilityLiveRegion,role:p.accessibilityRole==='alert'?'alert':undefined,disabled:tag==='button'?p.disabled:tag==='input'?!p.editable:undefined,value:tag==='input'?p.value:undefined,onChange:tag==='input'?e=>p.onChangeText?.(e.target.value):undefined,placeholder:p.placeholder},body);
 };}
 const modules={'react-native':{...native,View:host('View'),Text:host('Text','span'),TextInput:host('TextInput','input'),Pressable:host('Pressable','button'),ScrollView:host('ScrollView','section')},'expo-status-bar':{StatusBar:p=>{status=p.style;return null;}},'react-native-safe-area-context':{SafeAreaView:host('SafeAreaView')},'@expo/vector-icons/Ionicons':p=>React.createElement('i',{'data-icon':p.name,'aria-hidden':true})};
 if(reactOverride)modules.react=reactOverride;
 const renderer=createRenderer({files:{[path.join(root,'src/components/ui.tsx')]:{useUiColors:()=>colors}},modules});
 const {ForgotPasswordView}=renderer.loadComponent(path.join(folder,'forgot-password-view.tsx'));
 const props={email:'',fieldError:null,error:null,busy:false,onEmail:noop,onSubmit:noop,onBack:noop,...overrides};
 return {nodes,inputs,colors,props,html:()=>renderToStaticMarkup(React.createElement(ForgotPasswordView,props)),status:()=>status};
}
function screen(send=async()=>receipt,provided){
 let i=0,ri=0;const slots=[],refs=[],calls=[],events=[],routes=[],challenges=[];
 const hooks={...React,useCallback:f=>f,useState:initial=>{const n=i++;if(!(n in slots))slots[n]=typeof initial==='function'?initial():initial;return[slots[n],v=>slots[n]=typeof v==='function'?v(slots[n]):v];},useRef:initial=>{const n=ri++;return refs[n]??(refs[n]={current:initial});}};
 const provider={useAuth:()=>({recovery:provided?.getState()??{email:''},recoveryFlow:provided??{requestWait:()=>0,stamp:()=>0,isCurrent:()=>true,cancel:()=>true},setRecovery:v=>{challenges.push(v);events.push('challenge');return provided?provided.begin(v):true;}}),authApi:{forgot:async email=>{calls.push(email);return send(email);}},challenge:realChallenge};
 const r=createRenderer({files:{[path.join(folder,'provider.tsx')]:provider,[path.join(folder,'contracts.ts')]:contracts},modules:{react:hooks,'expo-router':{useFocusEffect:()=>{},router:{replace:v=>{routes.push(v);events.push('route');}}},'expo-status-bar':{StatusBar:()=>null},'react-native-safe-area-context':{SafeAreaView:native.View}}});
 const {ForgotPasswordScreen}=r.loadComponent(path.join(folder,'forgot-password-screen.tsx'));
 return {render:()=>{i=0;ri=0;return ForgotPasswordScreen().props;},calls,events,routes,challenges};
}

test('default Request Code matches approved content without new recovery stages',()=>{
 const f=fixture(),html=f.html();for(const text of ['LearnDO','Forgot your password?','If your verified account is eligible, we’ll email a reset code.','Email','student@example.invalid','Send reset code','Back to sign in'])assert.ok(html.includes(text),text);
 assert.ok(html.includes('key-outline'));assert.ok(html.includes('book-outline'));assert.ok(html.includes('mail-outline'));assert.equal(f.inputs.length,1);
 for(const text of ['Continue','Step 1','Stage 1','six-digit','New password','Password changed','15–128','Codes expire'])assert.ok(!html.includes(text),text);
 assert.equal(f.colors.primary,'#2142B1');assert.equal(flattenStyle(f.nodes.get('forgot-submit').style).backgroundColor,f.colors.primary);
});
test('F1/F2 contextual email error is red, identified and associated with the input',()=>{
 const message='Enter a valid email address without surrounding spaces.';const f=fixture({email:'learner.invalid',fieldError:message}),html=f.html();
 assert.ok(f.nodes.has('forgot-email-error'));assert.ok(!f.nodes.has('forgot-general-error'));assert.equal(flattenStyle(f.nodes.get('forgot-email-box').style).borderColor,f.colors.error);
 assert.equal(f.nodes.get('forgot-email').accessibilityHint,message);assert.equal(f.nodes.get('forgot-email').accessibilityLabelledBy,'forgot-email-label');assert.ok(html.includes('alert-circle-outline'));assert.ok(html.includes(message));
});
test('actual focus handlers show blue without layout shift and error takes precedence',()=>{
 let focused=false;const hooks={...React,useCallback:f=>f,useState:()=>[focused,v=>focused=v]};const f=fixture({},'theme_classic_blue',hooks);f.html();const before=flattenStyle(f.nodes.get('forgot-email-box').style);
 f.nodes.get('forgot-email').onFocus();f.html();const after=flattenStyle(f.nodes.get('forgot-email-box').style);assert.equal(after.borderColor,f.colors.primary);assert.equal(before.minHeight,after.minHeight);assert.equal(before.borderWidth,after.borderWidth);assert.ok(f.nodes.has('forgot-email-focus-ring'));
 const invalid=fixture({fieldError:'Enter a valid email address without surrounding spaces.'},'theme_classic_blue',hooks);invalid.html();assert.equal(flattenStyle(invalid.nodes.get('forgot-email-box').style).borderColor,invalid.colors.error);assert.ok(!invalid.nodes.has('forgot-email-focus-ring'));
});
test('F3 spinner-only loading keeps scalable button geometry and blocks field/back/submit',()=>{
 const normal=fixture();normal.html();const f=fixture({busy:true}),html=f.html();assert.equal(f.nodes.get('forgot-submit').accessibilityLabel,'Sending reset code');assert.equal(f.nodes.get('forgot-submit').accessibilityState.busy,true);
 assert.equal(f.nodes.get('forgot-submit').disabled,true);assert.equal(f.nodes.get('forgot-back').disabled,true);assert.equal(f.nodes.get('forgot-email').editable,false);assert.ok(html.includes('forgot-static-busy'));
 assert.deepEqual(flattenStyle(f.nodes.get('forgot-submit').style),flattenStyle(normal.nodes.get('forgot-submit').style));assert.equal(flattenStyle(f.nodes.get('forgot-submit-label').style).opacity,0);
 assert.equal(f.nodes.get('forgot-submit-label').importantForAccessibility,'no');assert.equal(flattenStyle(f.nodes.get('forgot-busy-overlay').style).position,'absolute');
});
test('F4 safe request failure retains email and a neutral field without any sent/success claim',()=>{
 const message='Cannot reach LearnDO securely. Check Wi-Fi and that the backend is running, then try again.';
 const f=fixture({email:'learner@example.invalid',error:message}),html=f.html();assert.ok(f.nodes.has('forgot-general-error'));assert.ok(!f.nodes.has('forgot-email-error'));assert.equal(f.nodes.get('forgot-email').value,'learner@example.invalid');assert.equal(flattenStyle(f.nodes.get('forgot-email-box').style).borderColor,f.colors.outline);
 assert.ok(html.includes(message));assert.equal(f.nodes.get('forgot-submit').accessibilityLabel,'Send reset code');assert.ok(!html.includes('Email sent'));assert.ok(!html.includes('Password changed successfully'));
});
test('request input retains email keyboard/autofill/paste and native scrolling/scaling affordances',()=>{
 const f=fixture();f.html();const p=f.nodes.get('forgot-email');assert.equal(p.keyboardType,'email-address');assert.equal(p.autoComplete,'email');assert.equal(p.autoCapitalize,'none');assert.equal(p.autoCorrect,false);assert.equal(p.contextMenuHidden,undefined);assert.equal(p.maxLength,undefined);assert.equal(p.allowFontScaling,undefined);
 assert.equal(f.nodes.get('forgot-scroll').keyboardShouldPersistTaps,'handled');assert.equal(flattenStyle(f.nodes.get('forgot-back').style).minHeight,48);assert.equal(flattenStyle(f.nodes.get('forgot-submit').style).minHeight,54);
});
test('all four existing themes remain opt-in and use their actual semantic tokens',()=>{
 for(const code of ['theme_classic_blue','theme_lavender_dreams','theme_mint_breeze','theme_cosmic_galaxy']){
  const f=fixture({},code);f.html();assert.equal(flattenStyle(f.nodes.get('forgot-screen').style).backgroundColor,f.colors.background);assert.equal(flattenStyle(f.nodes.get('forgot-submit').style).backgroundColor,f.colors.primary);assert.equal(f.status(),f.colors.dark?'light':'dark');
 }
});
test('actual request rejects empty email without contacting API or changing recovery state',()=>{
 const s=screen();s.render().onSubmit();assert.equal(s.render().fieldError,'Enter your email address.');assert.deepEqual(s.calls,[]);assert.deepEqual(s.challenges,[]);assert.deepEqual(s.routes,[]);
});
test('actual request preserves existing email validation rules and keeps them contextual',()=>{
 for(const email of ['learner.invalid',' learner@example.invalid','learner@example.invalid ','é@example.invalid','a'.repeat(256)]){
  const s=screen();s.render().onEmail(email);s.render().onSubmit();assert.ok(s.render().fieldError);assert.equal(s.render().error,null);assert.equal(s.calls.length,0);
 }
});
test('request awaits generic receipt, preserves email bytes and sets actual challenge before separate verification route',async t=>{
 const now=Date.UTC(2026,10,17,14);t.mock.method(Date,'now',()=>now);let resolve;const pending=new Promise(r=>resolve=r);const s=screen(()=>pending);s.render().onEmail('Learner@Example.invalid');s.render().onSubmit();
 assert.equal(s.render().busy,true);assert.deepEqual(s.calls,['Learner@Example.invalid']);assert.deepEqual(s.challenges,[]);assert.deepEqual(s.routes,[]);
 resolve(receipt);await tick();assert.equal(s.render().busy,false);assert.deepEqual(s.events,['challenge','route']);assert.deepEqual(s.routes,['/(auth)/verify-reset-code']);
 assert.equal(s.challenges[0].email,'Learner@Example.invalid');assert.equal(s.challenges[0].receipt.requestToken,receipt.requestToken);assert.equal(s.challenges[0].receipt.generation,3);assert.equal(s.challenges[0].resendAt,now+60_000);assert.equal(s.challenges[0].expiresAt,now+600_000);
});
test('synchronous in-flight guard blocks duplicate old callbacks and Back while pending',async()=>{
 let resolve;const pending=new Promise(r=>resolve=r);const s=screen(()=>pending);s.render().onEmail('learner@example.invalid');const p=s.render();p.onSubmit();p.onSubmit();p.onBack();assert.equal(s.calls.length,1);assert.equal(s.routes.length,0);resolve(receipt);await tick();assert.equal(s.routes.length,1);
});
for(const [code,status,text]of[['network',0,'Cannot reach LearnDO securely.'],['invalid_response',0,'LearnDO returned an unexpected response. Please try again.'],['email_unavailable',503,'Email delivery is unavailable. Please try again shortly.'],['too_many_requests',429,'Too many attempts. Please wait and try again.']]){
 test('actual '+code+' preserves safe feedback and does not create a challenge or auto-retry',async()=>{
  const s=screen(async()=>{throw new AuthError(code,text,status,30);});s.render().onEmail('learner@example.invalid');s.render().onSubmit();await tick();assert.equal(s.render().error,text);assert.equal(s.render().fieldError,null);assert.equal(s.render().email,'learner@example.invalid');assert.equal(s.render().busy,false);assert.equal(s.calls.length,1);assert.deepEqual(s.challenges,[]);assert.deepEqual(s.routes,[]);
 });
}
test('unknown exceptions never leak native details or claim a reset succeeded',async()=>{
 const s=screen(async()=>{throw new Error('SYNTHETIC_PRIVATE_NATIVE_DETAIL');});s.render().onEmail('learner@example.invalid');s.render().onSubmit();await tick();assert.equal(s.render().error,'The action could not be completed. Please try again.');assert.ok(!s.render().error.includes('PRIVATE'));assert.equal(s.routes.length,0);
});
test('editing clears a stale request error without sending; only explicit retry sends again',async()=>{
 let calls=0;const s=screen(async()=>{if(++calls===1)throw new AuthError('network','Cannot reach LearnDO securely.');return receipt;});s.render().onEmail('learner@example.invalid');s.render().onSubmit();await tick();s.render().onEmail('another@example.invalid');assert.equal(s.calls.length,1);assert.equal(s.render().error,null);s.render().onSubmit();await tick();assert.equal(s.calls.length,2);assert.equal(s.render().error,null);assert.deepEqual(s.routes,['/(auth)/verify-reset-code']);
});
test('actual API request remains HTTPS POST password/forgot with eligibility-neutral receipt text',async()=>{
 for(const serverMessage of ['SYNTHETIC_ELIGIBLE','SYNTHETIC_INELIGIBLE']){
  const calls=[];const api=createApi('https://example.invalid',async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({...receipt,message:serverMessage}),{status:202});});
  const response=await api.forgot('learner@example.invalid');assert.equal(calls[0].url,'https://example.invalid/api/auth/password/forgot');assert.equal(calls[0].options.method,'POST');assert.deepEqual(JSON.parse(calls[0].options.body),{email:'learner@example.invalid'});assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.credentials,'omit');assert.equal(response.message,'If this address is eligible, a code has been sent. Check your inbox and Spam folder.');assert.ok(!response.message.includes(serverMessage));
 }
});
test('actual API malformed receipt is rejected and Retry-After metadata remains bounded',async()=>{
 const malformed=createApi('https://example.invalid',async()=>new Response(JSON.stringify({requestToken:'bad',generation:1,expiresInSeconds:600}),{status:202}));await assert.rejects(malformed.forgot('learner@example.invalid'),e=>e.code==='invalid_response');
 const limited=createApi('https://example.invalid',async()=>new Response(JSON.stringify({code:'too_many_requests',message:'SYNTHETIC_PRIVATE'}),{status:429,headers:{'Retry-After':'9000'}}));await assert.rejects(limited.forgot('learner@example.invalid'),e=>e.code==='too_many_requests'&&e.retryAfter===3600&&!e.message.includes('PRIVATE'));
});
test('Back retains the existing Sign in route and makes no recovery request',()=>{
 const s=screen();s.render().onEmail('learner@example.invalid');s.render().onBack();assert.deepEqual(s.routes,['/(auth)/sign-in']);assert.equal(s.calls.length,0);assert.equal(s.challenges.length,0);
});
test('primary, error and field outlines retain readable actual theme contrast',()=>{
 const {contrastRatio}=createRenderer().loadComponent(path.join(root,'src/theme/palettes.ts'));
 for(const code of ['theme_classic_blue','theme_lavender_dreams','theme_mint_breeze','theme_cosmic_galaxy']){
  const c=uiColors(code);for(const [a,b]of[[c.primary,c.onPrimary],[c.text,c.background],[c.muted,c.surface],[c.error,c.urgency.red.background]])assert.ok(contrastRatio(a,b)>=4.5,code+' '+a+'/'+b);assert.ok(contrastRatio(c.outline,c.surface)>=3);
 }
});

test('return from Verify prefills email and preserves cooldown without sending',()=>{const {createRecoveryFlow}=createRenderer().loadComponent(path.join(folder,'recovery-state.ts'));const f=createRecoveryFlow({},()=>0,()=>0);f.begin({email:'kept@example.invalid',receipt,resendAt:60000,expiresAt:600000});f.backToRequest();const s=screen(async()=>receipt,f);assert.equal(s.render().email,'kept@example.invalid');s.render().onSubmit();assert.equal(s.calls.length,0);assert.ok(s.render().error.includes('60 seconds'));});
test('late Request Code response cannot recreate recovery after owner changes',async()=>{const {createRecoveryFlow}=createRenderer().loadComponent(path.join(folder,'recovery-state.ts'));const f=createRecoveryFlow({});let resolve;const pending=new Promise(r=>resolve=r);const s=screen(()=>pending,f);s.render().onEmail('synthetic@example.invalid');s.render().onSubmit();f.changeOwner(99);resolve(receipt);await tick();assert.equal(f.getState().stage,'idle');assert.deepEqual(s.routes,[]);assert.deepEqual(s.challenges,[]);});

test('Request Code resolves a corrected email without dispatching or changing the challenge',()=>{
 const s=screen();s.render().onSubmit();assert.equal(s.render().fieldError,'Enter your email address.');s.render().onEmail('invalid');assert.ok(s.render().fieldError);s.render().onEmail('learner@example.invalid');assert.equal(s.render().fieldError,null);assert.equal(s.calls.length,0);assert.equal(s.challenges.length,0);
});