import { AdminDecorHome, CustomerDecorHome, DecoratorDecorHome, NoDecorAccess } from '@/components/decor/views';
import { useAuth } from '@/context/AuthContext';

// One route for every role: home owners plan, decorators reply, the admin oversees.
export default function DecorPlanner() {
  const { user } = useAuth();
  if (user?.role === 'customer') return <CustomerDecorHome />;
  if (user?.role === 'decorator') return <DecoratorDecorHome />;
  if (user?.role === 'admin') return <AdminDecorHome />;
  return <NoDecorAccess />;
}
