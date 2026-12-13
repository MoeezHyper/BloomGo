import { useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Gutter, Page } from '@/components/layout';
import { Crossfade, Rise } from '@/components/motion';
import { Avatar, Card, Chip, EmptyState, ErrorState, Input, Loading, Pill, T, Tap } from '@/components/ui';
import { useFetch } from '@/hooks/useFetch';
import { prefetch } from '@/lib/cache';
import { cityName, ROLE_META } from '@/lib/constants';
import type { Role, User } from '@/lib/types';
import { colors, space } from '@/theme';

const FILTERS: { key: Role | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'customer', label: 'Home owners' },
  { key: 'gardener', label: 'Gardeners' },
  { key: 'decorator', label: 'Decorators' },
  { key: 'admin', label: 'Admins' },
];

const UserRow = memo(function UserRow({ u, first, onOpen }: { u: User; first: boolean; onOpen: (id: string) => void }) {
  const suspended = u.status === 'suspended';
  return (
    <Tap
      onPressIn={() => prefetch(`/admin/users/${u.id}`)}
      onPress={() => onOpen(u.id)}
      style={[styles.row, !first && styles.rowBorder]}
      scaleTo={0.985}
      accessibilityRole="button"
      accessibilityLabel={`${u.name}, ${ROLE_META[u.role].label}${suspended ? ', suspended' : ''}`}
    >
      <Avatar name={u.name} color={u.avatarColor} size={44} />
      <View style={{ flex: 1, gap: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{u.name}</T>
          {suspended && <Pill label="Suspended" icon="ban" bg={colors.dangerSoft} fg={colors.danger} style={styles.smallPill} />}
        </View>
        <T variant="caption" numberOfLines={1}>{u.email}</T>
        <T variant="caption" numberOfLines={1}>{cityName(u.city)}</T>
      </View>
      <Pill label={ROLE_META[u.role].label} bg={ROLE_META[u.role].tint} />
    </Tap>
  );
});

export default function AdminUsers() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [role, setRole] = useState<Role | 'all'>('all');
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const { data, loading, error, refresh, refreshing, revalidate } = useFetch<{ users: User[] }>('/admin/users', { q, role: role === 'all' ? undefined : role });
  useFocusEffect(
    useCallback(() => {
      revalidate();
    }, [revalidate])
  );
  const openUser = useCallback((id: string) => router.push(`/user/${id}`), [router]);
  const users = data?.users ?? [];
  // A new filter/search with nothing cached keeps the old list on screen while it loads, so the
  // crossfade is keyed on the filter the *shown* list belongs to: the key only moves on when a new
  // list object arrives (cache hit or network). Background revalidation of the same filter keeps
  // the same key, so it never replays.
  const requestedKey = `${role}|${q}`;
  const shown = useRef({ data, key: requestedKey });
  if (data !== shown.current.data) shown.current = { data, key: requestedKey };
  const updating = loading && !!data;

  return (
    <Page tabBar refreshing={refreshing} onRefresh={refresh}>
      <Gutter>
        <T variant="eyebrow">User management</T>
        <T variant="display" style={{ marginTop: 6 }}>People.</T>
        <Input
          icon="search-outline"
          placeholder="Search by name or email"
          value={search}
          onChangeText={setSearch}
          style={{ marginTop: 18 }}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search users"
        />
      </Gutter>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 8, paddingVertical: 14 }}>
        {FILTERS.map((f) => (
          <Chip key={f.key} label={f.label} active={role === f.key} onPress={() => setRole(f.key)} />
        ))}
      </ScrollView>
      <Gutter>
        {loading && !data ? (
          <Loading variant="rows" count={6} />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : (
          <>
            {/* Outside the crossfade so it also shows while an empty result is being replaced. */}
            <View style={styles.countRow}>
              {users.length > 0 && (
                <T variant="label" color={colors.muted}>
                  {users.length} {users.length === 1 ? 'user' : 'users'}
                </T>
              )}
              {updating && <ActivityIndicator size="small" color={colors.forest} accessibilityLabel="Updating results" />}
            </View>
            <Crossfade contentKey={shown.current.key}>
              {!users.length ? (
                <EmptyState icon="people-outline" title="No users found" text="Try a different search or filter." />
              ) : (
                <Card padded={false} style={{ overflow: 'hidden' }}>
                  {users.map((u, i) => (
                    <Rise key={u.id} index={i}>
                      <UserRow u={u} first={i === 0} onOpen={openUser} />
                    </Rise>
                  ))}
                </Card>
              )}
            </Crossfade>
          </>
        )}
      </Gutter>
    </Page>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  smallPill: { paddingHorizontal: 8, paddingVertical: 3 },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 20, marginBottom: 10 },
});
