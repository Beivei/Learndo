import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Copy, useUiColors } from '../../components/ui';
import { palettes } from '../../theme/palettes';
import type { ServerShopItem } from '../student-features/api';
import { DecoratedName, ProfileAvatar, ProfileBanner } from '../student-profile/appearance';
import { collections, cosmetic, defaultAppearance, previewAppearance } from '../student-profile/catalog';
import { StressObject } from '../student-profile/stress-art';
import { catalog } from './catalog';
import type { ThemeCode } from './catalog';

export function shopSections(items: ServerShopItem[]) {
  const active = items.filter(i => i.isActive);
  const groups = collections.map(name => ({ name, items:active.filter(i => cosmetic(i.code)?.collection === name) })).filter(g => g.items.length);
  return [
    { title:'Themes', groups:[{name:'', items:active.filter(i => i.kind === 'theme' && catalog.some(c => c.code === i.code && c.kind === i.kind))}] },
    { title:'Sounds', groups:[{name:'', items:active.filter(i => i.kind === 'sound' && catalog.some(c => c.code === i.code && c.kind === i.kind))}] },
    { title:'Cosmetics', groups },
    { title:'Stress Break', groups:[{name:'', items:active.filter(i => i.kind === 'stressObject' && cosmetic(i.code)?.kind === i.kind)}] },
  ];
}
export function itemStatus(item: ServerShopItem) {
  if (item.equipped) return 'Equipped';
  if (item.isDefault) return 'Free';
  if (item.owned) return 'Owned';
  return item.price.toLocaleString() + ' pts';
}
export function ProductArt({item, large = false, compact = false}: {item:ServerShopItem; large?:boolean; compact?:boolean}) {
  const colors = useUiColors(), height = large ? 160 : compact ? 72 : 84;
  if (item.kind === 'theme') {
    const p = palettes[item.code as ThemeCode];
    return <View style={[s.art,{height, backgroundColor:p.page, borderColor:p.border,borderWidth:1}]}>
      <View style={{height:'25%',width:'100%',backgroundColor:p.header}} />
      <View style={{flex:1,width:'100%',justifyContent:'center',paddingHorizontal:'9%'}}>
        <View style={{backgroundColor:p.surface,padding:'8%',borderRadius:10}}><View style={{height:large ? 12 : 7,width:'46%',borderRadius:8,backgroundColor:p.accent}} /></View>
      </View></View>;
  }
  const look = previewAppearance(defaultAppearance,item.code);
  return <View style={[s.art,s.center,{minHeight:height,backgroundColor:colors.subtle}]}>
    {item.kind === 'sound' ? null : item.kind === 'banner' ? <View style={{width:'100%'}}><ProfileBanner code={item.code} compact animate={false} height={height}/></View>
      : item.kind === 'profileBall' ? <ProfileAvatar ball={look.profileBall} animate={false} size={56}/>
      : item.kind === 'stressObject' ? <StressObject code={item.code} size={compact ? 68 : 78}/>
      : <DecoratedName name="Your name" appearance={look}/>}
  </View>;
}
export function PlayButton({item,playing,disabled,toggle}: {item:ServerShopItem;playing:boolean;disabled:boolean;toggle():void}) {
  const c = useUiColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={(playing ? 'Stop ' : 'Preview ') + item.name} disabled={disabled} accessibilityState={{disabled}}
    onPress={toggle} style={[s.play,{backgroundColor:c.primary,opacity:disabled ? 0.5 : 1}]}>
    <Ionicons name={playing ? 'stop' : 'play'} color={c.onPrimary} size={22}/>
  </Pressable>;
}
export function ProductShelf({items,vertical,status,open,playing,soundEnabled,toggle}: {
  items:ServerShopItem[];vertical:boolean;status(i:ServerShopItem):string;open(i:ServerShopItem):void;
  playing:string|null;soundEnabled:boolean;toggle(i:ServerShopItem):void;
}) {
  const c = useUiColors(), [viewport,setViewport] = useState(0), [extent,setExtent] = useState(0), [offset,setOffset] = useState(0);
  const cards = items.map(item => {
    const label = status(item);
    return <View key={item.id} style={[s.card,{width:vertical ? '100%' : 156,borderWidth:item.equipped ? 2 : 1,borderColor:item.equipped ? c.action : c.border,backgroundColor:c.surface}]}>
      <Pressable accessibilityRole="button" accessibilityLabel={item.name + ', ' + label + ', product details'} onPress={()=>open(item)} style={[s.body,vertical && s.listBody]}>
        <View style={vertical && s.listArt}><ProductArt item={item} compact={vertical}/></View><View style={s.words}><Copy style={s.name}>{item.name}</Copy>
        <View style={s.status}>{['Equipped','Owned','Unconfirmed'].includes(label) && <Ionicons name={label === 'Unconfirmed' ? 'alert-circle-outline' : 'checkmark'} size={16} color={c.action}/>}
          <Copy variant="caption" style={s.price} tone={item.equipped ? 'action' : 'muted'}>{label}</Copy></View></View>
      </Pressable>
      {item.kind === 'sound' && <View pointerEvents="box-none" style={[s.playPosition,vertical && s.listPlay]}><PlayButton item={item} playing={playing === item.code} disabled={!soundEnabled} toggle={()=>toggle(item)}/></View>}
    </View>;
  });
  if (!items.length) return <Copy tone="muted">No items available right now.</Copy>;
  if (vertical) return <View style={s.column}>{cards}</View>;
  return <View><ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} snapToInterval={166} decelerationRate="fast"
    onLayout={e=>setViewport(e.nativeEvent.layout.width)} onContentSizeChange={w=>setExtent(w)}
    onScroll={e=>setOffset(e.nativeEvent.contentOffset.x)} scrollEventThrottle={48} contentContainerStyle={s.row}>{cards}</ScrollView>
    {extent-offset > viewport+2 && <View pointerEvents="none" style={s.fade}>{[0.12,0.32,0.55,0.78].map(alpha=><View key={alpha} style={{width:8,backgroundColor:c.background,opacity:alpha}}/>)}</View>}
  </View>;
}
const s = StyleSheet.create({
  art:{borderRadius:10,overflow:'hidden'},center:{alignItems:'center',justifyContent:'center'}, card:{borderRadius:14},
  body:{padding:8,gap:5,flexGrow:1},name:{fontSize:15,lineHeight:21,fontWeight:'700'},price:{fontSize:14,lineHeight:20,fontWeight:'600',fontVariant:['tabular-nums']},
  listBody:{flexDirection:'row',alignItems:'center',gap:10},listArt:{width:96},words:{flex:1,gap:4},listPlay:{left:28,top:'50%',marginTop:-28},
  status:{flexDirection:'row',alignItems:'center',gap:4},row:{flexDirection:'row',gap:10,paddingHorizontal:16},column:{gap:10,paddingHorizontal:16},
  play:{width:56,height:56,borderRadius:28,alignItems:'center',justifyContent:'center'},playPosition:{position:'absolute',top:22,alignSelf:'center'},
  fade:{position:'absolute',right:0,top:0,bottom:0,flexDirection:'row'},
});
