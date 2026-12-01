// Public build identities only. No credentials or private keys belong here.
const production=Object.freeze({channel:'production',name:'LearnDO Student',slug:'learndo-student',scheme:'learndo-student',
  package:'com.learndo.studentdemo',host:'learndo-study.local',port:7443,serverId:'71a4db73e959445496840dc133bbc142',serviceName:'LearnDO-71a4db73',
  caFile:'certificates/learndo-development-root.pem',caSha256:'F4BC71FCA2CD2F3158CE1D6A87FFE534C32CF3B5BE9BBB44F8F4A24C34A348F2'});
const orange=Object.freeze({channel:'orange',name:'LearnDO Test',slug:'learndo-test',scheme:'learndo-test',
  package:'com.learndo.studentdemo.discoverytest',host:'learndo-study-test.local',port:7444,serverId:'a9684fa46c6a40968eaa56afd1bb5943',serviceName:'LearnDO-a9684fa4',
  caFile:'certificates/orange/learndo-orange-root.pem',caSha256:require('./certificates/orange/trust.json').sha256});
function select(env=process.env){
  const channel=env.LEARNDO_BUILD_CHANNEL;
  if(channel!==undefined&&!['production','orange'].includes(channel))throw Error('Unknown LearnDO build channel.');
  if(channel==='orange'&&env.LEARNDO_AUTH_BUILD!=='1')throw Error('Orange requires the explicit authentication build.');
  return channel==='orange'?orange:production;
}
module.exports={production,orange,select};
