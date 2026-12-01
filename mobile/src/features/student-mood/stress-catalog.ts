export const DEFAULT_STRESS='stress_slime';
export const activeStress=['stress_slime','stress_pancake','stress_marshmallow','stress_pop_it'] as const;
export type StressCode=typeof activeStress[number];
export const stressPrices={stress_slime:0,stress_pancake:200,stress_marshmallow:300,stress_pop_it:400} as const;
export function stressEligible(owned:readonly string[]){return [DEFAULT_STRESS,...owned.filter(code=>activeStress.includes(code as StressCode)&&code!==DEFAULT_STRESS)].filter((code,i,all)=>all.indexOf(code)===i);}
export function stressFallback(code:unknown):StressCode{return activeStress.includes(code as StressCode)?code as StressCode:DEFAULT_STRESS;}
export function createPopItState(){let inverted:number[]=[],last=-Infinity;return{
 get:()=>[...inverted],reset(){inverted=[];last=-Infinity;},
 press(index:number,now:number){if(!Number.isInteger(index)||index<0||index>=12||inverted.includes(index)||now-last<60)return [];last=now;inverted.push(index);const actions:{index:number;direction:'inward'|'outward';automatic:boolean}[]=[{index,direction:'inward',automatic:false}];if(inverted.length>2)actions.push({index:inverted.shift()!,direction:'outward',automatic:true});return actions;}
};}
export type StressSound='stress_slime'|'stress_pancake'|'stress_marshmallow'|'popit_inward'|'popit_outward';
export function stressSound(code:string,direction:'inward'|'outward'='inward'):StressSound|null{return code==='stress_pop_it'?(direction==='outward'?'popit_outward':'popit_inward'):code==='stress_slime'||code==='stress_pancake'||code==='stress_marshmallow'?code:null;}
export const soundOffsets:Record<StressSound,number>={stress_slime:100,stress_pancake:190,stress_marshmallow:0,popit_inward:90,popit_outward:70};
