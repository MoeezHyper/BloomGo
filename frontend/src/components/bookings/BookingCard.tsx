import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { memo, ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Avatar, Img, T, Tap } from '@/components/ui';
import type { Query } from '@/lib/cache';
import { Booking, dateParts, formatPKR, isActive, relativeDay, warmBooking } from '@/lib/bookings';
import { cityName } from '@/lib/constants';
import { colors, fonts, radius, softShadow } from '@/theme';
import { StatusPill } from './parts';

// One booking in a list. `who` picks whose name is shown (the other party).
// Opens the booking by default; pressing down warms the detail screen's data (see warmBooking).
// Memoised: a background refresh that returns the same booking object doesn't re-render the row.
export const BookingCard = memo(function BookingCard({
  booking: b,
  who,
  onPress,
  footer,
  listQuery,
}: {
  booking: Booking;
  who: 'gardener' | 'customer' | 'both';
  onPress?: () => void;
  footer?: ReactNode;
  // Query of the list this row came from (admin filters), so warmBooking can tell if it's fresh.
  listQuery?: Query;
}) {
  const router = useRouter();
  const p = dateParts(b.date);
  const person = who === 'customer' ? b.customer : b.gardener;
  const place = [b.address.area, cityName(b.address.city)].filter(Boolean).join(', ');
  const active = isActive(b);
  return (
    <Tap
      onPressIn={() => warmBooking(b, listQuery)}
      onPress={onPress ?? (() => router.push(`/services/${b.id}`))}
      scaleTo={0.985}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`${b.service.name}, ${b.when}, ${b.open ? 'open request' : b.status.replace('_', ' ')}, ${formatPKR(b.price.total)}`}
    >
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <View style={[styles.date, !active && { backgroundColor: colors.surfaceAlt }]}>
          <Text style={[styles.dateWeek, !active && { color: colors.muted }]}>{p.weekday}</Text>
          <Text style={[styles.dateDay, !active && { color: colors.text }]}>{p.d}</Text>
          <Text style={[styles.dateWeek, !active && { color: colors.muted }]}>{p.month}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <StatusPill status={b.status} open={b.open} />
            {active && <T variant="caption" color={colors.text} style={{ fontFamily: fonts.medium }}>{relativeDay(b.date)}</T>}
          </View>
          <T variant="subheading" style={{ marginTop: 8 }} numberOfLines={1}>{b.service.name}</T>
          <View style={styles.meta}>
            <Ionicons name="time-outline" size={14} color={colors.muted} />
            <T variant="caption">{b.slotLabel}</T>
            <Text style={styles.dot}>·</Text>
            <T variant="caption" color={colors.ink} style={styles.price}>{formatPKR(b.price.total)}</T>
          </View>
          <View style={styles.meta}>
            <Ionicons name="location-outline" size={14} color={colors.muted} />
            <T variant="caption" numberOfLines={1} style={{ flex: 1 }}>{place}</T>
          </View>
        </View>
        {b.photos[0] && <Img src={b.photos[0]} style={styles.thumb} transition={150} />}
      </View>
      {who === 'both' ? (
        <View style={styles.people}>
          <T variant="caption" numberOfLines={1} style={{ flex: 1 }}>
            <Text style={styles.strong}>{b.customer?.name ?? 'Home owner'}</Text> with <Text style={styles.strong}>{b.gardener?.name ?? 'any gardener'}</Text>
          </T>
          <T variant="caption" style={styles.ref}>{b.ref}</T>
        </View>
      ) : (
        <View style={styles.people}>
          {person ? (
            <>
              <Avatar name={person.name} color={person.avatarColor} size={26} />
              <T variant="label" color={colors.ink} style={{ flex: 1 }} numberOfLines={1}>{person.name}</T>
            </>
          ) : (
            <>
              <View style={styles.anyIcon}>
                <Ionicons name="people-outline" size={14} color={colors.forest} />
              </View>
              <T variant="label" style={{ flex: 1 }}>{who === 'gardener' ? 'Waiting for a gardener to accept' : 'Home owner'}</T>
            </>
          )}
          <Ionicons name="chevron-forward" size={16} color={colors.faint} />
        </View>
      )}
      {footer}
    </Tap>
  );
});

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 16, ...softShadow },
  date: { width: 58, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.sageSoft, alignItems: 'center' },
  dateWeek: { fontFamily: fonts.semibold, fontSize: 12, color: colors.forestSoft, textTransform: 'uppercase', letterSpacing: 0.8 },
  dateDay: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 30, color: colors.forest },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  dot: { color: colors.faint, fontSize: 13 },
  price: { fontFamily: fonts.semibold, fontVariant: ['tabular-nums'] },
  thumb: { width: 54, height: 54, borderRadius: 14, backgroundColor: colors.skeleton },
  people: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
  strong: { fontFamily: fonts.semibold, color: colors.ink },
  ref: { fontFamily: fonts.medium, color: colors.text, fontVariant: ['tabular-nums'] },
  anyIcon: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
});
