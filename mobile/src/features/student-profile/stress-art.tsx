import { ApprovedStressArt } from './stress-approved-art';
import { MarshmallowArt, PopItArt } from './stress-new-art';
import { stressFallback } from '../student-mood/stress-catalog';
export function StressObject(props:{code?:string;interactive?:boolean;disabled?:boolean;onTap?(direction?:'inward'|'outward',automatic?:boolean):void;small?:boolean;size?:number;enabled?:boolean;playing?:boolean}){
 const code=stressFallback(props.code),size=props.size??(props.small?116:188);
 const shared={...props,code,size,interactive:!!props.interactive,disabled:!!props.disabled};
 if(code==='stress_marshmallow')return <MarshmallowArt key={code} {...shared}/>;
 if(code==='stress_pop_it')return <PopItArt key={code} {...shared}/>;
 return <ApprovedStressArt key={code} {...shared} code={code}/>;
}
