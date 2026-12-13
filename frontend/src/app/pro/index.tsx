import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback, useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { Gutter, ListRow, Page } from '@/components/layout';
import { Animated, AnimatedNumber, Crossfade, EASE_OUT, Rise, Skeleton, useReducedMotion } from '@/components/motion';
import { Avatar, Button, Card, ErrorState, Img, Pill, SectionHeader, T, Tap, typeStyles } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { heroImage } from '@/lib/api';
import { prefetch } from '@/lib/cache';
import { cityName, greeting, ROLE_META } from '@/lib/constants';
import type { Recommendations, User } from '@/lib/types';
import { colors, fonts, radius, space } from '@/theme';

function completeness(u: User) {
  const p = u.professional;
  const checks = [!!u.phone, !!p?.skills.length, !!p?.availableDays.length, !!p?.serviceAreas.length, !!p?.bio, !!p?.experienceYears, !!p?.rate, u.addresses.length > 0];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

type Work = { items: { status: string }[]; open?: unknown[]; counts?: Record<string, number> };

// Completed, new and upcoming work from the gardener's bookings or the decorator's requests.
function workSummary(isGardener: boolean, w: Work | null) {
  if (!w) return { done: 0, fresh: 0, upcoming: 0 };
  if (!isGardener) return { done: w.counts?.completed ?? 0, fresh: w.counts?.pending ?? 0, upcoming: w.counts?.accepted ?? 0 };
  const n = (...st: string[]) => w.items.filter((b) => st.includes(b.status)).length;
  return { done: n('completed'), fresh: n('requested') + (w.open?.length ?? 0), upcoming: n('confirmed', 'in_progress') };
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// Profile completeness ring: the arc sweeps in on mount and glides when the value changes.
function Ring({ value }: { value: number }) {
  const size = 84;
  const r = 36;
  const c = 2 * Math.PI * r;
  const reduced = useReducedMotion();
  const p = useSharedValue(reduced ? value : 0);
  useEffect(() => {
    p.value = reduced ? value : withDelay(150, withTiming(value, { duration: 800, easing: EASE_OUT }));
  }, [value, reduced, p]);
  const arc = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - p.value / 100) }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`Profile ${value}% complete`}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={42} cy={42} r={r} stroke="rgba(255,255,255,0.22)" strokeWidth={7} fill="none" />
        <AnimatedCircle
          cx={42}
          cy={42}
          r={r}
          stroke={colors.sage}
          strokeWidth={7}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          animatedProps={arc}
          strokeLinecap="round"
          transform="rotate(-90 42 42)"
        />
      </Svg>
      <AnimatedNumber value={value} format={(n) => `${Math.round(n)}%`} duration={800} style={styles.ringValue} />
    </View>
  );
}

const MiniFlower = memo(function MiniFlower({ f, onOpen }: { f: Recommendations['blooming'][number]; onOpen: (slug: string) => void }) {
  return (
    <Tap onPressIn={() => prefetch(`/flowers/${f.slug}`)} onPress={() => onOpen(f.slug)} style={styles.mini} scaleTo={0.96} accessibilityRole="button" accessibilityLabel={f.name}>
      <Img src={f.image} style={styles.miniImg} />
      <T style={styles.miniName} numberOfLines={1}>{f.name}</T>
      <T variant="caption" numberOfLines={1}>{f.bloomWindow}</T>
    </Tap>
  );
});

