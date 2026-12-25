import { useRouter } from 'expo-router';
import { CustomerHome } from '@/components/gifts/CustomerHome';
import { StaffOrders } from '@/components/gifts/StaffOrders';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Card, EmptyState, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { colors } from '@/theme';

// One route, three views: home owners order, decorators fulfil, the admin oversees.
export default function GiftsIndex() {
  const router = useRouter();
  const { user } = useAuth();
  if (user?.role === 'customer') return <CustomerHome />;
  if (user?.role === 'decorator' || user?.role === 'admin') return <StaffOrders admin={user.role === 'admin'} />;
  return (
    <Page>
      <TopBar />
      <Gutter style={{ marginTop: 8 }}>
        <T variant="eyebrow">Bouquets & gifts</T>
        <T variant="display" style={{ marginTop: 6 }}>Bouquet orders</T>
        <Card style={{ marginTop: 24 }}>
          <EmptyState icon="gift-outline" title="Handled by decorators" text="Bouquet and gift orders are prepared by decorators in each city. Your garden visits are on their own page." action="Go to garden visits" onAction={() => router.push('/services')} />
        </Card>
        <T variant="caption" color={colors.muted} center style={{ marginTop: 12 }}>
          Signed in as a gardener
        </T>
      </Gutter>
    </Page>
  );
}
