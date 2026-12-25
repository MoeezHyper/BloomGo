// Role views of the /decor home: home owner plans, decorator requests, admin overview.
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Segmented } from '@/components/pickers';
import { AnimatedNumber, Rise } from '@/components/motion';
import { Button, Chip, EmptyState, ErrorState, FadeIn, Input, Loading, T, Tap } from '@/components/ui';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { daysUntil, DecorRequest, PlanSummary, prefetchCatalog, RequestStatus, statusLabel, useCatalog } from '@/lib/decor';
import { colors, fonts, radius, space } from '@/theme';
import { PlanCard, RequestCard } from './bits';

function Header({ eyebrow, title, text }: { eyebrow: string; title: string; text: string }) {
  return (
    <>
      <TopBar />
      <Gutter style={{ marginTop: 4 }}>
        <T variant="eyebrow">{eyebrow}</T>
        <T variant="display" style={{ marginTop: 6 }}>{title}</T>
        <T variant="body" color={colors.muted} style={{ marginTop: 8 }}>{text}</T>
      </Gutter>
    </>
  );
}

// Desktop: two cards a row (a lone card keeps the full width). Phones: one column.
function CardGrid({ count, children }: { count: number; children: (grid: boolean) => ReactNode }) {
  const wide = useWide();
  const grid = wide && count > 1;
  return <View style={grid && styles.grid}>{children(grid)}</View>;
}

function useReloadOnFocus(reload: () => void) {
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );
}

// ---------- Home owner ----------
export function CustomerDecorHome() {
  const router = useRouter();
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const { data, loading, error, refresh, refreshing, revalidate } = useFetch<{ items: PlanSummary[] }>('/decor/plans');
  useReloadOnFocus(revalidate);
  // Warm the planner's catalog so "Plan a ceremony" opens straight into step 1.
  useEffect(prefetchCatalog, []);
  const items = (data?.items ?? []).filter((p) => (tab === 'upcoming' ? daysUntil(p.date) >= 0 : daysUntil(p.date) < 0));
  if (tab === 'past') items.reverse();

  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <Header eyebrow="Ceremony decor" title="Plan your ceremony." text="Themes, flower and petal quantities, and a costed plan you can send to a decorator." />
      <Gutter style={{ marginTop: 20 }}>
        <FadeIn>
          <View style={styles.hero}>
            <View style={styles.heroIcon}>
              <Ionicons name="sparkles" size={22} color={colors.forest} />
            </View>
            <Text style={styles.heroTitle}>Start a new decor plan</Text>
            <Text style={styles.heroText}>Mehndi, nikah, walima, birthdays and more. Six short steps with a live running total.</Text>
            <Button title="Plan a ceremony" kind="light" icon="add" onPress={() => router.push('/decor/plan')} style={{ marginTop: 16, alignSelf: 'flex-start' }} small />
          </View>
        </FadeIn>
      </Gutter>
      <Gutter style={{ marginTop: 26 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
          <T variant="heading" style={{ flex: 1 }}>Your plans</T>
          <Segmented options={[{ key: 'upcoming', label: 'Upcoming' }, { key: 'past', label: 'Past' }]} value={tab} onChange={setTab} style={{ width: 190 }} />
        </View>
        {loading && !data ? (
          <Loading />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : !items.length ? (
          <EmptyState
            icon="color-palette-outline"
            title={tab === 'upcoming' ? 'No upcoming plans' : 'No past plans'}
            text={tab === 'upcoming' ? 'Create a plan to see theme ideas, flower quantities and costs.' : 'Plans for events that have passed appear here.'}
            action={tab === 'upcoming' ? 'Plan a ceremony' : undefined}
            onAction={() => router.push('/decor/plan')}
          />
        ) : (
          <CardGrid count={items.length}>
            {(grid) =>
              items.map((p, i) => (
                <Rise key={p.id} index={i} style={grid && styles.gridItem}>
                  <PlanCard plan={p} fill={grid} onPress={() => router.push(`/decor/${p.id}`)} />
                </Rise>
              ))
            }
          </CardGrid>
        )}
      </Gutter>
    </Page>
  );
}

// ---------- Decorator ----------
const DECORATOR_TABS: { key: 'new' | 'accepted' | 'past'; label: string; statuses: RequestStatus[] }[] = [
  { key: 'new', label: 'New', statuses: ['pending'] },
  { key: 'accepted', label: 'Quoted', statuses: ['accepted'] },
  { key: 'past', label: 'Past', statuses: ['completed', 'declined', 'cancelled'] },
];

export function DecoratorDecorHome() {
  const router = useRouter();
  const [tab, setTab] = useState<'new' | 'accepted' | 'past'>('new');
  const { data, loading, error, refresh, refreshing, revalidate } = useFetch<{ items: DecorRequest[]; counts: Record<RequestStatus, number> }>('/decor/requests');
  useReloadOnFocus(revalidate);
  const statuses = DECORATOR_TABS.find((t) => t.key === tab)!.statuses;
  const items = (data?.items ?? []).filter((r) => statuses.includes(r.status));
  const c = data?.counts;

  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <Header eyebrow="Ceremony decor" title="Decor requests." text="Plans sent to you by home owners. Reply with a quote or let them know you can’t take it." />
      <Gutter style={styles.stats}>
        {[
          { label: 'New', value: c?.pending ?? 0, icon: 'mail-unread-outline' as const },
          { label: 'Quoted', value: c?.accepted ?? 0, icon: 'pricetag-outline' as const },
          { label: 'Completed', value: c?.completed ?? 0, icon: 'checkmark-done-outline' as const },
        ].map((s) => (
          <View key={s.label} style={styles.stat}>
            <Ionicons name={s.icon} size={18} color={colors.forest} />
            <AnimatedNumber value={s.value} style={styles.statValue} />
            <T variant="caption">{s.label}</T>
          </View>
        ))}
      </Gutter>
      <Gutter style={{ marginTop: 20 }}>
        <Segmented options={DECORATOR_TABS.map(({ key, label }) => ({ key, label }))} value={tab} onChange={setTab} />
        <View style={{ marginTop: 16 }}>
          {loading && !data ? (
            <Loading />
          ) : error && !data ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : !items.length ? (
            <EmptyState
              icon={tab === 'new' ? 'mail-open-outline' : 'calendar-clear-outline'}
              title={tab === 'new' ? 'No new requests' : tab === 'accepted' ? 'No quotes yet' : 'No past requests'}
              text={tab === 'new' ? 'When home owners send you a decor plan it will appear here.' : 'Requests you have quoted on or closed appear here.'}
            />
          ) : (
            <CardGrid count={items.length}>
              {(grid) =>
                items.map((r, i) => (
                  <Rise key={r.id} index={i} style={grid && styles.gridItem}>
                    <RequestCard request={r} fill={grid} onPress={() => router.push(`/decor/request/${r.id}`)} />
                  </Rise>
                ))
              }
            </CardGrid>
          )}
        </View>
      </Gutter>
    </Page>
  );
}

// ---------- Admin ----------
// A row of filter chips. Phones swipe it sideways; a desktop mouse can't, so wide windows wrap it.
function ChipRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const wide = useWide();
  if (wide) return <View style={[styles.chips, styles.chipsWrap, style]}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, style]}>
      {children}
    </ScrollView>
  );
}