export default function ProDashboard() {
  const router = useRouter();
  const { user } = useAuth();
  const rec = useFetch<Recommendations>('/seasonal/recommendations', { city: user?.city });
  const isGardener = user?.role === 'gardener';
  const work = useFetch<Work>(user ? (isGardener ? '/bookings' : '/decor/requests') : null);
  const reloadWork = work.revalidate;
  useFocusEffect(
    useCallback(() => {
      reloadWork();
    }, [reloadWork])
  );
  const openFlower = useCallback((slug: string) => router.push(`/flower/${slug}`), [router]);
  if (!user) return null;
  const p = user.professional;
  const pct = completeness(user);
  const meta = ROLE_META[user.role];
  const jobs = workSummary(isGardener, work.data);
  const workPath = isGardener ? '/services' : '/decor';

  return (
    <Page
      tabBar
      refreshing={rec.refreshing}
      onRefresh={() => {
        rec.refresh();
        work.reload();
      }}
    >
      <Gutter style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 18 }}>
        <View style={{ flex: 1 }}>
          <T variant="eyebrow">{greeting()}</T>
          <T variant="title" style={{ marginTop: 4 }}>{user.name.split(' ')[0]}.</T>
        </View>
        <Tap onPress={() => router.push('/pro/profile')} scaleTo={0.92} accessibilityRole="button" accessibilityLabel="Your profile">
          <Avatar name={user.name} color={user.avatarColor} size={46} />
        </Tap>
      </Gutter>

      <Gutter>
        <Rise>
          <Tap onPress={() => router.push('/settings/professional')} style={styles.hero} scaleTo={0.985} accessibilityRole="button">
            <Img src={heroImage(isGardener ? 'garden' : 'shalimar')} style={StyleSheet.absoluteFill} />
            {/* Scrim: darkest behind the text, still dark enough under the ring for its label. */}
            <LinearGradient colors={['rgba(12,28,18,0.94)', 'rgba(12,28,18,0.78)', 'rgba(12,28,18,0.62)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            <View style={{ flex: 1 }}>
              <Pill label={meta.label} icon={meta.icon} bg={colors.white} fg={colors.forest} />
              <Text style={styles.heroTitle}>{pct === 100 ? 'Your profile shines.' : 'Complete your profile'}</Text>
              <Text style={styles.heroSub}>{pct === 100 ? 'You’re ready for bookings.' : 'Profiles with skills and availability get matched first.'}</Text>
            </View>
            <Ring value={pct} />
          </Tap>
        </Rise>
      </Gutter>

      <Gutter style={styles.stats}>
        {[
          { icon: 'briefcase-outline' as const, value: jobs.done, suffix: '', label: 'Jobs done' },
          { icon: 'star-outline' as const, value: null, suffix: '', label: 'Rating' },
          { icon: 'time-outline' as const, value: p?.experienceYears ?? 0, suffix: ' yrs', label: 'Experience' },
        ].map((s, i) => (
          <Rise key={s.label} index={i + 1} style={{ flex: 1 }}>
            <View style={styles.stat}>
              <Ionicons name={s.icon} size={20} color={colors.forest} />
              {s.value === null ? (
                <Text style={styles.statValue} accessibilityLabel="No rating yet">—</Text>
              ) : (
                <AnimatedNumber value={s.value} format={(n) => `${Math.round(n)}${s.suffix}`} style={styles.statValue} />
              )}
              <T variant="label" color={colors.muted}>{s.label}</T>
            </View>
          </Rise>
        ))}
      </Gutter>

      <Gutter style={{ marginTop: 28 }}>
        <SectionHeader eyebrow="Work" title="Your requests" />
        <Card padded={false}>
          {isGardener ? (
            <ListRow icon="leaf-outline" title="Service bookings" subtitle="Garden visits booked by home owners" onPress={() => router.push('/services')} last />
          ) : (
            <>
              <ListRow icon="sparkles-outline" tint={colors.blush} title="Decor requests" subtitle="Ceremony and event decor" onPress={() => router.push('/decor')} />
              <ListRow icon="gift-outline" tint={colors.goldSoft} title="Bouquet orders" subtitle="Bouquets and gifts to prepare" onPress={() => router.push('/gifts')} last />
            </>
          )}
        </Card>
      </Gutter>

      <Gutter style={{ marginTop: 28 }}>
        <SectionHeader eyebrow="Requests" title="Upcoming jobs" />
        <Card style={{ alignItems: 'center', paddingVertical: 26 }}>
          <View style={styles.emptyIcon}>
            <Ionicons name="calendar-clear-outline" size={26} color={colors.forest} />
          </View>
          {work.loading && !work.data ? (
            <View style={{ alignItems: 'center', gap: 8, marginTop: 14, alignSelf: 'stretch' }}>
              <Skeleton width="60%" height={18} />
              <Skeleton width="80%" height={13} />
            </View>
          ) : (
            <Crossfade contentKey={jobs.fresh + jobs.upcoming > 0 ? 'jobs' : 'none'} style={{ alignItems: 'center', alignSelf: 'stretch' }}>
              {jobs.fresh + jobs.upcoming > 0 ? (
                <>
                  <View style={styles.jobCounts}>
                    <View style={styles.jobCount}>
                      <AnimatedNumber value={jobs.fresh} style={styles.jobValue} />
                      <T variant="label" color={colors.muted}>{jobs.fresh === 1 ? 'New request' : 'New requests'}</T>
                    </View>
                    <View style={styles.jobDivider} />
                    <View style={styles.jobCount}>
                      <AnimatedNumber value={jobs.upcoming} style={styles.jobValue} />
                      <T variant="label" color={colors.muted}>Upcoming</T>
                    </View>
                  </View>
                  <T variant="caption" center style={{ marginTop: 10, paddingHorizontal: 16 }}>
                    {isGardener ? 'Accept garden visits and keep your schedule up to date.' : 'Reply to decor requests with a quote or a polite no.'}
                  </T>
                  <Button title={isGardener ? 'Open schedule' : 'Open requests'} small kind="secondary" iconRight="arrow-forward" onPress={() => router.push(workPath)} style={{ marginTop: 14 }} />
                </>
              ) : (
                <>
                  <T variant="subheading" center style={{ marginTop: 12 }}>No job requests yet</T>
                  <T variant="caption" center style={{ marginTop: 4, paddingHorizontal: 16 }}>
                    When customers book {isGardener ? 'garden visits' : 'event decor'} in your service areas, requests will appear here.
                  </T>
                </>
              )}
            </Crossfade>
          )}
        </Card>
      </Gutter>

      <Gutter style={{ marginTop: 28 }}>
        <SectionHeader eyebrow="Your services" title="At a glance" action="Edit" onAction={() => router.push('/settings/professional')} />
        <Card>
          <T variant="label" color={colors.muted}>Skills</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {p?.skills.length ? p.skills.map((s) => <Pill key={s} label={s} />) : <T variant="caption">No skills added yet</T>}
          </View>
          <T variant="label" color={colors.muted} style={{ marginTop: 16 }}>Availability</T>
          <View style={{ flexDirection: 'row', gap: 5, marginTop: 8 }}>
            {DAYS.map((d) => {
              const on = !!p?.availableDays.includes(d);
              return (
                <View key={d} style={[styles.day, on && styles.dayOn]} accessibilityLabel={`${d}: ${on ? 'available' : 'not available'}`}>
                  <Text style={[styles.dayText, { color: on ? colors.onDark : colors.muted }]}>{d.slice(0, 2)}</Text>
                </View>
              );
            })}
          </View>
          {!!p?.hours && <T variant="caption" style={{ marginTop: 8 }}>{p.hours}</T>}
          <T variant="label" color={colors.muted} style={{ marginTop: 16 }}>Service areas</T>
          <T variant="bodyStrong" style={{ marginTop: 4 }}>{p?.serviceAreas.map(cityName).join(', ') || 'None added yet'}</T>
        </Card>
      </Gutter>

      {rec.error && !rec.data && (
        <Gutter style={{ marginTop: 28 }}>
          <Card>
            <ErrorState message={rec.error} onRetry={rec.refresh} />
          </Card>
        </Gutter>
      )}

      {rec.loading && !rec.data && (
        <>
          <Gutter style={{ marginTop: 28, gap: 8 }}>
            <Skeleton width={120} height={12} />
            <Skeleton width="70%" height={24} />
          </Gutter>
          <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: space.gutter, marginTop: 14 }}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={{ width: 132, gap: 8 }}>
                <Skeleton height={150} radius={radius.lg} />
                <Skeleton width="80%" height={14} />
              </View>
            ))}
          </View>
        </>
      )}

      {rec.data && (
        <>
          <Gutter style={{ marginTop: 28 }}>
            <SectionHeader eyebrow={`In season · ${rec.data.city.name}`} title={isGardener ? 'What clients will plant' : 'Fresh for your next event'} action="Library" onAction={() => router.push('/pro/explore')} />
          </Gutter>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 12 }}>
            {rec.data.blooming.slice(0, 10).map((f, i) => (
              <Rise key={f.slug} index={i} skip={rec.fromCache}>
                <MiniFlower f={f} onOpen={openFlower} />
              </Rise>
            ))}
          </ScrollView>
        </>
      )}

      <Gutter style={{ marginTop: 28 }}>
        <Button title="Open seasonal calendar" kind="secondary" icon="calendar-outline" onPress={() => router.push('/calendar')} />
      </Gutter>
    </Page>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 20, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.forest, minHeight: 170 },
  heroTitle: { fontFamily: fonts.serif, fontSize: 25, lineHeight: 30, color: colors.onDark, marginTop: 12 },
  heroSub: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.onDarkMuted, marginTop: 4 },
  ringValue: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 30, color: colors.onDark },
  stats: { flexDirection: 'row', gap: 10, marginTop: 14 },
  stat: { padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  statValue: { ...typeStyles.heading, fontSize: 27, lineHeight: 33, color: colors.ink, marginTop: 6 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  jobCounts: { flexDirection: 'row', alignItems: 'center', marginTop: 14, gap: 18 },
  jobCount: { alignItems: 'center', minWidth: 96 },
  jobValue: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, color: colors.ink },
  jobDivider: { width: 1, height: 40, backgroundColor: colors.line },
  day: { flex: 1, height: 34, borderRadius: 10, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: colors.forest },
  dayText: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 16 },
  mini: { width: 132 },
  miniImg: { width: 132, height: 150, borderRadius: radius.lg, backgroundColor: colors.surfaceAlt },
  miniName: { fontFamily: fonts.serif, fontSize: 16.5, lineHeight: 21, marginTop: 8, color: colors.ink },
});
