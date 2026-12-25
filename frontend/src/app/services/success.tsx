import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { InfoRow } from '@/components/bookings/parts';
import { Gutter, Page } from '@/components/layout';
import { Animated, EASE_OUT, Rise, useReducedMotion } from '@/components/motion';
import { Button, Card, ErrorState, Loading, T } from '@/components/ui';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { Booking, formatPKR, SIZE_LABEL } from '@/lib/bookings';
import { cityName } from '@/lib/constants';
import { colors } from '@/theme';

// Badge settles in, the tick lands with a small overshoot, and one soft ring ripples out.
// All ease-out timing (no springs); skipped when reduce-motion is on.
function SuccessBadge() {
  const reduced = useReducedMotion();
  const badge = useSharedValue(reduced ? 1 : 0);
  const tick = useSharedValue(reduced ? 1 : 0);
  const ring = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    // Browsers block vibration without a fresh tap (e.g. after a reload) and log an error, so phones only.
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (reduced) return;
    badge.value = withTiming(1, { duration: 420, easing: EASE_OUT });
    tick.value = withDelay(200, withSequence(withTiming(1.14, { duration: 200, easing: EASE_OUT }), withTiming(1, { duration: 160, easing: EASE_OUT })));
    ring.value = withDelay(260, withTiming(1, { duration: 900, easing: EASE_OUT }));
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const badgeStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, badge.value * 1.6), transform: [{ scale: 0.6 + 0.4 * badge.value }] }));
  const tickStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, tick.value * 2), transform: [{ scale: tick.value }, { rotate: `${(1 - Math.min(1, tick.value)) * -20}deg` }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: reduced ? 0 : 0.45 * (1 - ring.value), transform: [{ scale: 1 + ring.value * 0.7 }] }));
  return (
    <View style={styles.badgeWrap} accessible accessibilityLabel="Booking request sent">
      <Animated.View style={[styles.ring, ringStyle]} />
      <Animated.View style={[styles.badge, badgeStyle]}>
        <Animated.View style={tickStyle}>
          <Ionicons name="checkmark" size={48} color={colors.onDark} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

export default function BookingSuccess() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, error, errorStatus, loading, refresh } = useFetch<{ booking: Booking }>(id ? `/bookings/${id}` : null);
  const b = data?.booking;
  // Desktop: a centred receipt-width column rather than buttons stretched across the page.
  const wide = useWide();
  const column = wide ? { width: '100%' as const, maxWidth: 560, alignSelf: 'center' as const } : null;

  return (
    <Page contentStyle={{ paddingTop: 64 }}>
      <Gutter style={{ alignItems: 'center' }}>
        <SuccessBadge />
        <Rise delay={240} style={{ alignItems: 'center' }}>
          <T variant="eyebrow" style={{ marginTop: 26 }}>Request sent</T>
          <T variant="title" center style={{ marginTop: 8 }}>Your visit request is in.</T>
        </Rise>
        <Rise delay={320}>
          <T variant="body" center color={colors.text} style={{ marginTop: 10, paddingHorizontal: 10 }}>
            {!b
              ? 'You’ll see the status change in your garden visits.'
              : b.gardener
                ? `${b.gardener.name} will confirm shortly. You’ll see the status change in your garden visits.`
                : `We’ve shared your request with gardeners in ${cityName(b.city)}. The first to accept will be assigned.`}
          </T>
        </Rise>
      </Gutter>
      <Gutter style={[{ marginTop: 26 }, column]}>
        {loading && !b ? (
          <Loading variant="rows" count={4} />
        ) : !b ? (
          <ErrorState message={error ?? 'We couldn’t load the booking.'} status={errorStatus} thing="booking" onRetry={refresh} />
        ) : (
          <Rise delay={400}>
            <Card padded={false}>
              <View style={{ paddingHorizontal: 16 }}>
                <InfoRow icon={b.service.icon} label="Service" value={b.service.name} sub={`${SIZE_LABEL[b.size]} space`} />
                <InfoRow icon="calendar-outline" label="When" value={b.when} sub={b.slotLabel} />
                <InfoRow icon="location-outline" label="Address" value={[b.address.line1, b.address.area].filter(Boolean).join(', ')} sub={cityName(b.address.city)} />
                <InfoRow icon="receipt-outline" label="Estimated total" value={formatPKR(b.price.total)} sub={`Reference ${b.ref}`} last />
              </View>
            </Card>
          </Rise>
        )}
        <Rise delay={480}>
          <Button title="View booking" icon="document-text-outline" onPress={() => (b ? router.replace(`/services/${b.id}`) : router.replace('/services'))} style={{ marginTop: 24 }} />
          <Button title="Back to garden visits" kind="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/services'))} style={{ marginTop: 6 }} />
        </Rise>
      </Gutter>
    </Page>
  );
}

const styles = StyleSheet.create({
  badgeWrap: { width: 132, height: 132, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 104, height: 104, borderRadius: 52, borderWidth: 3, borderColor: colors.forestSoft },
  badge: { width: 104, height: 104, borderRadius: 52, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center', borderWidth: 8, borderColor: colors.sage },
});
