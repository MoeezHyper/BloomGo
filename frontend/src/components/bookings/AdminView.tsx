import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, AnimatedNumber, presets, Rise } from '@/components/motion';
import { Button, Chip, EmptyState, ErrorState, Input, Loading, T } from '@/components/ui';
import { useFetch } from '@/hooks/useFetch';
import { Booking, BookingStatus, formatPKR } from '@/lib/bookings';
import { colors, fonts, radius, space } from '@/theme';
import { BookingCard } from './BookingCard';
import { useRefocus } from './CustomerView';

type Filter = 'all' | 'open' | BookingStatus;
type Counts = Record<Filter, number>;

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'requested', label: 'Requested' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'declined', label: 'Declined' },
];

// Rows rendered at first; "Show more" adds another page. Keeps a 300-row result light.
const PAGE = 25;

export function AdminView() {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<Filter>('all');
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const query = useMemo(() => ({ status: status === 'all' ? undefined : status, q }), [status, q]);
  const list = useFetch<{ items: Booking[]; counts: Counts; completedValue: number }>('/bookings', query);
  useRefocus(list.revalidate);
  const c = list.data?.counts;
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [status, q]);

  const stats = c
    ? [
        { label: 'All bookings', value: c.all, money: false, icon: 'albums-outline' as const },
        { label: 'Active now', value: c.requested + c.confirmed + c.in_progress, money: false, icon: 'pulse-outline' as const },
        { label: 'Completed', value: list.data!.completedValue, money: true, icon: 'cash-outline' as const },
      ]
    : [];

  return (
    <Page refreshing={list.refreshing} onRefresh={list.refresh}>
      <TopBar />
      <Gutter>
        <T variant="eyebrow">Garden service bookings</T>
        <T variant="display" style={{ marginTop: 6 }}>Bookings.</T>
        {c && (
          <View style={styles.stats}>
            {stats.map((s) => (
              <View key={s.label} style={styles.stat}>
                <Ionicons name={s.icon} size={18} color={colors.forest} />
                {/* The PKR total is shown as-is: counting it up inside a shrink-to-fit tile made the
                    figure visibly shrink step by step as the string grew. Counts are short and fit. */}
                {s.money ? (
                  <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`${formatPKR(s.value)} ${s.label}`}>{formatPKR(s.value)}</Text>
                ) : (
                  <AnimatedNumber value={s.value} style={styles.statValue} numberOfLines={1} accessibilityLabel={`${s.value} ${s.label}`} />
                )}
                <T variant="caption" color={colors.text} numberOfLines={1}>{s.label}</T>
              </View>
            ))}
          </View>
        )}
        {!!c?.open && (
          <View style={styles.alert}>
            <Ionicons name="people-outline" size={17} color={colors.goldText} />
            <T variant="caption" color={colors.goldText} style={{ flex: 1, fontFamily: fonts.medium }}>{c.open} open {c.open === 1 ? 'request is' : 'requests are'} waiting for a gardener to accept.</T>
          </View>
        )}
        <Input icon="search-outline" placeholder="Search by reference, name, service or area" value={search} onChangeText={setSearch} style={{ marginTop: 18 }} autoCapitalize="none" />
      </Gutter>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 8, paddingVertical: 14 }}>
        {FILTERS.map((f) => (
          <Chip key={f.key} label={c ? `${f.label} · ${c[f.key] ?? 0}` : f.label} active={status === f.key} onPress={() => setStatus(f.key)} />
        ))}
      </ScrollView>
      <Gutter>
        {list.loading && !list.data ? (
          <Loading />
        ) : list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.refresh} />
        ) : !list.data?.items.length ? (
          <EmptyState icon="calendar-clear-outline" title="No bookings found" text={q || status !== 'all' ? 'Try a different search or filter.' : 'Bookings made by home owners will appear here.'} />
        ) : (
          <>
            <T variant="caption" color={colors.text} style={{ marginBottom: 10 }}>
              {list.data.items.length > limit ? `Showing ${limit} of ${list.data.items.length} bookings` : `${list.data.items.length} ${list.data.items.length === 1 ? 'booking' : 'bookings'}`}
            </T>
            {/* Same results stay mounted while a new search loads; rows that drop out fade away.
                skipExiting: if the whole list goes (no matches), the old rows don't ghost over the empty state. */}
            <LayoutAnimationConfig skipExiting>
              <View style={{ gap: 12 }}>
                {list.data.items.slice(0, limit).map((b, i) => (
                  <Animated.View key={b.id} exiting={presets.exit} layout={presets.layout}>
                    <Rise index={i}>
                      <BookingCard booking={b} who="both" listQuery={query} />
                    </Rise>
                  </Animated.View>
                ))}
              </View>
            </LayoutAnimationConfig>
            {list.data.items.length > limit && <Button title={`Show more (${list.data.items.length - limit} left)`} kind="outline" onPress={() => setLimit((n) => n + PAGE)} style={{ marginTop: 16 }} />}
          </>
        )}
      </Gutter>
    </Page>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 10, marginTop: 18 },
  stat: { flex: 1, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  statValue: { fontFamily: fonts.serif, fontSize: 23, lineHeight: 29, color: colors.ink, marginTop: 6 },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, padding: 12, borderRadius: radius.md, backgroundColor: colors.goldSoft },
});
