// Decorator (florist) and admin view of /gifts: incoming orders and fulfilment.
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Gutter, Page, Sheet, TopBar } from '@/components/layout';
import { Segmented } from '@/components/pickers';
import { AnimatedNumber, Rise } from '@/components/motion';
import { Button, Chip, EmptyState, ErrorState, Input, Loading, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { api } from '@/lib/api';
import { CITIES, cityName } from '@/lib/constants';
import { GiftOrder, GiftStatus, OrderCounts, STATUS_META, useGiftCatalog } from '@/lib/gifts';
import { colors, fonts, radius, space } from '@/theme';
import { showAlert } from '@/lib/alert';
import { OrderRow } from './parts';

type Tab = 'new' | 'active' | 'done';
const TAB_STATUS: Record<Tab, GiftStatus[]> = { new: ['placed'], active: ['preparing', 'out_for_delivery'], done: ['delivered', 'cancelled'] };
const ADMIN_FILTERS: (GiftStatus | 'all')[] = ['all', 'placed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled'];
// Admin city filter: Islamabad (the default city) first; the shared CITIES order stays as is.
const FILTER_CITIES = [...CITIES.filter((c) => c.id === 'islamabad'), ...CITIES.filter((c) => c.id !== 'islamabad')];

export function StaffOrders({ admin }: { admin: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const { catalog } = useGiftCatalog();
  const [tab, setTab] = useState<Tab>('new');
  const [status, setStatus] = useState<GiftStatus | 'all'>('all');
  const [city, setCity] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const wide = useWide();

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  // Completed orders read newest first (scope=past); the work queues stay soonest first.
  const query = admin ? { status: status === 'all' ? undefined : status, city, q } : { status: TAB_STATUS[tab].join(','), scope: tab === 'done' ? 'past' : undefined };
  const { data, loading, error, refreshing, refresh, reload, revalidate } = useFetch<{ items: GiftOrder[]; counts: OrderCounts }>('/gifts/orders', query);

  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      revalidate();
    }, [revalidate])
  );

  async function step(o: GiftOrder, next: GiftStatus) {
    setBusy(o.id);
    try {
      await api(`/gifts/orders/${o.id}/status`, { method: 'POST', body: { status: next } });
      toast(`${o.code}: ${STATUS_META[next].label}`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
      reload();
    }
  }

  function advance(o: GiftOrder) {
    const next = o.can.advance;
    if (!next) return;
    if (next !== 'delivered') return step(o, next);
    showAlert('Mark as delivered?', `Confirm that ${o.recipient.name} has received the bouquet.`, [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Delivered', onPress: () => step(o, next) },
    ]);
  }

  const filtered = status !== 'all' || !!city || !!search.trim();
  function clearFilters() {
    setStatus('all');
    setCity(null);
    setSearch('');
    setQ('');
  }

  const counts = data?.counts;
  const areas = (user?.professional?.serviceAreas ?? []).map(cityName);
  const items = data?.items ?? [];

  return (
    <Page refreshing={refreshing} onRefresh={refresh} keyboard={admin}>
      <TopBar />
      <Gutter>
        <T variant="eyebrow">{admin ? 'Administration' : 'Florist desk'}</T>
        <T variant="display" style={{ marginTop: 6 }}>{admin ? 'Bouquet & gift orders' : 'Bouquet orders'}</T>
        <T variant="body" color={colors.muted} style={{ marginTop: 8 }}>
          {admin
            ? 'Every bouquet order on the platform. Filter by status or city, or search by order code, recipient or customer.'
            : areas.length
            ? `Orders to prepare and deliver in ${areas.join(' and ')}. Move each one forward as you go.`
            : 'Add your service areas in your professional profile to receive bouquet orders.'}
        </T>

        {counts && (
          <View style={styles.stats}>
            <Stat label="New" value={counts.placed} tone={colors.goldSoft} />
            <Stat label="In progress" value={counts.preparing + counts.out_for_delivery} tone={colors.sageSoft} />
            <Stat label="Delivered" value={counts.delivered} tone="#E3ECF4" />
          </View>
        )}

        {!admin && (
          <Segmented
            style={{ marginTop: 18 }}
            value={tab}
            onChange={setTab}
            options={[
              { key: 'new', label: `New${counts ? ` (${counts.placed})` : ''}` },
              { key: 'active', label: `In progress${counts ? ` (${counts.preparing + counts.out_for_delivery})` : ''}` },
              { key: 'done', label: 'Completed' },
            ]}
          />
        )}
        {admin && (
          // Desktop: search and the city filter share a row. Phones: the city filter sits under the status chips.
          <View style={[{ marginTop: 18 }, wide && styles.searchRow]}>
            <Input pill icon="search" placeholder="Search code, recipient or customer" value={search} onChangeText={setSearch} style={wide ? { flex: 1 } : undefined} autoCorrect={false} returnKeyType="search" maxLength={60} onSubmitEditing={() => setQ(search.trim())} accessibilityLabel="Search orders" />
            {wide && <CityFilter value={city} onChange={setCity} wide />}
          </View>
        )}
      </Gutter>

      {admin && (
        <>
          <ChipRow wrap={wide}>
            {ADMIN_FILTERS.map((s) => (
              <Chip key={s} label={`${s === 'all' ? 'All' : STATUS_META[s].label}${counts ? ` ${counts[s]}` : ''}`} active={status === s} onPress={() => setStatus(s)} />
            ))}
          </ChipRow>
          {!wide && (
            <Gutter style={{ marginTop: -4, marginBottom: 10 }}>
              <CityFilter value={city} onChange={setCity} />
            </Gutter>
          )}
        </>
      )}

      <Gutter style={{ marginTop: admin ? 4 : 18 }}>
        {loading ? (
          <Loading variant="cards" />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : items.length === 0 ? (
          <EmptyState
            icon="gift-outline"
            title={admin ? (filtered ? 'No orders match' : 'No bouquet orders yet') : tab === 'new' ? 'No new orders' : tab === 'active' ? 'Nothing in progress' : 'No completed orders yet'}
            text={admin ? (filtered ? 'Try another status, city or search.' : 'Bouquet orders will appear here as home owners place them.') : tab === 'new' ? 'New bouquet orders for your areas will appear here.' : tab === 'active' ? 'Orders you are working on will show here.' : 'Delivered and cancelled orders will appear here.'}
            action={admin && filtered ? 'Clear filters' : undefined}
            onAction={clearFilters}
          />
        ) : (
          <View style={{ gap: 12 }}>
            {items.map((o, i) => (
              <Rise key={o.id} index={i}>
                <OrderRow
                  order={o}
                  today={catalog?.schedule.today}
                  showCustomer
                  flagNoFlorist={admin}
                  onPress={() => router.push(`/gifts/order/${o.id}`)}
                  action={
                    !admin && o.can.advance ? (
                      // Desktop: the note on the left and a sized button on the right, not a full-width bar.
                      <View style={[styles.action, wide && styles.actionWide]}>
                        {o.surprise ? (
                          <View style={[styles.surprise, wide && { flex: 1 }]}>
                            <Ionicons name="sparkles-outline" size={13} color={colors.terracotta} />
                            <T variant="caption" color={colors.terracotta}>Surprise: don’t call the recipient</T>
                          </View>
                        ) : wide ? <View style={{ flex: 1 }} /> : null}
                        {o.can.advanceNote ? (
                          <T variant="caption" color={colors.text} style={{ fontFamily: fonts.medium }}>{o.can.advanceNote}</T>
                        ) : (
                          <Button title={STATUS_META[o.can.advance].action ?? 'Next step'} icon={STATUS_META[o.can.advance].icon} small kind={o.can.advance === 'delivered' ? 'primary' : 'secondary'} loading={busy === o.id} onPress={() => advance(o)} style={wide && { paddingHorizontal: 20, minWidth: 200 }} />
                        )}
                      </View>
                    ) : null
                  }
                />
              </Rise>
            ))}
          </View>
        )}
      </Gutter>
    </Page>
  );
}

// Filter chips scroll sideways on phones. A mouse can't easily scroll sideways, so wide browser
// windows wrap them instead and every city stays in reach.
function ChipRow({ wrap, style, children }: { wrap: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  if (wrap) return <View style={[styles.chips, styles.chipsWrap, style]}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, style]}>
      {children}
    </ScrollView>
  );
}

