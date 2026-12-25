// Frame for the settings forms (personal details, password, address, garden, professional).
// Phones: the fields sit straight on the page, with a full-width save button.
// Desktop browsers: the form sits in a card and the save button is sized to its label at
// the card's bottom right, instead of a bar stretched across the whole content column.
import { ReactNode } from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useWide } from '@/hooks/useWide';
import { colors, fonts, radius, softShadow, space } from '@/theme';

export function SettingsCard({ children, footer, style }: { children: ReactNode; footer?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const wide = useWide();
  return (
    <View style={[wide && styles.card, style]}>
      {children}
      {!!footer && <View style={wide ? styles.footerWide : styles.footer}>{footer}</View>}
    </View>
  );
}

// Style for the main action button inside SettingsCard's footer.
export function useActionStyle(): StyleProp<ViewStyle> {
  return useWide() ? styles.actionWide : null;
}

// Character count under a long text field, e.g. "120 / 400". Turns amber near the limit.
export function CharCount({ value, max }: { value: string; max: number }) {
  const near = value.length >= max * 0.9;
  return (
    <Text style={[styles.count, near && { color: colors.goldText }]} accessibilityLabel={`${value.length} of ${max} characters used`}>
      {value.length} / {max}
    </Text>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.xxxl,
    ...softShadow,
  },
  footer: { marginTop: 26 },
  footerWide: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.xxxl,
    paddingTop: space.xl,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  actionWide: { minWidth: 200 },
  count: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: colors.muted, textAlign: 'right', marginTop: 6, fontVariant: ['tabular-nums'] },
});
