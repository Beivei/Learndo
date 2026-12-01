const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const profiles=require('../build-profiles.cjs');
function verify(root,env=process.env){
 const p=profiles.select(env);
 if(env.LEARNDO_AUTH_BUILD!=='1'||p.channel!=='orange')throw Error('Explicit orange build flags required.');
 const fp=p.caSha256;
 if(!/^[A-F0-9]{64}$/.test(fp)||[profiles.production.caSha256,'626082D4A9A69D8EDBF45C08CFAADB56FBB6D24E44B2C7C8836DF1C0B776E710'].includes(fp))throw Error('New orange test trust has not been provisioned.');
 const file=path.join(root,p.caFile),raw=fs.readFileSync(file),cert=new crypto.X509Certificate(raw);
 if(cert.fingerprint256.replaceAll(':','')!==fp||!cert.ca||Date.parse(cert.validFrom)>Date.now()||Date.parse(cert.validTo)<=Date.now())throw Error('Orange CA missing, changed or expired.');
 const compiled=path.join(root,'android/app/src/discoveryTest/res/raw/learndo_test_root.pem');
 if(!fs.readFileSync(compiled).equals(raw))throw Error('Orange native/public trust differs.');
 if(!['LEARNDO_ORANGE_SIGNING_STORE','LEARNDO_ORANGE_STORE_PASSWORD','LEARNDO_ORANGE_KEY_ALIAS','LEARNDO_ORANGE_KEY_PASSWORD'].every(k=>typeof env[k]==='string'&&env[k].length>0))throw Error('Separately approved original orange signing input is required.');
 return {channel:p.channel,package:p.package,origin:`https://${p.host}:${p.port}`,caSha256:fp};
}
module.exports={verify};
if(require.main===module){try{console.log(JSON.stringify(verify(path.resolve(__dirname,'..'))));}catch{console.error('Orange build refused: verify public trust, channel and separately authorized signing inputs.');process.exitCode=78;}}
