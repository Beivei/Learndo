import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { View, useWindowDimensions } from 'react-native';
import { Button, Copy, StatePanel, useUiColors } from '../../components/ui';
import { ProgressRing } from '../../components/progress-ring';
import { useStudentFocus } from '../student-focus/provider';
import type { Workspace } from '../student-tasks/api';
import { Group, Row } from './rows';

const taskLimit=200;
export function displayTime(time:string) {
  const [hour,minute,second]=time.split(':');
  return (Number(hour)%12 || 12)+':'+minute+(second==='00'?'':':'+second)+(Number(hour)<12?' AM':' PM');
}
function pendingDate(at:string,zone:string) {
  const date=new Date(at);
  try { return date.toLocaleString(undefined,{timeZone:zone})+' ('+zone+')'; }
  catch { return date.toISOString()+' (UTC)'; }
}
export function Rewards({data,busy,error,refresh,reset,openReset,zone,balance}:{
  data:Workspace|null;busy:boolean;error:string|null;refresh():void;reset:boolean;openReset():void;zone:string;balance:number|null;
}) {
  const [expanded,setExpanded]=useState(false), c=useUiColors(), {fontScale}=useWindowDimensions();
  if(!data || error) return <StatePanel loading={busy} title={error?'Task rewards could not load':'Loading task rewards'} message={error??'Getting your current reward period…'} action={error?'Try again':undefined} onAction={refresh}/>;
  const info=data.rewardReset, time=info ? displayTime(info.currentTime) : 'Unavailable';
  if(reset) return <>
    <Group><Row label="Current reset time" icon="time-outline" value={time} detail={zone}/></Group>
    {info?.pendingTime && info.effectiveAt && <Group title="Pending change"><Row label={displayTime(info.pendingTime)} icon="calendar-outline"
      detail={pendingDate(info.effectiveAt,zone)}/></Group>}
    <Copy tone="muted">{info?'You can view your reset time here. Changing or cancelling it is currently unavailable.':'This backend does not provide a verified reset time.'}</Copy>
    <Copy variant="caption" tone="muted">Task and Focus allowances follow the reward period. Streaks follow your local calendar day.</Copy>
  </>;
  const earned=data.taskPointsThisPeriod, left=taskLimit-earned, size=82*Math.min(1.45,fontScale);
  return <>
    <View style={{backgroundColor:c.primary,borderRadius:18,padding:18,gap:14}}>
      <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:16}}>
        <View accessible accessibilityLabel={earned+' of '+taskLimit+' task points earned'}>
          <ProgressRing size={size} stroke={6} round track="#687BB0" arcs={[{start:0,sweep:360*earned/taskLimit,color:'#6EE0A0'}]}>
            <Copy variant="label" style={{color:c.onPrimary}}>{earned}</Copy><Copy variant="caption" style={{color:c.onPrimary}}>pts</Copy>
          </ProgressRing></View>
        <View style={{flexGrow:1,flexShrink:1,minWidth:128,gap:2}}><Copy variant="caption" style={{color:c.onPrimary}}>Task points this period · limit {taskLimit}</Copy>
          <Copy variant="heading" style={{color:c.onPrimary}}>{left} left</Copy><Copy variant="caption" style={{color:c.onPrimary}}>{left===0?'Limit reached':earned===0?'None earned yet':'Keep going'}</Copy></View>
      </View>
      <Copy variant="caption" style={{color:c.onPrimary}}>{info?'Resets daily at '+time:'Reward period '+data.rewardDate} · {zone}</Copy>
    </View>
    <Group title="Details"><Row label="Reset time" icon="time-outline" value={time} detail={info?.pendingTime?'Pending: '+displayTime(info.pendingTime):undefined} onPress={openReset}/>
      <Row divider label="How task points work" icon="information-circle-outline" expanded={expanded} onPress={()=>setExpanded(!expanded)}/>
      {expanded && <Copy tone="muted" style={{padding:14}}>First completion earns up to 20 points on time or 10 late, within the 200-point period limit. Completing the same task again earns no additional points.</Copy>}</Group>
    <Group title="Shop"><Row label="Shop balance" icon="storefront-outline" detail="Separate from your task reward limit" value={balance===null?'Unavailable':balance.toLocaleString()+' pts'}/></Group>
  </>;
}

export function FocusRewards() {
  const {data,busy,error,refresh}=useStudentFocus();
  const [expanded,setExpanded]=useState(false);
  useFocusEffect(useCallback(()=>{void refresh();},[refresh]));
  const progress=error?'Unavailable':data?data.focusPointsThisPeriod+' / 30':busy?'Loading…':'Unavailable';
  return <Group title="Focus Timer">
    <Row label="Focus points this period" icon="timer-outline" value={progress}/>
    {error && <View style={{paddingHorizontal:14}}><Button label="Retry Focus points" variant="quiet" disabled={busy} onPress={()=>void refresh()}/></View>}
    <Row divider label="Focus session rules" icon="information-circle-outline" expanded={expanded} onPress={()=>setExpanded(!expanded)}/>
    {expanded && <View style={{padding:14,gap:8}}>
      <Copy tone="muted">Up to three completed sessions can earn 10 points each before your daily reward reset. Further completed sessions still count toward your streak.</Copy>
      <Copy tone="muted">Paused sessions expire after 2 hours. Long running sessions have extra time to reach their planned duration. Cancelled or expired sessions earn no points or streak days.</Copy>
      <Copy tone="muted">The optional final break lasts 5 minutes. It earns no points and ends if you close the Focus Timer screen.</Copy>
    </View>}
  </Group>;
}
