import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Field } from './ui';

export function TimeInput({ label, value, disabled, onChange }: { label: string; value: string; disabled?: boolean; onChange(value: string): void }) {
  const [open, setOpen] = useState(false);
  const [hours = 8, minutes = 0] = value.split(':').map(Number);
  const selected = new Date(2000, 0, 1, hours, minutes);
  return <Field label={label}><View>
    <Button label={value} icon="time-outline" accessibilityLabel={`${label}: ${value}`} variant="secondary" disabled={disabled} onPress={() => setOpen(true)} />
    {open && <DateTimePicker value={selected} mode="time" is24Hour display="default" onChange={(_event, time) => {
      setOpen(false); if (time && !disabled) onChange(`${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`);
    }} />}
  </View></Field>;
}
