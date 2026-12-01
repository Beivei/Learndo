import { useRef, useState } from 'react';
import type { ComponentProps, PropsWithChildren } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Copy, IconButton, useUiColors } from '../../components/ui';
import { useAccessibleMotion } from '../student-profile/motion';
import { initialTimetableOffset, timetableBlocks } from './foundation';
import type { ClassRecord, ScheduleDay } from './model';
import { timeLabel, weekdays } from './model';
import { ScheduleFooter, ScheduleHeader, scheduleVisual } from './visual-ui';

export function WeekdaySelector({ day, onChange }: { day: ScheduleDay; onChange(day: ScheduleDay): void }) {
  const colors = useUiColors();
  return <View style={[styles.days, { borderBottomColor: colors.border }]}>{weekdays.map(d => <Pressable key={d.value} accessibilityRole="tab" accessibilityLabel={d.name} accessibilityState={{ selected: day === d.value }} onPress={() => onChange(d.value)} style={[styles.day, { borderBottomColor: day === d.value ? colors.action : 'transparent' }]}><Copy maxFontSizeMultiplier={1.5} style={{ fontSize: 14, lineHeight: 20, fontWeight: day === d.value ? '800' : '500', color: day === d.value ? colors.action : colors.muted, textAlign: 'center' }}>{d.short}</Copy></Pressable>)}</View>;
}
export function meetingLabel(m: ClassRecord, overlap = false) {
  return `${m.courseCode}, ${m.courseName}, ${weekdays.find(d => d.value === m.dayOfWeek)?.name}, ${timeLabel(m.startTime)} to ${timeLabel(m.endTime)}, ${m.room || 'No location'}${overlap ? ', overlapping meeting' : ''}${m.source === 'section' ? ', Class Group meeting' : ''}`;
}
export function ScheduleList({ meetings, onOpen }: { meetings: ClassRecord[]; onOpen(m: ClassRecord): void }) {
  const colors = useUiColors(), blocks = timetableBlocks(meetings);
  return <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
    {blocks.map(({ meeting: m, overlap }) => <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={meetingLabel(m, overlap)} onPress={() => onOpen(m)}
      style={[styles.row, { borderColor: colors.border }]}>
      <Copy tone="action" style={styles.code}>{m.courseCode}</Copy>
      <Copy style={styles.name}>{m.courseName}</Copy>
      <Copy tone="muted" style={scheduleVisual.secondary}>{timeRange(m)} · {m.room || 'No location'}</Copy>
      {overlap && <Copy style={{ color: colors.urgency.yellow.text, fontSize: 13, fontWeight: '600' }}>Overlaps another class</Copy>}
    </Pressable>)}
  </ScrollView>;
}

const timeRange = (m: ClassRecord, separator = '–') => timeLabel(m.startTime) + separator + timeLabel(m.endTime);
const weekday = (m: ClassRecord) => weekdays.find(d => d.value === m.dayOfWeek)?.name;

