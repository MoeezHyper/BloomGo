import { useRouter } from 'expo-router';
import { AdminView } from '@/components/bookings/AdminView';
import { CustomerView } from '@/components/bookings/CustomerView';
import { GardenerView } from '@/components/bookings/GardenerView';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Card, EmptyState, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { colors } from '@/theme';

// One route for everyone: home owners book, gardeners manage visits, admins oversee.
export default function ServiceBooking() {
  const router = useRouter();
  const { user } = useAuth();
  if (!user) return null;
  if (user.role === 'customer') return <CustomerView />;
  if (user.role === 'gardener') return <GardenerView />;
  if (user.role === 'admin') return <AdminView />;
  return (
    <Page>
      <TopBar />
      <Gutter style={{ marginTop: 8 }}>
        <T variant="eyebrow">Garden services</T>
        <T variant="display" style={{ marginTop: 6 }}>Garden Service Booking</T>
        <T variant="body" color={colors.muted} style={{ marginTop: 8 }}>Garden visits are handled by gardeners. Your decor requests and bouquet orders are in their own sections.</T>
        <Card style={{ marginTop: 24 }}>
          <EmptyState icon="leaf-outline" title="For gardeners" text="Decorators don’t receive garden service bookings." action="Open decor requests" onAction={() => router.replace('/decor')} />
        </Card>
      </Gutter>
    </Page>
  );
}
