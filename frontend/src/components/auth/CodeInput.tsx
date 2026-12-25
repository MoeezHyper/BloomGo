import { Ionicons } from '@expo/vector-icons';
import { ComponentRef, Ref, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Pop, Rise } from '@/components/motion';
import { T } from '@/components/ui';
import { colors, fonts, space } from '@/theme';

// One-time code as six boxes. A transparent TextInput on top takes the typing,
// so paste and the system's one-time-code autofill keep working.
export function CodeInput({
  value,
  onChange,
  error,
  length = 6,
  label = `${length}-digit code`,
  onSubmitEditing,
  ref,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  length?: number;
  label?: string;
  onSubmitEditing?: () => void;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, length - 1);
  return (
    <View>
      <T variant="label" style={{ marginBottom: space.sm }}>{label}</T>
      <View style={styles.row}>
        {Array.from({ length }, (_, i) => (
          <View key={i} style={[styles.box, !!value[i] && styles.boxFilled, focused && i === active && styles.boxActive, !!error && styles.boxError]}>
            {/* Each digit pops in as it is typed (Pop skips the first render). */}
            <Pop trigger={value[i] ?? ''} scale={1.18}>
              <Text style={styles.digit}>{value[i] ?? ''}</Text>
            </Pop>
          </View>
        ))}
        <TextInput
          ref={ref}
          value={value}
          onChangeText={(v) => onChange(v.replace(/\D/g, '').slice(0, length))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={onSubmitEditing}
          maxLength={length}
          caretHidden
          contextMenuHidden={false}
          accessibilityLabel={label}
          style={styles.hidden}
        />
      </View>
      {!!error && (
        <Rise key={error} distance={4} duration={200} style={styles.error}>
          <Ionicons name="alert-circle" size={15} color={colors.danger} style={{ marginTop: 2 }} />
          <T variant="caption" color={colors.danger} style={{ flex: 1, fontFamily: fonts.medium }} accessibilityLiveRegion="polite">{error}</T>
        </Rise>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm },
  box: { flex: 1, height: 56, borderRadius: 12, borderWidth: 1.2, borderColor: colors.inputBorder, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  boxFilled: { borderColor: colors.forestSoft },
  boxActive: { borderColor: colors.forest, borderWidth: 1.5 },
  boxError: { borderColor: colors.danger },
  digit: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 30, color: colors.ink, fontVariant: ['tabular-nums'] },
  hidden: { ...StyleSheet.absoluteFill, opacity: 0.02, color: 'transparent', fontSize: 1 },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 8 },
});