function TimetableBlockText({ meeting, height, width, overlap, fontScale }: {
  meeting: ClassRecord; height: number; width: number; overlap: boolean; fontScale: number;
}) {
  // Reserve whole line boxes before drawing text. This leaves event heights and lanes on the time axis unchanged.
  const verticalPadding = height < 40 ? 1 : 3;
  const availableHeight = height - 2 * verticalPadding - (overlap ? 2 : 0);
  if (availableHeight < 16) return null;
  const scale = Math.min(fontScale, availableHeight / 16);
  const lineHeight = Math.min(availableHeight, Math.ceil(16 * scale));
  const lines = Math.floor(availableHeight / lineHeight);

  const narrow = width < 170 * scale;
  const font = (size: number) => ({ fontSize: size * scale, lineHeight });
  const textProps = { allowFontScaling: false, ellipsizeMode: 'tail' as const };
  const start = timeLabel(meeting.startTime), end = timeLabel(meeting.endTime);
  // In narrow lanes, show a shared AM/PM suffix once. Keep both suffixes across noon.
  const time = narrow && start.slice(-2) === end.slice(-2) ? start.slice(0, -3) + '–' + end : timeRange(meeting);
  if (lines === 1) {
    // A typical 30-minute overlap has room for two compact lines but little horizontal space.
    if (narrow && availableHeight >= 24) {
      return <>
        <Copy {...textProps} tone="action" numberOfLines={1} style={[styles.cardText, styles.blockCode, styles.compactCode]}>{meeting.courseCode}</Copy>
        <Copy {...textProps} tone="muted" numberOfLines={1} style={[styles.cardText, styles.compactTime]}>{time}</Copy>
      </>;
    }
    return <Copy {...textProps} numberOfLines={1} style={[styles.cardText, styles.shortBlock, font(13)]}>{meeting.courseCode} · {time}</Copy>;
  }

  // Budget a second clock line only when the first is likely too narrow, leaving name lines otherwise.
  const timeLines = narrow && width < time.length * 6.8 * scale && lines >= 4 ? 2 : 1;
  const nameLines = Math.min(2, lines - 1 - timeLines);
  const clockUnits = timeLines === 2 ? Math.max(start.length + 1, end.length) : time.length;
  const clockScale = narrow ? Math.min(scale, Math.max(1, width / (clockUnits * 6.8))) : scale;
  return <>
    <Copy {...textProps} tone="action" numberOfLines={1} style={[styles.cardText, styles.blockCode, font(14)]}>{meeting.courseCode}</Copy>
    {nameLines > 0 && <Copy {...textProps} numberOfLines={nameLines} style={[styles.cardText, styles.blockName, font(13)]}>{meeting.courseName}</Copy>}
    <Copy {...textProps} tone="muted" numberOfLines={timeLines} style={[styles.cardText, { fontSize: 12 * clockScale, lineHeight }]}>
      {timeLines === 2 ? start + '–\n' + end : time}{!narrow && lines >= 3 ? ' · ' + (meeting.room || 'No location') : ''}
    </Copy>
  </>;
}

