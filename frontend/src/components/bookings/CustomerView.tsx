import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { ReactNode, useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, presets, Rise } from '@/components/motion';
import { Button, EmptyState, ErrorState, Img, Loading, SectionHeader, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { heroImage } from '@/lib/api';
import { Booking, Catalog, formatPKR, isActive } from '@/lib/bookings';
import { prefetch } from '@/lib/cache';
import { colors, fonts, radius, space } from '@/theme';
import { BookingCard, cardExit, cardGrid } from './BookingCard';
import { Segmented } from './parts';

// Reloads `reload` whenever the screen regains focus (not on first mount).
export function useRefocus(reload: () => void) {
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) first.current = false;
      else reload();
    }, [reload])
  );
}

export function CustomerView() {
  const router = useRouter();
  const { user } = useAuth();
  const list = useFetch<{ items: Booking[] }>('/bookings');
  const catalog = useFetch<Catalog>('/bookings/services');
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const wide = useWide();
  useRefocus(list.revalidate);

  const items = list.data?.items ?? [];
  const upcoming = items.filter(isActive);
  const past = items.filter((b) => !isActive(b)).reverse();
  const shown = tab === 'upcoming' ? upcoming : past;
  const cityId = (user?.addresses.find((a) => a.isDefault) ?? user?.addresses[0])?.city ?? user?.city ?? 'islamabad';
  // The booking flow opens on the service list (already cached here) and then needs the
  // gardeners for this city: start those as the finger goes down.
  const warmBookingFlow = () => {
    prefetch('/bookings/services');
    prefetch('/bookings/gardeners', { city: cityId });
  };

  return (
    <Page refreshing={list.refreshing} onRefresh={() => { list.refresh(); catalog.refresh(); }}>
      <TopBar />
      <Gutter>
        <T variant="eyebrow">Garden services</T>
        <T variant="display" style={{ marginTop: 6 }}>Your garden visits.</T>
        <T variant="body" color={colors.muted} style={{ marginTop: 6 }}>Trusted gardeners for pruning, planting, lawns and care.</T>

        <Rise delay={60}>
          <Tap onPressIn={warmBookingFlow} onPress={() => router.push('/services/book')} style={styles.hero} scaleTo={0.985} accessibilityRole="button" accessibilityLabel="Book a gardener">
            <Img large src={heroImage('container')} style={StyleSheet.absoluteFill} transition={250} />
            {/* Scrim: dark on the text side, lighter towards the photo. */}
            <LinearGradient colors={['rgba(12,28,18,0.92)', 'rgba(12,28,18,0.72)', 'rgba(12,28,18,0.4)']} locations={[0, 0.55, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>Book a gardener</Text>
              <Text style={styles.heroSub}>Pick a service, a time that suits you and see the price before you confirm.</Text>
              <View style={styles.heroBtn}>
                <T style={{ fontFamily: fonts.semibold, fontSize: 14 }} color={colors.forest}>Start booking</T>
                <Ionicons name="arrow-forward" size={15} color={colors.forest} />
              </View>
            </View>
          </Tap>
        </Rise>

        <Segmented
          style={{ marginTop: 24 }}
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'upcoming', label: 'Upcoming', count: upcoming.length },
            { key: 'past', label: 'Past', count: past.length },
          ]}
        />

        <View style={{ marginTop: 16 }}>
          {list.loading && !list.data ? (
            <Loading variant="cards" count={2} />
          ) : list.error && !list.data ? (
            <ErrorState message={list.error} onRetry={list.refresh} />
          ) : shown.length === 0 ? (
            tab === 'upcoming' ? (
              <EmptyState icon="calendar-clear-outline" title="No upcoming visits" text="Book a gardener and your visit will show up here." action="Book a visit" onAction={() => router.push('/services/book')} />
            ) : (
              <EmptyState icon="time-outline" title="No past visits yet" text="Completed and cancelled visits will be kept here." />
            )
          ) : (
            // Keyed by tab: switching tabs mounts a fresh list that rises in. skipExiting stops the
            // old tab's cards from lingering as fading ghosts over the new list. Within a tab, a
            // booking that moves away (cancelled, completed) still fades out and the rest close the gap.
            <LayoutAnimationConfig key={tab} skipExiting>
              <View style={wide ? cardGrid.grid : { gap: 12 }}>
                {shown.map((b, i) => (
                  <Animated.View key={b.id} exiting={cardExit} layout={presets.layout} style={wide && cardGrid.item}>
                    <Rise index={i} style={wide && { flex: 1 }}>
                      <BookingCard booking={b} who="gardener" fill={wide} />
                    </Rise>
                  </Animated.View>
                ))}
              </View>
            </LayoutAnimationConfig>
          )}
        </View>
      </Gutter>

      {catalog.data && (
        <>
          <Gutter style={{ marginTop: 32 }}>
            <SectionHeader eyebrow="Services" title="What we can help with" />
          </Gutter>
          {/* Wide browser windows show the services as a grid: a sideways strip can't be scrolled
              with a mouse wheel, so the last cards would be out of reach. */}
          <ServiceRow wide={wide}>
            {catalog.data.services.map((s) => (
              <Tap key={s.id} onPressIn={warmBookingFlow} onPress={() => router.push({ pathname: '/services/book', params: { service: s.id } })} style={[styles.service, wide && styles.serviceWide]} scaleTo={0.96}>
                <View style={styles.serviceIcon}>
                  <Ionicons name={s.icon} size={20} color={colors.forest} />
                </View>
                <T variant="bodyStrong" style={{ marginTop: 12 }}>{s.name}</T>
                {/* Price and duration on their own lines, so neither wraps onto a line of its own. */}
                <T variant="caption" style={{ marginTop: 6 }}>
                  <Text style={styles.from}>From {formatPKR(s.basePrice)}</Text>
                </T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                  <Ionicons name="time-outline" size={13} color={colors.muted} />
                  <T variant="caption">{s.durationHours} hrs</T>
                </View>
              </Tap>
            ))}
          </ServiceRow>
          <Gutter style={{ marginTop: 24 }}>
            <Button
              title="Book a visit"
              icon="add"
              onPress={() => {
                warmBookingFlow();
                router.push('/services/book');
              }}
              style={wide && { alignSelf: 'flex-start', paddingHorizontal: 28 }}
            />
          </Gutter>
        </>
      )}
    </Page>
  );
}

function ServiceRow({ wide, children }: { wide: boolean; children: ReactNode }) {
  if (wide) return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: space.gutter }}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 12 }}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hero: { marginTop: 20, padding: 20, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.forest, minHeight: 168, flexDirection: 'row' },
  heroTitle: { fontFamily: fonts.serif, fontSize: 27, lineHeight: 32, color: colors.onDark },
  heroSub: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.onDarkMuted, marginTop: 6, maxWidth: 260 },
  heroBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.white, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill, marginTop: 16 },
  // Four a row: the eight services make two full rows.
  serviceWide: { width: undefined, flexBasis: '23%', flexGrow: 1 },
  service: { width: 172, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  from: { fontFamily: fonts.semibold, color: colors.ink },
  serviceIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
});
