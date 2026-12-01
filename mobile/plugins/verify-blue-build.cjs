const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const profiles=require('../build-profiles.cjs');
const signingVariables=['LEARNDO_BLUE_SIGNING_STORE','LEARNDO_BLUE_STORE_PASSWORD','LEARNDO_BLUE_KEY_ALIAS','LEARNDO_BLUE_KEY_PASSWORD'];
// Public/config-only validation: NEVER opens or hashes a signing key.
// The eventual compiled APK signer must still be verified against expectedSignerSHA256.
function verify(root,env=process.env,fixtureIdentity){
 const p=profiles.select(env);
 if(env.LEARNDO_AUTH_BUILD!=='1'||env.LEARNDO_BUILD_CHANNEL!=='production'||p.channel!=='production')throw Error('Explicit blue authentication/production flags required.');
 if(!signingVariables.every(k=>typeof env[k]==='string'&&env[k].length>0))throw Error('Separately authorized original blue signing inputs required.');
 const identity=fixtureIdentity ?? JSON.parse(fs.readFileSync(path.join(root,'certificates/blue-signing-identity.json'),'utf8'));
 const store=env.LEARNDO_BLUE_SIGNING_STORE;
 if(!path.isAbsolute(store))throw Error('External absolute signing location required.');
 const source=path.resolve(root),location=path.resolve(store);
 if(location===source||location.toLowerCase().startsWith((source+path.sep).toLowerCase()))throw Error('Signing material must stay outside source.');
 if(identity.package!==p.package||identity.versionName!=='0.1.0'||identity.versionCode!==1||!/^([A-F0-9]{64})$/.test(identity.expectedSignerSHA256))throw Error('Original blue public signing identity changed.');
 const raw=fs.readFileSync(path.join(root,p.caFile)),cert=new crypto.X509Certificate(raw);
 if(cert.fingerprint256.replaceAll(':','')!==p.caSha256||!cert.ca||Date.parse(cert.validFrom)>Date.now()||Date.parse(cert.validTo)<=Date.now())throw Error('Production public root missing, changed or expired.');
 if(!fs.readFileSync(path.join(root,'android/app/src/main/res/raw/learndo_development_root.pem')).equals(raw))throw Error('Blue native/public trust differs.');
 const trust=fs.readFileSync(path.join(root,'android/app/src/main/res/xml/learndo_student_network_security.xml'),'utf8');
 if(!trust.includes('>learndo-study.local</domain>')||!trust.includes('@raw/learndo_development_root')||trust.includes('cleartextTrafficPermitted="true"'))throw Error('Blue domain trust differs.');
 return {channel:p.channel,package:p.package,versionName:identity.versionName,versionCode:identity.versionCode,origin:`https://${p.host}:${p.port}`,caSha256:p.caSha256,expectedSignerSHA256:identity.expectedSignerSHA256,signingKeyOpened:false,actualSigningRequiresSeparateApproval:true};
}
module.exports={verify,signingVariables};
if(require.main===module){try{console.log(JSON.stringify(verify(path.resolve(__dirname,'..'))));}catch{console.error('Blue release refused: verify explicit channel, public identity/trust and separately authorized original signing inputs.');process.exitCode=78;}}
