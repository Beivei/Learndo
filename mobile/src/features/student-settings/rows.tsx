import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Copy, useUiColors } from '../../components/ui';

export function Group({title,children}:{title?:string}&PropsWithChildren) {
  const c=useUiColors();
  return <View style={s.group}>{title && <Copy accessibilityRole="header" variant="caption" tone="muted" style={s.label}>{title.toUpperCase()}</Copy>}
    <View style={[s.surface,{backgroundColor:c.surface,borderColor:c.border}]}>{children}</View></View>;
}
export function Row({icon,label,value,detail,onPress,checked,disabled=false,danger=false,divider=false,expanded}:{
  icon:ComponentProps<typeof Ionicons>['name'];label:string;value?:string;detail?:string;onPress?():void;
  checked?:boolean;disabled?:boolean;danger?:boolean;divider?:boolean;expanded?:boolean;
}) {
  const c=useUiColors(), color=danger ? c.error : c.action;
  const content=<><View style={[s.tile,{backgroundColor:danger ? c.urgency.red.background : c.subtle}]}><Ionicons name={icon} size={19} color={color}/></View>
    <View style={s.names}><Copy variant="label" style={danger ? {color} : undefined}>{label}</Copy>{detail && <Copy variant="caption" tone="muted">{detail}</Copy>}</View>
    {value && <Copy variant="caption" tone="muted" style={s.value}>{value}</Copy>}
    {checked!==undefined ? <View pointerEvents="none" importantForAccessibility="no-hide-descendants"><Switch value={checked} disabled={disabled} trackColor={{true:c.primary}}/></View>
      : onPress && <Ionicons name={expanded===undefined ? 'chevron-forward' : expanded ? 'chevron-up' : 'chevron-down'} color={c.muted} size={16}/>}</>;
  const style=[s.row,{borderColor:c.border,borderTopWidth:divider ? StyleSheet.hairlineWidth : 0}];
  if(!onPress) return <View style={style}>{content}</View>;
  return <Pressable accessibilityRole={checked===undefined?'button':'switch'} accessibilityLabel={[label,value,detail].filter(Boolean).join(', ')}
    accessibilityState={{disabled,checked,expanded}} disabled={disabled} onPress={onPress} style={style}>{content}</Pressable>;
}
const s=StyleSheet.create({
  group:{gap:7},label:{fontSize:12,lineHeight:18,fontWeight:'700',letterSpacing:0.8},
  surface:{borderRadius:16,borderWidth:1,overflow:'hidden'},row:{flexDirection:'row',alignItems:'center',minHeight:56,paddingHorizontal:12,paddingVertical:9,gap:10},
  tile:{width:34,height:34,borderRadius:10,alignItems:'center',justifyContent:'center'},names:{flex:1,gap:2},value:{maxWidth:'40%',textAlign:'right'},
});
