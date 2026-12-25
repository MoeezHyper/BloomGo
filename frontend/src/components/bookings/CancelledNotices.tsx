import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { T, Tap } from '@/components/ui';
import { Booking, endedNote } from '@/lib/bookings';
import { colors, fonts, radius } from '@/theme';

// Tells a gardener about accepted visits that were called off in the last few days
// (see recentlyCancelled), as they no longer show among the upcoming ones.
export function CancelledNotices({ items, style }: { items: Booking[]; style?: StyleProp<ViewStyle> }) {
  const router = useRouter();
  if (!items.length) return null;
  return (
    <View style={[{ gap: 8 }, style]}>
      {items.slice(0, 3).map((b) => (
        <Tap key={b.id} onPress={() => router.push(`/services/${b.id}`)} scaleTo={0.985} style={styles.row} accessibilityRole="button" accessibilityLabel={`Visit cancelled: ${b.service.name}, ${b.when}`}>
          <Ionicons name="close-circle-outline" size={19} color={colors.danger} style={{ marginTop: 1 }} />
          <View style={{ flex: 1 }}>
            <T variant="label" color={colors.ink} style={{ fontFamily: fonts.semibold }}>{b.service.name}, {b.when}</T>
            <T variant="caption" color={colors.text} style={{ marginTop: 2 }}>{endedNote(b) ?? 'This visit was cancelled.'}</T>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.muted} style={{ alignSelf: 'center' }} />
        </Tap>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.dangerSoft },
});
