import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { memo, ReactNode, useCallback, useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { Gutter, ListRow, Page } from '@/components/layout';
import { Animated, AnimatedNumber, EASE_OUT, Rise, Skeleton, useReducedMotion } from '@/components/motion';
import { Avatar, Card, EmptyState, ErrorState, Img, Pill, SectionHeader, T, Tap, typeStyles } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { heroImage } from '@/lib/api';
import { CancelledNotices } from '@/components/bookings/CancelledNotices';
import { Booking, dateParts, formatPKR, recentlyCancelled, relativeDay, STATUS_META as BOOKING_STATUS } from '@/lib/bookings';
import { prefetch } from '@/lib/cache';
import { cityName, greeting, ROLE_META } from '@/lib/constants';
import { DecorRequest, relativeDay as decorRelativeDay, STATUS_META as DECOR_STATUS } from '@/lib/decor';
import { type GiftOrder, type OrderCounts, STATUS_META as GIFT_STATUS } from '@/lib/gifts';
import type { Recommendations, User } from '@/lib/types';
import { colors, fonts, radius, softShadow, space } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

// How much of the professional form is filled in, and what is still empty. Only fields on that
// form count, since "Finish profile" opens it. Years of experience may truly be 0, so it isn't one.
function completeness(u: User) {
  const p = u.professional;
  const fields: [string, boolean][] = [
    ['skills', !!p?.skills.length],
    ['available days', !!p?.availableDays.length],
    // Empty hours mean "any time" for a gardener.
    ...(u.role === 'decorator' ? [['working hours', !!p?.hours] as [string, boolean]] : []),
    [u.role === 'gardener' ? 'hourly rate' : 'starting price', !!p?.rate],
    ['service areas', !!p?.serviceAreas.length],
    ['about you', !!p?.bio],
  ];
  const missing = fields.filter(([, done]) => !done).map(([name]) => name);
  return { pct: Math.round(((fields.length - missing.length) / fields.length) * 100), missing };
}

// The gardener's bookings (GET /bookings) or the decorator's requests (GET /decor/requests).
type Work = { items: (Booking | DecorRequest)[]; open?: Booking[]; counts?: Record<string, number> };

// One job in the "Next up" list, the same shape for garden visits and decor requests.
type Job = { id: string; date: string; when: string; title: string; sub: string; status: { label: string; icon: IconName; bg: string; fg: string }; href: string; sortKey: string };

// The decorator's open bouquet orders (GET /gifts/orders). Delivery days are Pakistan time.
type Orders = { items: GiftOrder[]; counts: OrderCounts };
const OPEN_ORDERS = { status: 'placed,preparing,out_for_delivery' };
const WINDOW_NAME = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' };
const WINDOW_START = { morning: '09', afternoon: '13', evening: '17' };

function orderJobs(o: Orders | null) {
  return (o?.items ?? []).map<Job>((g) => {
    const m = GIFT_STATUS[g.status];
    return {
      id: g.id,
      date: g.delivery.date,
      when: relativeDay(g.delivery.date),
      title: g.title,
      sub: ['Bouquet', WINDOW_NAME[g.delivery.window], g.address.area || g.address.cityName].filter(Boolean).join(' · '),
      status: { label: m.label, icon: m.icon, bg: m.bg, fg: m.fg },
      href: `/gifts/order/${g.id}`,
      sortKey: new Date(`${g.delivery.date}T${WINDOW_START[g.delivery.window] ?? '09'}:00:00+05:00`).toISOString(),
    };
  });
}

// New, upcoming and completed work, plus the next few jobs, for either role.
function workSummary(isGardener: boolean, w: Work | null, orders: Orders | null) {
  if (!w) return { fresh: 0, upcoming: 0, done: 0, next: [] as Job[] };
  if (isGardener) {
    const mine = w.items as Booking[];
    const n = (...st: string[]) => mine.filter((b) => st.includes(b.status)).length;
    const live = [...(w.open ?? []), ...mine.filter((b) => ['requested', 'confirmed', 'in_progress'].includes(b.status))];
    const next = live
      .map<Job>((b) => {
        const m = BOOKING_STATUS[b.status];
        return {
          id: b.id,
          date: b.date,
          when: relativeDay(b.date),
          title: b.service.name,
          sub: [b.slotLabel, b.customer?.name ?? (b.open ? 'Open request' : ''), b.address.area || cityName(b.address.city)].filter(Boolean).join(' · '),
          status: b.open ? { label: 'Open request', icon: 'people-outline', bg: m.bg, fg: m.fg } : { label: m.label, icon: m.icon, bg: m.bg, fg: m.fg },
          href: `/services/${b.id}`,
          sortKey: b.startAt,
        };
      })
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    return { fresh: n('requested') + (w.open?.length ?? 0), upcoming: n('confirmed', 'in_progress'), done: n('completed'), next };
  }
  const reqs = (w.items as DecorRequest[]).filter((r) => r.plan && ['pending', 'accepted'].includes(r.status));
  const decorJobs = reqs.map<Job>((r) => {
      const m = DECOR_STATUS[r.status];
      // Event dates are stored as times; the tile shows the local calendar day.
      const d = new Date(r.plan!.date);
      return {
        id: r.id,
        date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
        when: decorRelativeDay(d),
        title: r.plan!.title || r.plan!.eventLabel,
        sub: [r.plan!.eventLabel, r.customer?.name, r.plan!.guests ? `${r.plan!.guests} guests` : null].filter(Boolean).join(' · '),
        status: { label: m.label, icon: m.icon, bg: m.bg, fg: m.fg },
        href: `/decor/request/${r.id}`,
        sortKey: d.toISOString(),
      };
  });
  const next = [...decorJobs, ...orderJobs(orders)].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const o = orders?.counts;
  return {
    fresh: (w.counts?.pending ?? 0) + (o?.placed ?? 0),
    upcoming: (w.counts?.accepted ?? 0) + (o?.preparing ?? 0) + (o?.out_for_delivery ?? 0),
    done: (w.counts?.completed ?? 0) + (o?.delivered ?? 0),
    next,
  };
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const NEXT_COUNT = 3;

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

const MiniFlower = memo(function MiniFlower({ f, onOpen, fill }: { f: Recommendations['blooming'][number]; onOpen: (slug: string) => void; fill?: boolean }) {
  return (
    <Tap onPressIn={() => prefetch(`/flowers/${f.slug}`)} onPress={() => onOpen(f.slug)} style={fill ? { flex: 1, minWidth: 0 } : styles.mini} scaleTo={0.96} accessibilityRole="button" accessibilityLabel={f.name}>
      <Img src={f.image} style={[styles.miniImg, fill && { width: '100%' }]} />
      <T style={styles.miniName} numberOfLines={1}>{f.name}</T>
      <T variant="caption" numberOfLines={1}>{f.bloomWindow}</T>
    </Tap>
  );
});

// One upcoming job: date tile, title, details and status. Opens the booking or request.
const JobRow = memo(function JobRow({ job, last, onOpen }: { job: Job; last: boolean; onOpen: (href: string) => void }) {
  const p = dateParts(job.date);
  const when = job.when;
  return (
    <Tap onPress={() => onOpen(job.href)} hover="row" scaleTo={0.985} style={[styles.job, !last && styles.jobBorder]} accessibilityRole="button" accessibilityLabel={`${job.title}, ${job.status.label}, ${when}`}>
      <View style={styles.jobDate}>
        <Text style={styles.jobWeek}>{p.weekday}</Text>
        <Text style={styles.jobDay}>{p.d}</Text>
        <Text style={styles.jobWeek}>{p.month}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <View style={[styles.pill, { backgroundColor: job.status.bg }]}>
            <Ionicons name={job.status.icon} size={12} color={job.status.fg} />
            <Text style={[styles.pillText, { color: job.status.fg }]}>{job.status.label}</Text>
          </View>
          <T variant="caption" color={colors.text} style={{ fontFamily: fonts.medium }}>{when}</T>
        </View>
        <T variant="subheading" numberOfLines={1} style={{ marginTop: 6 }}>{job.title}</T>
        <T variant="caption" numberOfLines={1} style={{ marginTop: 2 }}>{job.sub}</T>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Tap>
  );
});

function Stat({ icon, value, label, format, tint }: { icon: IconName; value: number; label: string; format?: (n: number) => string; tint?: string }) {
  return (
    <View style={styles.stat}>
      <View style={[styles.statIcon, tint ? { backgroundColor: tint } : null]}>
        <Ionicons name={icon} size={17} color={colors.forest} />
      </View>
      <AnimatedNumber value={value} format={format ?? ((n) => `${Math.round(n)}`)} style={styles.statValue} accessibilityLabel={`${format ? format(value) : value} ${label}`} />
      <T variant="label" color={colors.muted} numberOfLines={1}>{label}</T>
    </View>
  );
}

export default function ProDashboard() {
  const router = useRouter();
  const { user } = useAuth();
  const wide = useWide();
  const rec = useFetch<Recommendations>('/seasonal/recommendations', { city: user?.city });
  const isGardener = user?.role === 'gardener';
  const work = useFetch<Work>(user ? (isGardener ? '/bookings' : '/decor/requests') : null);
  const orders = useFetch<Orders>(user?.role === 'decorator' ? '/gifts/orders' : null, OPEN_ORDERS);
  const reloadWork = work.revalidate;
  const reloadOrders = orders.revalidate;
  useFocusEffect(
    useCallback(() => {
      reloadWork();
      reloadOrders();
    }, [reloadWork, reloadOrders])
  );
  const openFlower = useCallback((slug: string) => router.push(`/flower/${slug}`), [router]);
  const openJob = useCallback((href: string) => router.push(href as any), [router]);
  if (!user) return null;
  const p = user.professional;
  const { pct, missing } = completeness(user);
  const meta = ROLE_META[user.role];
  const jobs = workSummary(isGardener, work.data, orders.data);
  const sectionOf = (j?: Job) => (isGardener ? '/services' : j?.href.startsWith('/gifts') ? '/gifts' : '/decor');
  // "See all" opens the section of the first job, "more" the one with the next job not shown here.
  const allPath = sectionOf(jobs.next[0]);
  const morePath = sectionOf(jobs.next[NEXT_COUNT]);
  const calledOff = isGardener ? recentlyCancelled((work.data?.items as Booking[] | undefined) ?? []) : [];
  const earned = isGardener ? (work.data?.items as Booking[] | undefined)?.filter((b) => b.status === 'completed').reduce((s, b) => s + b.price.total, 0) ?? 0 : 0;

  const stats = [
    { icon: 'mail-unread-outline' as const, value: jobs.fresh, label: jobs.fresh === 1 ? 'New request' : 'New requests', tint: colors.goldSoft },
    { icon: 'calendar-outline' as const, value: jobs.upcoming, label: isGardener ? 'Upcoming visits' : 'In progress' },
    { icon: 'ribbon-outline' as const, value: jobs.done, label: 'Jobs done' },
    isGardener && earned > 0
      ? { icon: 'cash-outline' as const, value: earned, label: 'Earned', format: (n: number) => formatPKR(Math.round(n)) }
      : { icon: 'time-outline' as const, value: p?.experienceYears ?? 0, label: 'Experience', format: (n: number) => `${Math.round(n)} yrs` },
  ];

  const nextUp = (
    <View>
      <SectionHeader eyebrow="Your work" title="Next up" action={jobs.next.length ? 'See all' : undefined} onAction={() => router.push(allPath)} />
      <CancelledNotices items={calledOff} style={{ marginBottom: 12 }} />
      <Card padded={false}>
        {work.loading && !work.data ? (
          <View style={{ padding: 16, gap: 16 }}>
            {[0, 1].map((i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                <Skeleton width={54} height={64} radius={radius.md} />
                <View style={{ flex: 1, gap: 8 }}>
                  <Skeleton width="40%" height={14} />
                  <Skeleton width="75%" height={16} />
                </View>
              </View>
            ))}
          </View>
        ) : work.error && !work.data ? (
          <ErrorState message={work.error} onRetry={work.refresh} />
        ) : jobs.next.length === 0 ? (
          <EmptyState
            icon="calendar-clear-outline"
            title="Nothing booked yet"
            text={isGardener ? 'When home owners book garden visits in your service areas, they will appear here.' : 'Decor plans to quote and bouquet orders to prepare will appear here.'}
            action={pct < 100 ? 'Finish your profile' : 'Update availability'}
            onAction={() => router.push('/settings/professional')}
          />
        ) : (
          <>
            {jobs.next.slice(0, NEXT_COUNT).map((j, i, arr) => (
              <Rise key={j.id} index={i} skip={work.fromCache}>
                <JobRow job={j} last={i === arr.length - 1 && jobs.next.length <= NEXT_COUNT} onOpen={openJob} />
              </Rise>
            ))}
            {jobs.next.length > NEXT_COUNT && (
              <Tap onPress={() => router.push(morePath)} hover="row" style={styles.more} accessibilityRole="button">
                <T variant="label" color={colors.forest} style={{ fontFamily: fonts.semibold }}>
                  {jobs.next.length - NEXT_COUNT} more {isGardener ? 'in your schedule' : 'coming up'}
                </T>
                <Ionicons name="arrow-forward" size={15} color={colors.forest} />
              </Tap>
            )}
          </>
        )}
      </Card>
    </View>
  );

  const newDecor = work.data?.counts?.pending ?? 0;
  const newOrders = orders.data?.counts.placed ?? 0;
  const links: { icon: IconName; tint: string; title: string; subtitle: string; href: string; fresh?: number }[] = isGardener
    ? [
        { icon: 'leaf-outline', tint: colors.sageSoft, title: 'Garden visits', subtitle: 'Requests and upcoming visits', href: '/services' },
        { icon: 'calendar-outline', tint: colors.goldSoft, title: 'Planting calendar', subtitle: 'What to plant this month', href: '/calendar' },
        { icon: 'person-outline', tint: colors.blush, title: 'Professional profile', subtitle: 'Skills, days, areas and rate', href: '/settings/professional' },
      ]
    : [
        { icon: 'sparkles-outline', tint: colors.blush, title: 'Decor requests', subtitle: 'Event decor to quote', href: '/decor', fresh: newDecor },
        { icon: 'gift-outline', tint: colors.goldSoft, title: 'Bouquet orders', subtitle: 'Bouquets and gifts to prepare', href: '/gifts', fresh: newOrders },
        { icon: 'calendar-outline', tint: colors.sageSoft, title: 'Planting calendar', subtitle: 'Flowers in season for events', href: '/calendar' },
      ];
  // Desktop: a row of tiles across the column. Phones: a list card.
  const shortcuts = (
    <View>
      <SectionHeader eyebrow="Shortcuts" title={isGardener ? 'Your work' : 'Your requests'} />
      {wide ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {links.map((l) => (
            <Tap key={l.href} onPress={() => router.push(l.href as any)} hover="lift" scaleTo={0.98} style={styles.tile} accessibilityRole="button" accessibilityLabel={`${l.title}, ${l.subtitle}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={[styles.tileIcon, { backgroundColor: l.tint }]}>
                  <Ionicons name={l.icon} size={19} color={colors.forest} />
                </View>
                {!!l.fresh && <Pill label={`${l.fresh} new`} bg={colors.goldSoft} fg={colors.goldText} />}
              </View>
              <T variant="subheading" style={{ marginTop: 12 }}>{l.title}</T>
              <T variant="caption" style={{ marginTop: 2 }}>{l.subtitle}</T>
            </Tap>
          ))}
        </View>
      ) : (
        <Card padded={false}>
          {links.map((l, i) => (
            <ListRow key={l.href} icon={l.icon} tint={l.tint} title={l.title} subtitle={l.subtitle} right={l.fresh ? <Pill label={`${l.fresh} new`} bg={colors.goldSoft} fg={colors.goldText} style={{ alignSelf: 'center' }} /> : undefined} onPress={() => router.push(l.href as any)} last={i === links.length - 1} />
          ))}
        </Card>
      )}
    </View>
  );

  const glance = (
    <View>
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
        {/* With no days chosen, the booking screens treat every day as a working day. */}
        {!p?.availableDays.length ? (
          <T variant="caption" style={{ marginTop: 8 }}>No working days set yet, so you can be booked on any day.</T>
        ) : (
          !!p?.hours && <T variant="caption" style={{ marginTop: 8 }}>{p.hours}</T>
        )}
        <View style={styles.glanceRow}>
          <View style={{ flex: 1 }}>
            <T variant="label" color={colors.muted}>Service areas</T>
            <T variant="bodyStrong" style={{ marginTop: 4 }}>{p?.serviceAreas.map(cityName).join(', ') || 'None added yet'}</T>
          </View>
          <View>
            <T variant="label" color={colors.muted}>Rate</T>
            <T variant="bodyStrong" style={{ marginTop: 4 }}>{p?.rate ? `${formatPKR(p.rate)}${isGardener ? '/hr' : ''}` : 'Not set'}</T>
          </View>
        </View>
      </Card>
    </View>
  );

  return (
    <Page
      tabBar
      refreshing={rec.refreshing}
      onRefresh={() => {
        rec.refresh();
        work.reload();
        orders.reload();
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
          <Tap onPress={() => router.push('/settings/professional')} style={styles.hero} scaleTo={0.985} accessibilityRole="button" accessibilityLabel={pct === 100 ? 'Edit your professional profile' : `Complete your profile, ${pct}% done`}>
            <Img large src={heroImage(isGardener ? 'garden' : 'shalimar')} style={StyleSheet.absoluteFill} />
            {/* Scrim: darkest behind the text, still dark enough under the ring for its label. */}
            <LinearGradient colors={['rgba(12,28,18,0.94)', 'rgba(12,28,18,0.78)', 'rgba(12,28,18,0.62)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            <View style={{ flex: 1 }}>
              <Pill label={meta.label} icon={meta.icon} bg={colors.white} fg={colors.forest} />
              <Text style={styles.heroTitle}>{pct === 100 ? 'Your profile shines.' : 'Complete your profile'}</Text>
              <Text style={styles.heroSub}>{pct === 100 ? 'You’re ready for bookings.' : `Still to add: ${missing.length > 3 ? `${missing.slice(0, 2).join(', ')} and ${missing.length - 2} more` : missing.join(', ')}.`}</Text>
              <View style={styles.heroBtn}>
                <T style={{ fontFamily: fonts.semibold, fontSize: 13.5 }} color={colors.forest}>{pct === 100 ? 'Edit profile' : 'Finish profile'}</T>
                <Ionicons name="arrow-forward" size={14} color={colors.forest} />
              </View>
            </View>
            <Ring value={pct} />
          </Tap>
        </Rise>
      </Gutter>

      {/* Four tiles in a row on desktop, two by two on phones. */}
      <Gutter style={styles.stats}>
        {stats.map((s, i) => (
          <Rise key={s.label} index={i + 1} style={wide ? { flex: 1 } : styles.statHalf}>
            <Stat {...s} />
          </Rise>
        ))}
      </Gutter>

      {wide ? (
        <>
          <Gutter style={{ flexDirection: 'row', gap: 16, marginTop: 28, alignItems: 'flex-start' }}>
            <View style={{ flex: 1.3, minWidth: 0 }}>{nextUp}</View>
            <View style={{ flex: 1, minWidth: 0 }}>{glance}</View>
          </Gutter>
          <Gutter style={{ marginTop: 28 }}>{shortcuts}</Gutter>
        </>
      ) : (
        <>
          <Gutter style={{ marginTop: 28 }}>{nextUp}</Gutter>
          <Gutter style={{ marginTop: 28 }}>{glance}</Gutter>
          <Gutter style={{ marginTop: 28 }}>{shortcuts}</Gutter>
        </>
      )}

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
          <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: space.gutter, marginTop: 14, overflow: 'hidden' }}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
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
          {/* Desktop: one row of six that fits the column (a sideways strip can't be scrolled with a
              mouse wheel). Phones: a swipeable strip. */}
          <FlowerRow wide={wide}>
            {rec.data.blooming.slice(0, wide ? 6 : 10).map((f, i) => (
              <Rise key={f.slug} index={i} skip={rec.fromCache} style={wide ? { flex: 1, minWidth: 0 } : undefined}>
                <MiniFlower f={f} onOpen={openFlower} fill={wide} />
              </Rise>
            ))}
          </FlowerRow>
        </>
      )}

    </Page>
  );
}

function FlowerRow({ wide, children }: { wide: boolean; children: ReactNode }) {
  if (wide) return <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: space.gutter }}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 12 }}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 20, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.forest, minHeight: 170 },
  heroTitle: { fontFamily: fonts.serif, fontSize: 25, lineHeight: 30, color: colors.onDark, marginTop: 12 },
  heroSub: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.onDarkMuted, marginTop: 4 },
  heroBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.white, paddingHorizontal: 13, paddingVertical: 7, borderRadius: radius.pill, marginTop: 14 },
  ringValue: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 30, color: colors.onDark },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  statHalf: { flexBasis: '47%', flexGrow: 1 },
  stat: { padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, ...softShadow },
  statIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  statValue: { ...typeStyles.heading, fontSize: 26, lineHeight: 32, color: colors.ink, marginTop: 10 },
  job: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  jobBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
  jobDate: { width: 54, paddingVertical: 8, borderRadius: radius.md, backgroundColor: colors.sageSoft, alignItems: 'center' },
  jobWeek: { fontFamily: fonts.semibold, fontSize: 11, color: colors.forestSoft, textTransform: 'uppercase', letterSpacing: 0.8 },
  jobDay: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 26, color: colors.forest },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  pillText: { fontFamily: fonts.semibold, fontSize: 12 },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 13, borderTopWidth: 1, borderTopColor: colors.line },
  tile: { flex: 1, padding: 16, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, ...softShadow },
  tileIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  glanceRow: { flexDirection: 'row', gap: 16, marginTop: 16 },
  day: { flex: 1, height: 34, borderRadius: 10, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: colors.forest },
  dayText: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 16 },
  mini: { width: 132 },
  miniImg: { width: 132, height: 150, borderRadius: radius.lg, backgroundColor: colors.surfaceAlt },
  miniName: { fontFamily: fonts.serif, fontSize: 16.5, lineHeight: 21, marginTop: 8, color: colors.ink },
});
