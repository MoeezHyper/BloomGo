import { Ionicons } from '@expo/vector-icons';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { ZoomIn } from 'react-native-reanimated';
import { Animated, EASE_OUT, Rise } from '@/components/motion';
import { Tap } from '@/components/ui';
import { ROLE_META } from '@/lib/constants';
import type { Role } from '@/lib/types';
import { colors, fonts, radius, space } from '@/theme';

export const SIGN_UP_ROLES: Role[] = ['customer', 'gardener', 'decorator'];

// The tick scales in when a card is chosen (no overshoot).
const checkIn = ZoomIn.duration(200).easing(EASE_OUT);

const DESCRIPTION: Partial<Record<Role, string>> = {
  customer: 'Find flowers for your space, book garden care and send bouquets.',
  gardener: 'Offer garden visits, planting and lawn care to homes nearby.',
  decorator: 'Design ceremonies and fresh-flower decor for events.',
};

export function RoleCard({ role, selected, onPress }: { role: Role; selected: boolean; onPress: () => void }) {
  const m = ROLE_META[role];
  return (
    <Tap
      onPress={onPress}
      scaleTo={0.985}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      // React Native Web does not turn accessibilityState into aria-checked; screen readers need it.
      aria-checked={Platform.OS === 'web' ? selected : undefined}
      accessibilityLabel={`${m.label}. ${DESCRIPTION[role] ?? m.blurb}`}
      style={[styles.card, selected && styles.cardOn]}
    >
      <View style={[styles.icon, selected && styles.iconOn]}>
        <Ionicons name={m.icon} size={20} color={selected ? colors.white : colors.forest} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{m.label}</Text>
        <Text style={styles.desc}>{DESCRIPTION[role] ?? m.blurb}</Text>
      </View>
      <View style={[styles.check, selected && styles.checkOn]}>
        {selected && (
          <Animated.View entering={checkIn}>
            <Ionicons name="checkmark" size={14} color={colors.white} />
          </Animated.View>
        )}
      </View>
    </Tap>
  );
}

export function RolePicker({ value, onChange }: { value: Role; onChange: (r: Role) => void }) {
  return (
    <View style={{ gap: space.md }} accessibilityRole="radiogroup">
      {SIGN_UP_ROLES.map((r, i) => (
        <Rise key={r} index={i} delay={160} distance={8}>
          <RoleCard role={r} selected={r === value} onPress={() => onChange(r)} />
        </Rise>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
  },
  cardOn: { borderColor: colors.forest, backgroundColor: colors.selected },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  iconOn: { backgroundColor: colors.forest },
  title: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.ink },
  desc: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 3 },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' },
  checkOn: { borderColor: colors.forest, backgroundColor: colors.forest },
});