// One button that opens a city list, instead of a long block of city chips.
function CityFilter({ value, onChange, wide }: { value: string | null; onChange: (id: string | null) => void; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const pick = (id: string | null) => {
    onChange(id);
    setOpen(false);
  };
  const label = value ? cityName(value) : 'All cities';
  return (
    <>
      <Tap
        onPress={() => setOpen(true)}
        scaleTo={0.97}
        hover={value ? 'dim' : 'chip'}
        style={[styles.cityBtn, wide && styles.cityBtnWide, !!value && styles.cityBtnOn]}
        accessibilityRole="button"
        accessibilityLabel={`City: ${label}. Change`}
      >
        <Ionicons name="location-outline" size={16} color={colors.forest} />
        <T style={styles.cityBtnText} numberOfLines={1}>{label}</T>
        <Ionicons name="chevron-down" size={16} color={colors.muted} />
      </Tap>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Filter by city">
        <View style={styles.cityList}>
          <Chip label="All cities" icon="location-outline" active={!value} onPress={() => pick(null)} />
          {FILTER_CITIES.map((c) => (
            <Chip key={c.id} label={c.name} active={value === c.id} onPress={() => pick(c.id)} />
          ))}
        </View>
      </Sheet>
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <View style={[styles.stat, { backgroundColor: tone }]}>
      <AnimatedNumber value={value} style={{ fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.ink }} />
      <T variant="caption" color={colors.text} style={{ fontFamily: fonts.medium }}>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 10, marginTop: 20 },
  stat: { flex: 1, borderRadius: radius.lg, paddingVertical: 14, paddingHorizontal: 14 },
  chips: { paddingHorizontal: space.gutter, gap: 8, paddingVertical: 14 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cityBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, height: 40, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  cityBtnWide: { height: 48, minWidth: 190, paddingHorizontal: 18, alignSelf: 'auto' },
  cityBtnOn: { borderColor: colors.forest, backgroundColor: colors.sageSoft },
  cityBtnText: { flexShrink: 1, flexGrow: 1, fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 20, color: colors.forest },
  cityList: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 4, paddingBottom: 8 },
  action: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line, gap: 10 },
  actionWide: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  surprise: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
