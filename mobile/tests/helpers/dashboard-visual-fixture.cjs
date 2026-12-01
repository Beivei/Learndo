const path=require('node:path');
const {React,native,createRenderer,renderToStaticMarkup,flattenStyle}=require('./render-ui.cjs');
const defaultRoot=path.resolve(__dirname,'../..');
const now=new Date('2026-11-17T04:00:00Z'),zone='Asia/Manila',noop=()=>{};
const task=(id,extra={})=>({id:String(id),title:'Research notes '+id,description:null,subjectName:null,subjectCode:null,priority:'normal',status:'pending',timeZone:zone,dueAt:'2026-11-17T12:00:00Z',dueTimeIsDefault:true,originalDueAt:'2026-11-17T12:00:00Z',createdAt:'2026-11-01T00:00:00Z',deletedAt:null,...extra});
const meeting=(id,extra={})=>({id:String(id),courseCode:'CS'+id,courseName:['Calculus II','Data Structures','Technical Writing'][Number(id)-1]??'Subject '+id,professorName:null,dayOfWeek:2,startTime:String(12+Number(id)).padStart(2,'0')+':00',endTime:String(13+Number(id)).padStart(2,'0')+':00',room:'Room '+id,source:'manual',...extra});
const resource=data=>({data,busy:false,error:null,refresh:noop});
function fixture({root=defaultRoot,theme='theme_classic_blue',fontScale=1,width=390,classes=[meeting(1),meeting(2),meeting(3)],tasks=[task(1),task(2,{status:'completed'})],name='Synthetic Student',onGroups=noop,focusState={},onFocus=noop}={}){
 const nodes=new Map(),all=[],slots=[];let index=0,focusIndex=0;const focusSlots=[];
 const hooks={...React,useState:initial=>{const i=index++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v];},useMemo:f=>f(),useCallback:f=>f};
 function host(kind,tag='div'){return function Host(p){if(p.testID)nodes.set(p.testID,p);all.push({kind,p});
 const children=typeof p.children==='function'?p.children({pressed:false}):p.children;
 return React.createElement(tag,{'data-kind':kind,'data-testid':p.testID,'data-style':JSON.stringify(flattenStyle(p.style)),'aria-label':p.accessibilityLabel},p.contentContainerStyle?React.createElement('div',{'data-kind':'View','data-style':JSON.stringify(flattenStyle(p.contentContainerStyle))},children):children);};}
 const modules={react:hooks,'react-native':{...native,View:host('View'),Text:host('Text','span'),Image:p=>{if(p.testID)nodes.set(p.testID,p);all.push({kind:'Image',p});return React.createElement('span',{'data-kind':'Image','data-testid':p.testID,'data-style':JSON.stringify(flattenStyle(p.style)),'data-asset':p.source.fixtureAsset});},Pressable:host('Pressable','button'),ScrollView:host('ScrollView','section'),useWindowDimensions:()=>({width,height:844,scale:3,fontScale})},
 'react-native-safe-area-context':{SafeAreaView:host('SafeAreaView')},'expo-status-bar':{StatusBar:()=>null},'expo-router':{useFocusEffect(){},useRouter:()=>({push:onFocus})}};
 const uiPath=path.join(root,'src/components/ui.tsx'),renderer=createRenderer({files:{
 [path.join(root,'src/theme/presentation.tsx')]:{useAppTheme:()=>({code:theme})},
 [path.join(root,'src/features/student-focus/provider.tsx')]:{useStudentFocus:()=>({data:null,busy:false,error:null,refresh:noop,change:noop,...focusState})},
 },modules});
 const colors=renderer.loadComponent(path.join(root,'src/theme/ui-tokens.ts')).uiColors(theme);
 const Home=renderer.loadComponent(path.join(root,'src/features/student-tasks/home-view.tsx')).StudentHomeView;
 const Focus=renderer.loadComponent(path.join(root,'src/features/student-focus/home-entry.tsx')).StudentFocusEntry;
 const props={name,workspace:resource({tasks,pointsBalance:60,taskPointsThisPeriod:20,rewardDate:'2026-11-16'}),schedule:resource({classes,timeZone:zone}),profile:resource({streak:{current:2},badges:[]}),now,zone,focusEntry:React.createElement(Focus),moodPanel:null,onProfile:noop,onTasks:noop,onSchedule:noop,onTask:noop,onClass:noop,onGroups,onRefresh:noop};
 return {nodes,all,props,colors,html(){nodes.clear();all.length=0;index=0;return renderToStaticMarkup(React.createElement(Home,props));}};
}
module.exports={fixture,task,meeting,now,zone,resource};

