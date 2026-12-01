import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useUiColors } from '../../components/ui';
import { verificationDigits } from './code-input-model';

export function SixCodeInput({ id, inputId, boxPrefix, labelId, label, code, disabled, invalid, hint, registration = false, onCode }: {
  id: string; inputId: string; boxPrefix: string; labelId: string; label: string; code: string;
  disabled: boolean; invalid: boolean; hint?: string; registration?: boolean; onCode(value: string): void;
}) {
  const colors = useUiColors(), input = useRef<TextInput>(null), [focused, setFocused] = useState(false);
  const digits = verificationDigits(code);
  return <Pressable testID={id} accessible accessibilityRole="button" accessibilityLabel={label}
    accessibilityHint={hint ? hint + ' Double tap to edit the code.' : 'Double tap to edit the code. Then use the verification button.'}
    accessibilityValue={{ text: digits.length + ' of 6 digits' }} accessibilityState={{ disabled }}
    disabled={disabled} onPress={() => { if (!disabled) input.current?.focus(); }} style={s.entry}>
    <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" style={s.boxes}>
      {Array.from({ length: 6 }, (_, i) => {
        const active = focused && !disabled && i === Math.min(digits.length, 5), edge = disabled ? colors.border : invalid ? colors.error : active ? colors.primary : colors.outline;
        return <View key={i} testID={boxPrefix + i} style={[s.box, { borderRadius: registration ? 14 : 12, borderWidth: registration ? 1 : 1.5, borderColor: edge, backgroundColor: disabled ? colors.subtle : colors.surface }]}>
          <Text allowFontScaling maxFontSizeMultiplier={1.6} style={[s.digit, { color: disabled ? colors.muted : colors.text }]}>{digits[i] ?? ''}</Text>
          {registration && (active || invalid) && <View pointerEvents="none" style={[s.inner, { borderColor: edge }]} />}
          {registration && active && <View pointerEvents="none" style={[s.focus, { borderColor: colors.primary }]} />}
        </View>;
      })}
    </View>
    <TextInput ref={input} testID={inputId} accessible={false} importantForAccessibility="no" accessibilityLabel={label}
      accessibilityLabelledBy={labelId} accessibilityHint={hint} accessibilityValue={{ text: digits.length + ' of 6 digits' }}
      accessibilityState={{ disabled }} value={digits} onChangeText={v => { if (!disabled) onCode(verificationDigits(v)); }}
      editable={!disabled} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode"
      maxLength={6} autoCorrect={false} autoCapitalize="none" spellCheck={false} caretHidden contextMenuHidden={false}
      selectionColor="transparent" cursorColor="transparent" selectionHandleColor="transparent"
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onSubmitEditing={() => { /* Only the explicit Verify / Continue button submits. */ }}
      underlineColorAndroid="transparent" style={s.nativeInput} />
  </Pressable>;
}
const s = StyleSheet.create({
  entry: { marginTop: 8, position: 'relative' }, boxes: { flexDirection: 'row', gap: 8 },
  box: { flex: 1, minWidth: 0, minHeight: 60, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  digit: { fontSize: 24, lineHeight: 32, fontWeight: '700', includeFontPadding: false },
  inner: { position: 'absolute', top: 1, bottom: 1, left: 1, right: 1, borderWidth: 1, borderRadius: 13 },
  focus: { position: 'absolute', top: -4, bottom: -4, left: -4, right: -4, borderWidth: 4, borderRadius: 18, opacity: 0.14 },
  // Compositing hides native glyphs, autofill tint and selection painting, not just text color.
  // Keep the full native hit area for paste/autofill; the visible accessible control focuses it.
  nativeInput: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, opacity: 0, color: 'transparent', backgroundColor: 'transparent', fontSize: 24 },
});

