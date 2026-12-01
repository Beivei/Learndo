const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {withAndroidManifest,withMainApplication,withDangerousMod}=require('@expo/config-plugins');
const profiles=require('../build-profiles.cjs');
function install(contents){
 if(contents.includes('LearnDOBackendDiscovery.install(this)'))return contents;
 if(!contents.includes('super.onCreate()'))throw Error('MainApplication shape changed; inspect before editing.');
 return contents.replace('super.onCreate()','super.onCreate()\n    LearnDOBackendDiscovery.install(this)');
}
function publicRoot(root,p){
 if(!/^[A-F0-9]{64}$/.test(p.caSha256))throw Error('Test CA is unprovisioned; Boundary 2 approval required.');
 const ca=path.join(root,p.caFile),certificate=new crypto.X509Certificate(fs.readFileSync(ca));
 if(certificate.fingerprint256.replaceAll(':','')!==p.caSha256||!certificate.ca||Date.parse(certificate.validTo)<=Date.now()||Date.parse(certificate.validFrom)>Date.now())throw Error('Candidate CA missing/changed/expired.');
 return ca;
}
module.exports=config=>{
 const p=profiles.select();
 if(config.android?.package!==p.package)throw Error('App identity and explicit build channel differ.');
 config=withAndroidManifest(config,c=>{const a=c.modResults.manifest.application[0].$;a['android:networkSecurityConfig']='@xml/learndo_student_network_security';a['android:usesCleartextTraffic']='false';a['android:allowBackup']='false';
  const list=c.modResults.manifest['uses-permission']??=[];if(!list.some(x=>x.$['android:name']==='android.permission.ACCESS_NETWORK_STATE'))list.push({$:{'android:name':'android.permission.ACCESS_NETWORK_STATE'}});return c;});
 config=withMainApplication(config,c=>{if(c.modResults.language!=='kt')throw Error('Kotlin MainApplication expected.');c.modResults.contents=install(c.modResults.contents);return c;});
 return withDangerousMod(config,['android',async c=>{
  const root=c.modRequest.projectRoot,native=c.modRequest.platformProjectRoot,ca=publicRoot(root,p);
  if(p.channel==='orange'&&!fs.readFileSync(path.join(native,'app/build.gradle'),'utf8').includes("applicationId 'com.learndo.studentdemo'"))throw Error('Use the retained native namespace and discoveryTest variant; do not regenerate an orange base application.');
  const res=path.join(native,p.channel==='orange'?'app/src/discoveryTest/res':'app/src/main/res');
  fs.mkdirSync(path.join(res,'raw'),{recursive:true});fs.mkdirSync(path.join(res,'xml'),{recursive:true});
  const resource=p.channel==='orange'?'learndo_test_root':'learndo_development_root';fs.copyFileSync(ca,path.join(res,'raw',resource+'.pem'));
  fs.writeFileSync(path.join(res,'xml/learndo_student_network_security.xml'),'<?xml version="1.0" encoding="utf-8"?>\n<network-security-config><base-config cleartextTrafficPermitted="false"><trust-anchors><certificates src="system"/></trust-anchors></base-config><domain-config cleartextTrafficPermitted="false"><domain includeSubdomains="false">'+p.host+'</domain><trust-anchors><certificates src="@raw/'+resource+'"/></trust-anchors></domain-config></network-security-config>\n');
  const java=path.join(native,'app/src/main/java/com/learndo/studentdemo');fs.mkdirSync(java,{recursive:true});
  for(const n of ['DiscoveryIdentity.java','DiscoveryPolicy.java','DiscoveryRouteCache.java','DiscoveryHttpPolicy.java','LearnDOBackendDiscovery.kt'])fs.copyFileSync(path.join(root,'plugins/native',n),path.join(java,n));return c;
 }]);
};module.exports.installMainApplication=install;module.exports.publicRoot=publicRoot;
