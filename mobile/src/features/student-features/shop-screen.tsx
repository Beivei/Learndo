import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Button, Copy, Feedback, IconButton, StatePanel, useUiColors } from '../../components/ui';
import { useAuth } from '../auth/provider';
import { useCompletionAudio } from '../shop/audio-player-provider';
import type { ThemeCode, SoundCode } from '../shop/catalog';
import { ThemePreview } from '../shop/theme-preview';
import { ProductArt, ProductShelf, PlayButton, itemStatus, shopSections } from '../shop/v2-shelf';
import { blocks, canSend, isCosmeticSlot, quote, runShopAction, shopOperations } from '../shop/v2-operations';
import type { Quote } from '../shop/v2-operations';
import { ProfileDialog } from '../student-profile/v1-ui';
import { ProfileCardHeader } from '../student-profile/appearance';
import { previewAppearance } from '../student-profile/catalog';
import { StressPreview } from '../student-mood/stress-preview';
import type { ServerShopItem } from './api';
import { useStudentFeatures } from './provider';

type Dialog = { view:'confirm'|'success'|'shortfall'; q:Quote; balance:number } | {view:'message';title:string;message:string};
const points = (n:number) => n.toLocaleString() + ' pts';

export function StudentShopScreen() {
  const {state} = useAuth();
  return <AccountShop key={state.user?.id}/>;
}
function AccountShop() {
  const { shop } = useStudentFeatures(), {data,busy,error,refresh,change} = shop;
  const {state} = useAuth(), owner = state.user?.id, audio = useCompletionAudio(), router = useRouter(), c = useUiColors();
  const {fontScale} = useWindowDimensions(), vertical = fontScale >= 1.6;
  const {category} = useLocalSearchParams<{category?:string}>();
  const scroll = useRef<ScrollView>(null), cosmeticY = useRef<number | null>(null), jump = useRef(false);
  const [selection, setSelection] = useState<ServerShopItem|null>(null), [dialog,setDialog] = useState<Dialog|null>(null);
  const [theme,setTheme] = useState<ThemeCode|null>(null), [feedback,setFeedback] = useState(''), [focused,setFocused] = useState(false);
  const generation = useRef(0);
  const snapshot = useCallback(()=>shopOperations.get(owner),[owner]);
  const entries = useSyncExternalStore(shopOperations.subscribe,snapshot,snapshot);
  const pending = entries.some(e=>e.pending);
  const selected = data?.items.find(i=>i.id === selection?.id && i.code === selection?.code) ?? selection;
  const conflict = selected && entries.find(e=>blocks(e,selected));
  const target = selected && data?.items.find(i=>i.id === selected.id && i.code === selected.code && i.isActive);
  const unavailable = busy || pending || !target || !data;

  useFocusEffect(useCallback(()=>{
    setFocused(true);
    jump.current = category === 'profile';
    if (jump.current && cosmeticY.current !== null) { scroll.current?.scrollTo({y:cosmeticY.current,animated:false}); jump.current=false; }
    void refresh();
    return () => {
      generation.current++; audio.stop(); setFocused(false); setTheme(null); setDialog(null); setSelection(null); setFeedback('');
    };
  },[refresh,audio.stop,category]));
  function close() { generation.current++; audio.stop(); setSelection(null); setTheme(null); setDialog(null); }
  function open(i:ServerShopItem) { generation.current++; audio.stop(); setSelection(i); setDialog(null); setFeedback(''); }
  function toggleSound(i:ServerShopItem) {
    if (audio.playing === i.code) audio.stop();
    else if (data?.soundEffectsEnabled) audio.preview(i.code as SoundCode);
  }
  async function check(entry:typeof entries[number]) {
    if (!owner || busy || entry.pending) return;
    const screen = generation.current;
    const current = await refresh();
    const confirmed = current && shopOperations.reconcile(owner,entry,current);
    if (screen !== generation.current) return;
    setFeedback(confirmed ? 'Your current ownership and equipment are confirmed.' : 'The change is still unconfirmed. No second request was sent.');
  }
  async function submit(q:Quote) {
    if (!owner || busy || !data) return;
    const screen = generation.current;
    const result = await runShopAction(owner,q,data,change);
    if (screen !== generation.current || result.status === 'ignored') return;
    if (result.status === 'confirmed') {
      if (q.action === 'purchase') setDialog({view:'success',q,balance:result.data.balance});
      else { setDialog(null); setSelection(null); setFeedback(q.action === 'reset' ? 'Classic default restored.' : q.name + ' equipped.'); }
    } else {
      setDialog({view:'message',title:result.status === 'refused' ? 'Change declined' : 'Change unconfirmed',message:result.message});
    }
  }
  function action() {
    if (conflict) { void check(conflict); return; }
    if (!target || !data || unavailable) return;
    if (!target.owned) {
      const q = quote(target,'purchase');
      setDialog({view:data.balance < q.price ? 'shortfall' : 'confirm',q,balance:data.balance}); return;
    }
    if (!target.equipped || isCosmeticSlot(target)) void submit(quote(target,target.equipped ? 'reset' : 'equip'));
  }
  const header = <View style={[s.header,{backgroundColor:c.background}]}>
    <Copy variant="title" accessibilityRole="header" style={s.title}>Shop</Copy>
    <Copy variant="label" accessibilityLabel={data ? data.balance + ' points' : 'Points unavailable'} style={s.wallet}>{data ? data.balance.toLocaleString() : '—'} <Copy variant="caption">Pts</Copy></Copy>
    <View style={[s.profile,{backgroundColor:c.subtle}]}><IconButton icon="person-circle-outline" label="Open your profile" onPress={()=>router.push('/student-profile')}/></View>
  </View>;
  const actionText = conflict ? conflict.pending ? 'Updating…' : 'Check status' : !selected ? '' : selected.equipped ? isCosmeticSlot(selected) ? 'Reset to Classic default' : 'Equipped' : selected.owned ? 'Equip' : 'Buy for ' + points(selected.price);
  const status = (item:ServerShopItem) => {
    const e = entries.find(x=>x.q.id === item.id);
    return e ? e.pending ? e.q.action === 'purchase' ? 'Confirming…' : 'Updating…' : 'Unconfirmed' : itemStatus(item);
  };
  return <SafeAreaView edges={['top','right','left']} style={[s.fill,{backgroundColor:c.background}]}>
    {focused && <StatusBar style={c.dark ? 'light' : 'dark'}/>}
    {!vertical && header}
    <ScrollView ref={scroll} contentContainerStyle={s.page}>
      {vertical && header}
      {!!feedback && <View style={s.inset}><Feedback message={feedback}/></View>}
      {audio.error && <View style={s.inset}><Feedback error message={audio.error}/></View>}
      {!data && <View style={s.inset}><StatePanel loading={busy} title={error ? "Shop couldn't load" : 'Loading Shop'} message={error ?? 'Getting your points and items…'} action={error ? 'Refresh Shop' : undefined} onAction={()=>void refresh()}/></View>}
      {entries.filter(e=>!e.pending).map(e=><View key={e.q.id} style={s.inset}><Copy>{e.q.name} · Unconfirmed</Copy><Button variant="secondary" label="Check status" disabled={busy} onPress={()=>void check(e)}/></View>)}
      {data && shopSections(data.items).map(section=><View key={section.title} style={s.section} onLayout={e=>{
        if (section.title !== 'Cosmetics') return;
        cosmeticY.current = e.nativeEvent.layout.y;
        if (jump.current) { scroll.current?.scrollTo({y:cosmeticY.current,animated:false}); jump.current=false; }
      }}>
        <Copy accessibilityRole="header" style={[s.inset,s.heading]}>{section.title}</Copy>
        {!section.groups.length && <Copy tone="muted" style={s.inset}>No collections available right now.</Copy>}
        {section.groups.map(group=><View key={group.name} style={s.group}>
          {!!group.name && <Copy accessibilityRole="header" variant="label" style={s.inset}>{group.name} Collection</Copy>}
          <ProductShelf items={group.items} vertical={vertical} status={status} open={open} playing={audio.playing} soundEnabled={data.soundEffectsEnabled} toggle={toggleSound}/>
        </View>)}
      </View>)}
    </ScrollView>
    {selected && !dialog && !theme && <ProfileDialog title={selected.name} close={close} footer={<Button label={actionText} disabled={conflict ? busy || conflict.pending : unavailable || selected.equipped && !isCosmeticSlot(selected)} onPress={action}/>}>
      <View style={s.statusRow}><Copy variant="label">{status(selected)}</Copy><IconButton icon="close" label="Close product details" onPress={close}/></View>
      {selected.kind === 'theme' ? <><ProductArt item={selected} large/><Button label="Preview theme" variant="quiet" onPress={()=>setTheme(selected.code as ThemeCode)}/></>
        : selected.kind === 'sound' ? <><View style={[s.sound,{backgroundColor:c.subtle}]}><PlayButton item={selected} playing={audio.playing===selected.code} disabled={!data?.soundEffectsEnabled} toggle={()=>toggleSound(selected)}/></View>
          <View style={s.statusRow}><Copy variant="label">Sound effects</Copy><Switch accessibilityLabel="Sound effects" disabled={!data || busy || pending} value={!!data?.soundEffectsEnabled}
            onValueChange={enabled=>void change(api=>api.setSoundEffects(enabled)).catch(()=>setFeedback('Refresh the Shop to check sound settings.'))}/></View></>
        : selected.kind === 'stressObject' ? <><StressPreview code={selected.code}/><Copy tone="muted">Tap to preview. No points or prizes.</Copy></>
        : data ? <ProfileCardHeader name={state.user?.fullName ?? 'Your name'} appearance={previewAppearance(data.appearance,selected.code)}/> : <ProductArt item={selected}/>}
      {!!selected.description && <Copy tone="muted">{selected.description}</Copy>}
      {!data && <Feedback message="Reconnect and refresh the Shop to check availability."/>}
      {conflict && !conflict.pending && <Feedback message={conflict.q.name + ' is unconfirmed. Check status to refresh your Shop.'}/>}
      {!!feedback && <Feedback message={feedback}/>}
    </ProfileDialog>}
    {theme && <ThemePreview code={theme} accountMode onClose={()=>setTheme(null)}/>}
    {dialog && <ProfileDialog centered close={close} title={dialog.view === 'message' ? dialog.title : dialog.view === 'success' ? dialog.q.name + ' is yours.' : dialog.view === 'shortfall' ? 'Not enough points' : 'Buy ' + dialog.q.name + '?'}>
      {dialog.view === 'message' ? <><Copy>{dialog.message}</Copy><Button label="Done" onPress={close}/></>
      : dialog.view === 'success' ? <><Amount label="Points left" value={dialog.balance}/><Copy tone="muted">Not equipped yet. Equip it whenever you like.</Copy>
        <Button label="Equip now" disabled={busy || pending || !target?.owned || target.equipped} onPress={()=>target && void submit(quote(target,'equip'))}/><Button label="Not now" variant="secondary" onPress={close}/></>
      : <><Amount label="Price" value={dialog.q.price}/><Amount label="Your balance" value={dialog.balance}/>
        <Amount label={dialog.view === 'shortfall' ? 'Points needed' : 'After purchase'} value={Math.abs(dialog.balance-dialog.q.price)}/>
        {dialog.view === 'confirm' && <Button label={pending ? 'Confirming…' : 'Buy for ' + points(dialog.q.price)} busy={pending}
          disabled={busy || !data || data.balance !== dialog.balance || !canSend(data,dialog.q)} onPress={()=>void submit(dialog.q)}/>}
        <Button label={dialog.view === 'shortfall' ? 'Got it' : pending ? 'Close' : 'Cancel'} variant="secondary" onPress={()=>{generation.current++;setDialog(null);}}/></>}
    </ProfileDialog>}
  </SafeAreaView>;
}
function Amount({label,value}:{label:string;value:number}) {
  const c=useUiColors();
  return <View style={[s.amount,{borderColor:c.border}]}><Copy tone="muted">{label}</Copy><Copy variant="label">{points(value)}</Copy></View>;
}
const s=StyleSheet.create({
  fill:{flex:1},page:{gap:20,paddingBottom:28},header:{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:16,paddingVertical:10,flexWrap:'wrap'},
  title:{fontSize:26,lineHeight:34,fontWeight:'800',flexGrow:1},wallet:{fontSize:18,lineHeight:26,fontVariant:['tabular-nums']},
  profile:{borderRadius:24},inset:{paddingHorizontal:16},heading:{fontSize:20,lineHeight:28,fontWeight:'800'},section:{gap:10},group:{gap:8},
  statusRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},sound:{minHeight:145,borderRadius:12,alignItems:'center',justifyContent:'center'},
  amount:{borderTopWidth:StyleSheet.hairlineWidth,paddingVertical:10,flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:8},
});