export function ScheduleTimetable({ meetings, onOpen, initialOffset, onOffset }: {
  meetings: ClassRecord[]; onOpen(m: ClassRecord): void; initialOffset?: number; onOffset(value: number): void;
}) {
  const colors = useUiColors(), scroll = useRef<ScrollView>(null), initialized = useRef(false);
  const { width, fontScale } = useWindowDimensions();
  const [axisWidth, setAxisWidth] = useState(0);
  return <ScrollView ref={scroll} showsVerticalScrollIndicator={false}
    onContentSizeChange={() => {
      if (!initialized.current) {
        initialized.current = true;
        scroll.current?.scrollTo({ y: initialOffset ?? initialTimetableOffset(meetings), animated: false });
      }
    }}
    onScroll={e => { if (initialized.current) onOffset(e.nativeEvent.contentOffset.y); }}
    scrollEventThrottle={16} contentContainerStyle={styles.timetableScroll}>
    <View style={styles.axis} onLayout={event => setAxisWidth(event.nativeEvent.layout.width)}>
      {Array.from({ length: 25 }, (_, hour) => <View key={hour} pointerEvents="none"
        style={[styles.hour, { top: hour * 60, borderColor: colors.border }]}>
        <Copy maxFontSizeMultiplier={1.3} tone="muted" style={styles.hourLabel}>{hour % 12 || 12}{hour % 24 < 12 ? ' AM' : ' PM'}</Copy>
      </View>)}
      {timetableBlocks(meetings).map(({ meeting: m, start, duration, lane, lanes, overlap }) => {
        // Follow the approved minimum without obscuring a touching short class.
        const height = Math.min(duration, Math.max(24, duration - 2));
        const accent = overlap ? colors.urgency.yellow.text : colors.action;
        const laneWidth = (axisWidth || Math.max(1, width - 88)) / lanes;
        return <View key={m.id} style={{ position: 'absolute', top: start, height, left: `${100 * lane / lanes}%`, width: `${100 / lanes}%`, paddingRight: lanes > 1 ? 3 : 0 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={meetingLabel(m, overlap)} onPress={() => onOpen(m)}
            style={[styles.block, {
              backgroundColor: colors.subtle, borderColor: accent, borderWidth: overlap ? 1 : 0, borderLeftWidth: 3,
              paddingHorizontal: lanes > 1 ? 4 : 8, paddingVertical: height < 40 ? 1 : 3,
            }]}>
            <TimetableBlockText meeting={m} height={height} width={laneWidth - (lanes > 1 ? 15 : 19)} overlap={overlap} fontScale={fontScale} />
          </Pressable>
        </View>;
      })}
    </View>
  </ScrollView>;
}

export function ScheduleDetails({ meeting, others, onClose, onOpen, onEdit, onManage, disabled, children }: PropsWithChildren<{
  meeting: ClassRecord; others: readonly ClassRecord[]; onClose(): void; onOpen(meeting: ClassRecord): void;
  onEdit(): void; onManage(): void; disabled?: boolean;
}>) {
  const colors = useUiColors(), { reduced } = useAccessibleMotion();
  const rows: [ComponentProps<typeof Ionicons>['name'], string, string][] = [
    ['person-outline', 'Professor', meeting.professorName || 'Not provided'],
    ['calendar-outline', 'Day', weekday(meeting) ?? 'Not provided'],
    ['time-outline', 'Time', timeRange(meeting, ' to ')],
    ['location-outline', 'Location', meeting.room || 'Not provided'],
  ];
  const group = meeting.source === 'section';
  return <Modal visible animationType={reduced ? 'none' : 'slide'} onRequestClose={onClose}>
    <SafeAreaView style={[scheduleVisual.page, { backgroundColor: colors.background }]}>
      <ScheduleHeader title="Class details" onBack={onClose}
        action={!group && <IconButton icon="ellipsis-vertical" label="More actions" disabled={disabled} onPress={onManage} />} />
      <ScrollView key={meeting.id} showsVerticalScrollIndicator={false} contentContainerStyle={styles.detailBody}>
        <Copy tone="action" style={styles.detailCode}>{meeting.courseCode}</Copy>
        <Copy accessibilityRole="header" style={[scheduleVisual.heading, styles.detailName]}>{meeting.courseName}</Copy>
        {rows.map(([icon, name, value]) => <View key={name} style={[styles.infoRow, { borderColor: colors.border }]}>
          <Ionicons name={icon} size={20} color={colors.action} style={styles.infoIcon} />
          <View style={styles.grow}><Copy tone="muted" style={scheduleVisual.secondary}>{name}</Copy><Copy style={styles.name}>{value}</Copy></View>
        </View>)}
        {!!others.length && <>
          <Copy accessibilityRole="header" style={styles.otherTitle}>Other weekly meetings</Copy>
          {others.map(m => <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={meetingLabel(m)} onPress={() => onOpen(m)}
            style={[styles.row, { borderColor: colors.border }]}>
            <Copy style={styles.name}>{weekday(m)}, {timeRange(m, ' to ')}</Copy>
            <Copy tone="muted" style={scheduleVisual.secondary}>{m.room || 'No location'}</Copy>
          </Pressable>)}
        </>}
      </ScrollView>
      {!group && <ScheduleFooter divided={false}><Button label="Edit class" disabled={disabled}
        onPress={onEdit} style={scheduleVisual.primary} /></ScheduleFooter>}
    </SafeAreaView>
    {children}
  </Modal>;
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  days: { flexDirection: 'row', paddingHorizontal: 12, borderBottomWidth: 1 },
  day: { flex: 1, minWidth: 0, minHeight: 44, borderBottomWidth: 3, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  list: { paddingHorizontal: 20, paddingBottom: 96 },
  row: { paddingVertical: 12, borderBottomWidth: 1, minHeight: 44 },
  code: { fontSize: 14, lineHeight: 17, fontWeight: '700' },
  name: { fontSize: 16, lineHeight: 20, fontWeight: '600' },
  timetableScroll: { paddingTop: 12, paddingBottom: 96, paddingHorizontal: 20 },
  axis: { height: 1440, marginLeft: 48 },
  hour: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1 },
  hourLabel: { position: 'absolute', left: -48, top: -9, width: 46, fontSize: 12, lineHeight: 16 },
  block: { flex: 1, overflow: 'hidden', borderRadius: 4, justifyContent: 'center' },
  cardText: { includeFontPadding: false, flexShrink: 0 },
  shortBlock: { fontWeight: '700' },
  blockCode: { fontWeight: '700' },
  blockName: { fontWeight: '600' },
  compactCode: { fontSize: 12, lineHeight: 12 },
  compactTime: { fontSize: 11, lineHeight: 12 },
  detailBody: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16 },
  detailCode: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  detailName: { marginBottom: 12 },
  infoRow: { flexDirection: 'row', gap: 14, alignItems: 'flex-start', paddingVertical: 12, borderTopWidth: 1 },
  infoIcon: { marginTop: 2 },
  otherTitle: { marginTop: 20, marginBottom: 4, fontSize: 15, lineHeight: 20, fontWeight: '700' },
});
