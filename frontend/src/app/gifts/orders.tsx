import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { HomeOwnersOnly, OrderRow } from '@/components/gifts/parts';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Segmented } from '@/components/pickers';
import { Rise } from '@/components/motion';
import { EmptyState, ErrorState, Loading, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { GiftOrder, OrderCounts, useGiftCatalog } from '@/lib/gifts';
import { colors } from '@/theme';

export default function MyGiftOrders() {
  const { user } = useAuth();
  return user?.role === 'customer' ? <MyGiftOrdersScreen /> : <HomeOwnersOnly title="My bouquet orders" />;
}

function MyGiftOrdersScreen() {
  const router = useRouter();
  const [scope, setScope] = useState<'upcoming' | 'past'>('upcoming');
  const { catalog } = useGiftCatalog();
  const { data, loading, error, refreshing, refresh, revalidate } = useFetch<{ items: GiftOrder[]; counts: OrderCounts }>('/gifts/orders', { scope });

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

  const c = data?.counts;
  const items = data?.items ?? [];

  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <TopBar title="My bouquet orders" />
      <Gutter>
        <T variant="body" color={colors.muted} style={{ marginBottom: 16 }}>
          Track deliveries, change a date or card message until the day before, and reorder favourites.
        </T>
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { key: 'upcoming', label: `Upcoming${c ? ` (${c.placed + c.preparing + c.out_for_delivery})` : ''}` },
            { key: 'past', label: `Past${c ? ` (${c.delivered + c.cancelled})` : ''}` },
          ]}
        />
        <View style={{ marginTop: 18 }}>
          {loading ? (
            <Loading variant="cards" />
          ) : error && !data ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={scope === 'upcoming' ? 'gift-outline' : 'time-outline'}
              title={scope === 'upcoming' ? 'No deliveries coming up' : 'No past orders yet'}
              text={scope === 'upcoming' ? 'Send a bouquet to someone who would love one.' : 'Delivered and cancelled orders will appear here.'}
              action={scope === 'upcoming' ? 'Send a bouquet' : undefined}
              onAction={() => router.push('/gifts/builder')}
            />
          ) : (
            <View style={{ gap: 12 }}>
              {items.map((o, i) => (
                <Rise key={o.id} index={i}>
                  <OrderRow order={o} today={catalog?.schedule.today} onPress={() => router.push(`/gifts/order/${o.id}`)} />
                </Rise>
              ))}
            </View>
          )}
        </View>
      </Gutter>
    </Page>
  );
}
