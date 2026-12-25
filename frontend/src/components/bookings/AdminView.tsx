import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, AnimatedNumber, presets, Rise } from '@/components/motion';
import { Button, Chip, EmptyState, ErrorState, Input, Loading, T, Tap } from '@/components/ui';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { Booking, BookingStatus, formatPKR } from '@/lib/bookings';
import { colors, fonts, radius, space } from '@/theme';
import { BookingCard, cardExit, cardGrid } from './BookingCard';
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
  const wide = useWide();
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const query = useMemo(() => ({ status: status === 'all' ? undefined : status, q }), [status, q]);
  // `counts` follow the search (for the filter chips); `totals` are always for the whole platform.
  const list = useFetch<{ items: Booking[]; counts: Counts; totals?: Counts; completedValue: number }>('/bookings', query);
  useRefocus(list.revalidate);
  const c = list.data?.counts;
  const all = list.data?.totals ?? c;
  const filtered = status !== 'all' || !!search.trim();
  function clearFilters() {
    setStatus('all');
    setSearch('');
    setQ('');
  }
  const [limit, setLimit] = useState(PAGE);
  // Browsers ignore adjustsFontSizeToFit, so there the PKR total is sized to its tile's width
  // (about 0.6em per character of the serif figures) instead of being cut off with "…".
  const [moneyW, setMoneyW] = useState(0);
  useEffect(() => setLimit(PAGE), [status, q]);

  const stats = all
    ? [
        { label: 'All bookings', value: all.all, money: false, icon: 'albums-outline' as const },
        { label: 'Active now', value: all.requested + all.confirmed + all.in_progress, money: false, icon: 'pulse-outline' as const },
        { label: 'Completed value', value: list.data!.completedValue, money: true, icon: 'cash-outline' as const },
      ]
    : [];

  return (
    <Page refreshing={list.refreshing} onRefresh={list.refresh}>
      <TopBar />
      <Gutter>
        <T variant="eyebrow">Garden service bookings</T>
        <T variant="display" style={{ marginTop: 6 }}>Bookings.</T>
        {all && (
          <View style={styles.stats}>
            {stats.map((s) => (
              <View key={s.label} style={styles.stat} onLayout={s.money && Platform.OS === 'web' ? (e) => setMoneyW(e.nativeEvent.layout.width - 28) : undefined}>
                <Ionicons name={s.icon} size={18} color={colors.forest} />
                {/* The PKR total is shown as-is: counting it up inside a shrink-to-fit tile made the
                    figure visibly shrink step by step as the string grew. Counts are short and fit. */}
                {s.money ? (
                  <Text
                    style={[styles.statValue, Platform.OS === 'web' && moneyW > 0 && { fontSize: Math.min(23, Math.floor(moneyW / (formatPKR(s.value).length * 0.6))) }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    accessibilityLabel={`${formatPKR(s.value)} ${s.label}`}
                  >
                    {formatPKR(s.value)}
                  </Text>
                ) : (
                  <AnimatedNumber value={s.value} style={styles.statValue} numberOfLines={1} accessibilityLabel={`${s.value} ${s.label}`} />
                )}
                <T variant="caption" color={colors.text}>{s.label}</T>
              </View>
            ))}
          </View>
        )}
        {!!all?.open && (
          <View style={styles.alert}>
            <Ionicons name="people-outline" size={17} color={colors.goldText} />
            <T variant="caption" color={colors.goldText} style={{ flex: 1, fontFamily: fonts.medium }}>{all.open} open {all.open === 1 ? 'request is' : 'requests are'} waiting for a gardener to accept.</T>
          </View>
        )}
        <Input
          icon="search-outline"
          placeholder={wide ? 'Search by reference, name, service or area' : 'Search name, reference or area'}
          accessibilityLabel="Search bookings by reference, name, service or area"
          value={search}
          onChangeText={setSearch}
          style={{ marginTop: 18 }}
          autoCapitalize="none"
          maxLength={60}
          right={
            search ? (
              <Tap onPress={() => setSearch('')} hitSlop={10} hover="clear" style={styles.clear} accessibilityRole="button" accessibilityLabel="Clear search">
                <Ionicons name="close" size={16} color={colors.muted} />
              </Tap>
            ) : undefined
          }
        />
      </Gutter>
      {/* Wide browser windows wrap the filters: a sideways strip can't be scrolled with a mouse wheel. */}
      <ScrollView
        horizontal={!wide}
        scrollEnabled={!wide}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[{ paddingHorizontal: space.gutter, gap: 8, paddingVertical: 14 }, wide && { flexDirection: 'row', flexWrap: 'wrap' }]}
      >
        {FILTERS.map((f) => (
          // Desktop: two even rows of four instead of a row that leaves one chip on its own.
          <Chip key={f.key} label={c ? `${f.label} · ${c[f.key] ?? 0}` : f.label} active={status === f.key} onPress={() => setStatus(f.key)} style={wide && styles.filterWide} />
        ))}
      </ScrollView>
      <Gutter>
        {list.loading && (!list.data || (list.stale && !list.data.items.length)) ? (
          <Loading />
        ) : list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.refresh} />
        ) : !list.data?.items.length ? (
          <EmptyState icon="calendar-clear-outline" title="No bookings found" text={filtered ? 'Try a different search or filter.' : 'Bookings made by home owners will appear here.'} action={filtered ? 'Clear search and filters' : undefined} onAction={filtered ? clearFilters : undefined} />
        ) : (
          // Dimmed while another filter or search loads. Offscreen: the cards fade as one, without
          // Android's shadows showing through them.
          <View style={list.stale && styles.stale} pointerEvents={list.stale ? 'none' : 'auto'} needsOffscreenAlphaCompositing={list.stale}>
            <T variant="caption" color={colors.text} style={{ marginBottom: 10 }}>
              {list.data.items.length > limit ? `Showing ${limit} of ${list.data.items.length} bookings` : `${list.data.items.length} ${list.data.items.length === 1 ? 'booking' : 'bookings'}`}
            </T>
            {/* Same results stay mounted while a new search loads; rows that drop out fade away.
                skipExiting: if the whole list goes (no matches), the old rows don't ghost over the empty state. */}
            <LayoutAnimationConfig skipExiting>
              <View style={wide ? cardGrid.grid : { gap: 12 }}>
                {list.data.items.slice(0, limit).map((b, i) => (
                  <Animated.View key={b.id} exiting={cardExit} layout={presets.layout} style={wide && cardGrid.item}>
                    <Rise index={i} style={wide && { flex: 1 }}>
                      <BookingCard booking={b} who="both" listQuery={query} fill={wide} />
                    </Rise>
                  </Animated.View>
                ))}
              </View>
            </LayoutAnimationConfig>
            {list.data.items.length > limit && <Button title={`Show more (${list.data.items.length - limit} left)`} kind="outline" onPress={() => setLimit((n) => n + PAGE)} style={[{ marginTop: 16 }, wide && { alignSelf: 'center', paddingHorizontal: 28 }]} />}
          </View>
        )}
      </Gutter>
    </Page>
  );
}

const styles = StyleSheet.create({
  stale: { opacity: 0.45 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 18 },
  stat: { flex: 1, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  statValue: { fontFamily: fonts.serif, fontSize: 23, lineHeight: 29, color: colors.ink, marginTop: 6 },
  clear: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt },
  filterWide: { flexBasis: '23%', flexGrow: 1, justifyContent: 'center' },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, padding: 12, borderRadius: radius.md, backgroundColor: colors.goldSoft },
});
