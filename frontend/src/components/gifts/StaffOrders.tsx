// Decorator (florist) and admin view of /gifts: incoming orders and fulfilment.
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Segmented } from '@/components/pickers';
import { AnimatedNumber, Rise } from '@/components/motion';
import { Button, Chip, EmptyState, ErrorState, Input, Loading, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { api } from '@/lib/api';
import { CITIES, cityName } from '@/lib/constants';
import { GiftOrder, GiftStatus, OrderCounts, STATUS_META, useGiftCatalog } from '@/lib/gifts';
import { colors, fonts, radius, space } from '@/theme';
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

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const query = admin ? { status: status === 'all' ? undefined : status, city, q } : { status: TAB_STATUS[tab].join(',') };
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
    Alert.alert('Mark as delivered?', `Confirm that ${o.recipient.name} has received the bouquet.`, [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Delivered', onPress: () => step(o, next) },
    ]);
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
        {admin && <Input pill icon="search" placeholder="Search code, recipient or customer" value={search} onChangeText={setSearch} style={{ marginTop: 18 }} autoCorrect={false} returnKeyType="search" />}
      </Gutter>

      {admin && (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {ADMIN_FILTERS.map((s) => (
              <Chip key={s} label={`${s === 'all' ? 'All' : STATUS_META[s].label}${counts ? ` ${counts[s]}` : ''}`} active={status === s} onPress={() => setStatus(s)} />
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, { paddingTop: 0 }]}>
            <Chip label="All cities" icon="location-outline" tone="sage" active={!city} onPress={() => setCity(null)} />
            {FILTER_CITIES.map((c) => (
              <Chip key={c.id} label={c.name} tone="sage" active={city === c.id} onPress={() => setCity(city === c.id ? null : c.id)} />
            ))}
          </ScrollView>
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
            title={admin ? 'No orders match' : tab === 'new' ? 'No new orders' : tab === 'active' ? 'Nothing in progress' : 'No completed orders yet'}
            text={admin ? 'Try another status, city or search.' : tab === 'new' ? 'New bouquet orders for your areas will appear here.' : tab === 'active' ? 'Orders you are working on will show here.' : 'Delivered and cancelled orders will appear here.'}
          />
        ) : (
          <View style={{ gap: 12 }}>
            {items.map((o, i) => (
              <Rise key={o.id} index={i}>
                <OrderRow
                  order={o}
                  today={catalog?.schedule.today}
                  showCustomer
                  onPress={() => router.push(`/gifts/order/${o.id}`)}
                  action={
                    !admin && o.can.advance ? (
                      <View style={styles.action}>
                        {o.surprise && (
                          <View style={styles.surprise}>
                            <Ionicons name="sparkles-outline" size={13} color={colors.terracotta} />
                            <T variant="caption" color={colors.terracotta}>Surprise: don’t call the recipient</T>
                          </View>
                        )}
                        {o.can.advanceNote ? (
                          <T variant="caption" color={colors.text} style={{ fontFamily: fonts.medium }}>{o.can.advanceNote}</T>
                        ) : (
                          <Button title={STATUS_META[o.can.advance].action ?? 'Next step'} icon={STATUS_META[o.can.advance].icon} small kind={o.can.advance === 'delivered' ? 'primary' : 'secondary'} loading={busy === o.id} onPress={() => advance(o)} />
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
  action: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line, gap: 10 },
  surprise: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