const STATUS_FILTERS: (RequestStatus | 'all')[] = ['all', 'pending', 'accepted', 'declined', 'cancelled', 'completed'];

export function AdminDecorHome() {
  const router = useRouter();
  const wide = useWide();
  const { catalog } = useCatalog();
  const [tab, setTab] = useState<'requests' | 'plans'>('requests');
  const [status, setStatus] = useState<RequestStatus | 'all' | 'none'>('all');
  const [eventType, setEventType] = useState('all');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const query = { q, eventType: eventType === 'all' ? undefined : eventType, status: status === 'all' || (status === 'none' && tab === 'requests') ? undefined : status };
  const reqs = useFetch<{ items: DecorRequest[]; counts: Record<RequestStatus, number> }>(tab === 'requests' ? '/decor/requests' : null, query);
  const plans = useFetch<{ items: PlanSummary[] }>(tab === 'plans' ? '/decor/plans' : null, query);
  const active = tab === 'requests' ? reqs : plans;
  useReloadOnFocus(active.revalidate);
  const list = tab === 'requests' ? reqs.data?.items : plans.data?.items;
  const counts = reqs.data?.counts;
  // A new search or filter is loading and the previous rows are still on screen, so they are dimmed.
  const stale = active.stale;
  const what = tab === 'requests' ? 'plan, home owner or decorator' : 'plan, venue or home owner';
  const filtered = !!search.trim() || status !== 'all' || eventType !== 'all';

  return (
    <Page refreshing={active.refreshing} onRefresh={active.refresh}>
      <Header eyebrow="Administration" title="Ceremony decor." text="Every decor plan and decorator request on the platform." />
      <Gutter style={{ marginTop: 18 }}>
        <Segmented options={[{ key: 'requests', label: 'Requests' }, { key: 'plans', label: 'Plans' }]} value={tab} onChange={(t) => {
            setTab(t);
            if (status === 'none') setStatus('all');
          }} />
        <Input
          icon="search-outline"
          placeholder={wide ? `Search by ${what}` : tab === 'requests' ? 'Plan, owner or decorator' : 'Plan, venue or owner'}
          accessibilityLabel={`Search by ${what}`}
          value={search}
          onChangeText={setSearch}
          style={{ marginTop: 14 }}
          autoCapitalize="none"
          maxLength={60}
          returnKeyType="search"
          right={
            search ? (
              <Tap onPress={() => setSearch('')} hitSlop={10} hover="clear" style={styles.clear} accessibilityRole="button" accessibilityLabel="Clear search">
                <Ionicons name="close" size={16} color={colors.muted} />
              </Tap>
            ) : undefined
          }
        />
      </Gutter>
      <ChipRow>
        {STATUS_FILTERS.map((s) => {
          const n = tab !== 'requests' || !counts ? undefined : s === 'all' ? Object.values(counts).reduce((sum, x) => sum + x, 0) : counts[s];
          const label = s === 'all' ? 'Any status' : statusLabel(s, 'admin');
          return <Chip key={s} label={n != null ? `${label} · ${n}` : label} active={status === s} onPress={() => setStatus(s)} />;
        })}
        {tab === 'plans' && <Chip label="No request" active={status === 'none'} onPress={() => setStatus('none')} />}
      </ChipRow>
      <ChipRow style={{ paddingTop: 0 }}>
        <Chip label="All events" active={eventType === 'all'} onPress={() => setEventType('all')} tone="sage" />
        {catalog?.eventTypes.map((e) => (
          <Chip key={e.id} label={e.label} icon={e.icon} active={eventType === e.id} onPress={() => setEventType(e.id)} tone="sage" />
        ))}
      </ChipRow>
      <Gutter>
        {active.loading && (!active.data || (stale && !list?.length)) ? (
          <Loading />
        ) : active.error && !active.data ? (
          <ErrorState message={active.error} status={active.errorStatus} onRetry={active.refresh} />
        ) : !list?.length ? (
          <EmptyState
            icon="search-outline"
            title={tab === 'requests' ? 'No requests found' : 'No plans found'}
            text={filtered ? 'Try a different search or filter.' : tab === 'requests' ? 'Requests appear here when home owners send a plan to a decorator.' : 'Plans appear here when home owners create them.'}
            action={filtered ? 'Clear search and filters' : undefined}
            onAction={() => {
              setSearch('');
              setStatus('all');
              setEventType('all');
            }}
          />
        ) : (
          <View style={stale && styles.stale} pointerEvents={stale ? 'none' : 'auto'}>
            <T variant="label" color={colors.muted} style={{ marginBottom: 10 }}>
              {list.length} {tab === 'requests' ? (list.length === 1 ? 'request' : 'requests') : list.length === 1 ? 'plan' : 'plans'}
            </T>
            <CardGrid count={list.length}>
              {(grid) =>
                tab === 'requests'
                  ? reqs.data!.items.map((r, i) => (
                      <Rise key={r.id} index={i} style={grid && styles.gridItem}>
                        <RequestCard request={r} showDecorator fill={grid} onPress={() => router.push(`/decor/request/${r.id}`)} />
                      </Rise>
                    ))
                  : plans.data!.items.map((p, i) => (
                      <Rise key={p.id} index={i} style={grid && styles.gridItem}>
                        <PlanCard plan={p} showCustomer fill={grid} onPress={() => router.push(`/decor/${p.id}`)} />
                      </Rise>
                    ))
              }
            </CardGrid>
          </View>
        )}
      </Gutter>
    </Page>
  );
}

export function NoDecorAccess() {
  const router = useRouter();
  return (
    <Page>
      <TopBar />
      <EmptyState
        icon="sparkles-outline"
        title="Ceremony decor is for decorators"
        text="Your account is set up for garden services. Decor plans are handled by home owners and decorators."
        action="Go back"
        onAction={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.forest, borderRadius: radius.xl, padding: 22 },
  heroIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.blush, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.onDark, marginTop: 14 },
  heroText: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 22, color: colors.onDarkMuted, marginTop: 6 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 20 },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14 },
  statValue: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.ink, marginTop: 6 },
  clear: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt },
  chips: { paddingHorizontal: space.gutter, gap: 8, paddingVertical: 12 },
  stale: { opacity: 0.45 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  gridItem: { width: '48.8%' },
});
