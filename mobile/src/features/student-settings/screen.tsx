import { useCallback, useState, useSyncExternalStore } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Button, Copy, Feedback, IconButton, useUiColors } from '../../components/ui';
import { useAuth } from '../auth/provider';
import { useStudentFeatures } from '../student-features/provider';
import { useStudentWorkspace } from '../student-tasks/provider';
import { useAccessibleMotion } from '../student-profile/motion';
import { ProfileDialog } from '../student-profile/v1-ui';
import { quote, runShopAction, shopOperations } from '../shop/v2-operations';
import type { ServerShopItem } from '../student-features/api';
import { catalog } from '../shop/catalog';
import { useDevicePreferences } from './device-preferences';
import { FocusRewards, Rewards } from './rewards';
import { Group, Row } from './rows';

const pages={main:'Settings',account:'Account details',rewards:'Rewards',reset:'Daily reward reset'} as const;
export function SettingsPage({page}:{page:keyof typeof pages}) {
  const router=useRouter(), {state,session}=useAuth(), {shop}=useStudentFeatures(), tasks=useStudentWorkspace();
  const device=useDevicePreferences(), motion=useAccessibleMotion(), c=useUiColors();
  const [sheet,setSheet]=useState<'theme'|'logout'|null>(null), [message,setMessage]=useState('');
  const owner=state.user?.id, getEntries=useCallback(()=>shopOperations.get(owner),[owner]);
  const entries=useSyncExternalStore(shopOperations.subscribe,getEntries,getEntries);
  const uncertainTheme=entries.find(e=>!e.pending && e.q.kind==='theme');
  const themes=(shop.data?.items??[]).filter(i=>i.kind==='theme' && i.isActive && catalog.some(t=>t.kind==='theme' && t.code===i.code));
  const currentTheme=themes.find(i=>i.equipped)?.name ?? 'Unavailable';
  useFocusEffect(useCallback(()=>{
    if(page!=='account') void tasks.refresh();
    if(page==='main' || page==='rewards') void shop.refresh();
    return ()=>{setSheet(null);setMessage('');};
  },[page,shop.refresh,tasks.refresh]));
  async function equip(item:ServerShopItem) {
    if(!owner || !shop.data || !item.owned || item.equipped || uncertainTheme || shop.busy) return;
    setMessage('');
    const result=await runShopAction(owner,quote(item,'equip'),shop.data,shop.change);
    if(result.status==='confirmed') setSheet(null);
    else if(result.status==='refused' || result.status==='unconfirmed') setMessage(result.message);
  }
  async function checkTheme() {
    if(!owner || !uncertainTheme) return;
    const current=await shop.refresh();
    const resolved=current && shopOperations.reconcile(owner,uncertainTheme,current);
    setMessage(resolved?'Equipped theme confirmed.':'Theme change is still unconfirmed.');
  }
  async function sound() {
    if(!shop.data || shop.busy) return;
    const enabled=!shop.data.soundEffectsEnabled;
    setMessage('');
    try {await shop.change(api=>api.setSoundEffects(enabled));}
    catch {setMessage('Sound preference could not be confirmed. Refresh preferences to check.');}
  }
  const backLabel=page==='main'?'Profile':page==='reset'?'Rewards':'Settings';
  function back() {
    if(router.canGoBack()) router.back();
    else router.replace(page==='main'?'/student-profile':page==='reset'?'/student-settings/rewards':'/student-settings');
  }
  const deviceDisabled=!device.ready || device.busy;
  return <SafeAreaView edges={['top','left','right','bottom']} style={{flex:1,backgroundColor:c.background}}>
    <StatusBar style={c.dark?'light':'dark'}/>
    <View style={s.header}><IconButton label={'Back to '+backLabel} icon="arrow-back" onPress={back}/>
      <Copy accessibilityRole="header" variant="label" style={s.title}>{pages[page]}</Copy><View style={{width:48}}/></View>
    <ScrollView contentContainerStyle={s.content}>
      {page==='main' && <>
        <Group title="Account"><Row icon="person-outline" label="Account details" onPress={()=>router.push('/student-settings/account')}/></Group>
        <Group title="Preferences">
          <Row icon="volume-medium-outline" label="Sound effects" checked={shop.data?.soundEffectsEnabled??false} disabled={!shop.data || shop.busy} value={!shop.data?'Unavailable':undefined} onPress={()=>void sound()}/>
          <Row divider icon="phone-portrait-outline" label="Vibration" checked={device.haptics} disabled={deviceDisabled} onPress={()=>void device.set('haptics',!device.haptics)}/>
          <Row divider icon="color-palette-outline" label="Theme" value={currentTheme} disabled={!shop.data && !uncertainTheme} onPress={()=>{setMessage('');setSheet('theme');}}/>
        </Group>
        {shop.error && <><Feedback error message={shop.error}/><Button label="Refresh preferences" disabled={shop.busy} onPress={()=>void shop.refresh()}/></>}
        <Group title="Accessibility"><Row icon="accessibility-outline" label="Reduce animations" checked={device.reduceAnimations} disabled={deviceDisabled}
          detail={motion.deviceReduced?'Android’s Reduce Motion setting is respected.':undefined} onPress={()=>void device.set('reduceAnimations',!device.reduceAnimations)}/></Group>
        {device.error && <><Feedback error message={device.error}/><Button label="Reload device preferences" onPress={()=>void device.load()}/></>}
        <Group title="Points and rewards"><Row icon="ribbon-outline" label="Rewards" detail="Task points, Focus, and reset time" onPress={()=>router.push('/student-settings/rewards')}/></Group>
        <Group title="Session"><Row icon="log-out-outline" label="Sign out" danger onPress={()=>setSheet('logout')}/></Group>
        {!sheet && !!message && <Feedback message={message}/>}
        {!sheet && state.error && <Feedback error message={state.error}/>}
      </>}
      {page==='account' && <Group><Row icon="mail-outline" label="Email" detail={state.user?.email} value="Read-only"/></Group>}
      {(page==='rewards' || page==='reset') && <Rewards data={tasks.data} busy={tasks.busy} error={tasks.error} refresh={()=>void tasks.refresh()}
        reset={page==='reset'} openReset={()=>router.push('/student-settings/reset')} zone={state.user?.timeZoneId??'UTC'} balance={shop.data?.balance??null}/>}
      {page==='rewards' && <FocusRewards/>}
    </ScrollView>
    {sheet==='theme' && <ProfileDialog title="Theme" close={()=>setSheet(null)} footer={<Button label="Done" onPress={()=>setSheet(null)}/>}>
      {themes.map(item=><Row key={item.id} icon={item.equipped?'checkmark-circle':'color-palette-outline'} label={item.name} value={item.equipped?'Equipped':!item.owned?'Available in Shop':undefined}
        disabled={shop.busy || !!uncertainTheme || entries.some(e=>e.pending) || !item.owned || item.equipped} onPress={()=>void equip(item)}/>)}
      {uncertainTheme && <Button label="Check theme status" variant="secondary" disabled={shop.busy} onPress={()=>void checkTheme()}/>}
      {shop.error && <Feedback error message={shop.error}/>}
      {!!message && <Feedback message={message}/>}
    </ProfileDialog>}
    {sheet==='logout' && <ProfileDialog centered title="Sign out?" close={()=>{if(!state.busy)setSheet(null);}}>
      <Copy tone="muted">Your saved work stays in your account.</Copy>
      {state.error && <Feedback error message={state.error}/>}
      <Button label="Stay signed in" disabled={state.busy} variant="secondary" onPress={()=>setSheet(null)}/>
      <Button label="Sign out" busy={state.busy} onPress={()=>void session.logout()}/>
    </ProfileDialog>}
  </SafeAreaView>;
}
const s=StyleSheet.create({
  header:{minHeight:56,paddingHorizontal:6,flexDirection:'row',alignItems:'center',gap:4},title:{flex:1,textAlign:'center',fontSize:17,lineHeight:24,fontWeight:'700'},
  content:{width:'100%',maxWidth:660,alignSelf:'center',padding:16,paddingBottom:32,gap:20},
});
