import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Gutter, Page } from '@/components/layout';
import { Crossfade, Rise } from '@/components/motion';
import { Avatar, Button, Card, Chip, EmptyState, ErrorState, Input, Loading, Pill, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { prefetch } from '@/lib/cache';
import { cityName, ROLE_META } from '@/lib/constants';
import type { Role, User } from '@/lib/types';
import { colors, CONTROL_HEIGHT, fonts, radius, softShadow, space } from '@/theme';

type RoleFilter = Role | 'all';
type StatusFilter = 'all' | 'active' | 'suspended';
type UsersReply = { users: User[]; total: number; page: number; pages: number; limit: number; counts: Record<StatusFilter, number> };

const FILTERS: { key: RoleFilter; label: string }[] = [
  { key: 'all', label: 'All roles' },
  { key: 'customer', label: 'Home owners' },
  { key: 'gardener', label: 'Gardeners' },
  { key: 'decorator', label: 'Decorators' },
  { key: 'admin', label: 'Admins' },
];
const STATUS_TABS: { key: StatusFilter; label: string; short?: string }[] = [
  { key: 'all', label: 'Any status', short: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'suspended', label: 'Suspended' },
];
const isRole = (v: unknown): v is Role => typeof v === 'string' && v in ROLE_META;
const isStatus = (v: unknown): v is StatusFilter => v === 'active' || v === 'suspended';

// Long emails have no spaces to break at; in the browser they would run past the row.
const wrapAnywhere = Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as object) : null;
// Lets a long email wrap after "@" and "." instead of in the middle of a word.
const breakable = (email: string) => email.replace(/([@.])/g, '$1\u200B');
const joined = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
// Phones: drop the year for dates in the current year so the meta line fits.
const joinedShort = (iso: string) => {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-GB', sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
};

const UserRow = memo(function UserRow({ u, first, wide, isMe, onOpen }: { u: User; first: boolean; wide: boolean; isMe: boolean; onOpen: (id: string) => void }) {
  const suspended = u.status === 'suspended';
  const role = ROLE_META[u.role];
  const badges = (
    <>
      {isMe && <Pill label="You" bg={colors.sage} fg={colors.forest} style={styles.smallPill} />}
      {suspended && <Pill label="Suspended" icon="ban" bg={colors.dangerSoft} fg={colors.danger} style={styles.smallPill} />}
    </>
  );
  return (
    <Tap
      onPressIn={() => prefetch(`/admin/users/${u.id}`)}
      onPress={() => onOpen(u.id)}
      style={[styles.row, wide && styles.rowWide, !first && styles.rowBorder]}
      scaleTo={0.99}
      hover="row"
      accessibilityRole="button"
      accessibilityLabel={`${u.name}, ${u.email}, ${role.label}${suspended ? ', suspended' : ''}`}
    >
      <Avatar name={u.name} color={u.avatarColor} size={wide ? 42 : 44} />
      <View style={styles.who}>
        <View style={styles.nameLine}>
          <T variant="bodyStrong" numberOfLines={2} style={[styles.name, wrapAnywhere]}>{u.name}</T>
          {badges}
        </View>
        <T variant="caption" style={wrapAnywhere}>{breakable(u.email)}</T>
        {!wide && (
          // Phones: the role sits under the email so the name and email get the full width.
          <View style={styles.metaLine}>
            <Pill label={role.label} bg={role.tint} fg={colors.forest} style={styles.smallPill} />
            <T variant="caption" accessibilityLabel={`${cityName(u.city)}, joined ${joined(u.createdAt)}`}>
              {cityName(u.city)} · {joinedShort(u.createdAt)}
            </T>
          </View>
        )}
      </View>
      {wide && (
        <>
          <T variant="label" color={colors.text} numberOfLines={1} style={styles.colCity}>{cityName(u.city)}</T>
          <T variant="label" color={colors.muted} numberOfLines={1} style={styles.colJoined}>{joined(u.createdAt)}</T>
        </>
      )}
      {wide ? (
        <>
          <View style={styles.colRole}>
            <Pill label={role.label} icon={role.icon} bg={role.tint} fg={colors.forest} />
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.faint} />
        </>
      ) : (
        <Ionicons name="chevron-forward" size={17} color={colors.faint} />
      )}
    </Tap>
  );
});

// Segmented control for the account status filter, with live counts.
function StatusTabs({ value, counts, onChange, tall }: { value: StatusFilter; counts?: Record<StatusFilter, number>; onChange: (s: StatusFilter) => void; tall?: boolean }) {
  return (
    <View style={[styles.segment, tall ? styles.segmentTall : styles.segmentFull]} accessibilityRole="tablist">
      {STATUS_TABS.map((t) => {
        const on = value === t.key;
        const n = counts?.[t.key];
        return (
          <Tap
            key={t.key}
            onPress={() => onChange(t.key)}
            scaleTo={0.97}
            hover={on ? 'none' : 'clear'}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={n === undefined ? t.label : `${t.label}, ${n}`}
            style={[styles.segItem, tall ? styles.segItemTall : styles.segItemFull, on && styles.segItemOn]}
          >
            <Text style={[styles.segText, on && styles.segTextOn]} numberOfLines={1}>{tall ? t.label : (t.short ?? t.label)}</Text>
            {n !== undefined && (
              <View style={[styles.segCount, on && { backgroundColor: t.key === 'suspended' && n > 0 ? colors.dangerSoft : colors.sage }]}>
                <Text style={[styles.segCountText, on && t.key === 'suspended' && n > 0 && { color: colors.danger }]}>{n}</Text>
              </View>
            )}
          </Tap>
        );
      })}
    </View>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  return (
    <View style={styles.pager}>
      <Button title="Previous" icon="chevron-back" kind="outline" small disabled={page <= 1} onPress={() => onPage(page - 1)} style={styles.pagerBtn} />
      <T variant="label" color={colors.muted} style={{ fontVariant: ['tabular-nums'] }}>
        Page {page} of {pages}
      </T>
      <Button title="Next" iconRight="chevron-forward" kind="outline" small disabled={page >= pages} onPress={() => onPage(page + 1)} style={styles.pagerBtn} />
    </View>
  );
}

export default function AdminUsers() {
  const router = useRouter();
  const wide = useWide();
  const { user: me } = useAuth();
  // Links from the overview open the list already filtered (?role=gardener, ?status=suspended).
  const params = useLocalSearchParams<{ role?: string; status?: string }>();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [role, setRole] = useState<RoleFilter>(isRole(params.role) ? params.role : 'all');
  const [status, setStatus] = useState<StatusFilter>(isStatus(params.status) ? params.status : 'all');
  const [page, setPage] = useState(1);
  useEffect(() => {
    setRole(isRole(params.role) ? params.role : 'all');
    setStatus(isStatus(params.status) ? params.status : 'all');
    setPage(1);
  }, [params.role, params.status]);
  const qRef = useRef(q);
  qRef.current = q;
  useEffect(() => {
    const t = setTimeout(() => {
      const next = search.trim();
      if (next === qRef.current) return;
      setQ(next);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // Keeps the address bar in step with the filters, so a link back here (or a reload) shows the same list.
  const chooseRole = (r: RoleFilter) => {
    setRole(r);
    setPage(1);
    router.setParams({ role: r === 'all' ? undefined : r });
  };
  const chooseStatus = (s: StatusFilter) => {
    setStatus(s);
    setPage(1);
    router.setParams({ status: s === 'all' ? undefined : s });
  };
  const clearFilters = () => {
    setSearch('');
    setQ('');
    setRole('all');
    setStatus('all');
    setPage(1);
    router.setParams({ role: undefined, status: undefined });
  };

  const { data, loading, error, errorStatus, refresh, refreshing, revalidate } = useFetch<UsersReply>('/admin/users', {
    q: q || undefined,
    role: role === 'all' ? undefined : role,
    status: status === 'all' ? undefined : status,
    page: page > 1 ? page : undefined,
  });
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
  const requestedKey = `${role}|${status}|${q}|${page}`;
  const shown = useRef({ data, key: requestedKey });
  if (data !== shown.current.data) shown.current = { data, key: requestedKey };
  const updating = loading && !!data;
  const filtered = !!q || role !== 'all' || status !== 'all';

  const total = data?.total ?? 0;
  const from = data ? (data.page - 1) * data.limit + 1 : 0;
  const to = data ? from + users.length - 1 : 0;
  const pages = data?.pages ?? 1;
  const countLabel = !data || !total ? '' : pages > 1 ? `Showing ${from}–${to} of ${total} users` : `${total} ${total === 1 ? 'user' : 'users'}`;

  const chips = FILTERS.map((f) => <Chip key={f.key} label={f.label} active={role === f.key} onPress={() => chooseRole(f.key)} />);

  return (
    // Keyed on the page so moving to another page starts at the top of the list.
    <Page key={`page-${page}`} tabBar refreshing={refreshing} onRefresh={refresh}>
      <Gutter>
        <T variant="eyebrow">User management</T>
        <T variant="display" style={{ marginTop: 6 }}>People.</T>
        <View style={wide ? styles.searchRowWide : { marginTop: 18 }}>
          <Input
            icon="search-outline"
            placeholder="Search by name or email"
            value={search}
            onChangeText={setSearch}
            style={wide ? { flex: 1 } : undefined}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search users"
            right={
              search ? (
                <Tap onPress={() => setSearch('')} hitSlop={10} hover="clear" style={styles.clear} accessibilityRole="button" accessibilityLabel="Clear search">
                  <Ionicons name="close" size={16} color={colors.muted} />
                </Tap>
              ) : undefined
            }
          />
          {wide && <StatusTabs tall value={status} counts={data?.counts} onChange={chooseStatus} />}
        </View>
      </Gutter>
      {wide ? (
        <Gutter style={styles.toolbarWide}>{chips}</Gutter>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 8, paddingTop: 14, paddingBottom: 10 }}>
            {chips}
          </ScrollView>
          <Gutter style={{ marginBottom: 14 }}>
            <StatusTabs value={status} counts={data?.counts} onChange={chooseStatus} />
          </Gutter>
        </>
      )}
      <Gutter>
        {loading && !data ? (
          <Loading variant="rows" count={6} />
        ) : error && !data ? (
          <ErrorState message={error} status={errorStatus} onRetry={refresh} />
        ) : (
          <>
            {/* Outside the crossfade so it also shows while an empty result is being replaced. */}
            <View style={styles.countRow}>
              {!!countLabel && <T variant="label" color={colors.muted}>{countLabel}</T>}
              {updating && <ActivityIndicator size="small" color={colors.forest} accessibilityLabel="Updating results" />}
            </View>
            <Crossfade contentKey={shown.current.key}>
              {!users.length ? (
                <EmptyState
                  icon="people-outline"
                  title="No users found"
                  text={
                    q && (role !== 'all' || status !== 'all')
                      ? `No one matches “${q}” with these filters.`
                      : q
                        ? `No name or email matches “${q}”.`
                        : filtered
                          ? 'No one matches these filters.'
                          : 'People who create an account will appear here.'
                  }
                  action={filtered ? 'Clear filters' : undefined}
                  onAction={filtered ? clearFilters : undefined}
                />
              ) : (
                <Card padded={false} style={{ overflow: 'hidden' }}>
                  {wide && (
                    <View style={styles.headRow}>
                      <Text style={[styles.headText, { flex: 1, paddingLeft: 56 }]}>Member</Text>
                      <Text style={[styles.headText, styles.colCity]}>City</Text>
                      <Text style={[styles.headText, styles.colJoined]}>Joined</Text>
                      <Text style={[styles.headText, styles.colRole]}>Role</Text>
                      <View style={{ width: 18 }} />
                    </View>
                  )}
                  {users.map((u, i) => (
                    <Rise key={u.id} index={i}>
                      <UserRow u={u} first={i === 0 && !wide} wide={wide} isMe={u.id === me?.id} onOpen={openUser} />
                    </Rise>
                  ))}
                </Card>
              )}
            </Crossfade>
            {data && pages > 1 && <Pager page={data.page} pages={pages} onPage={setPage} />}
          </>
        )}
      </Gutter>
    </Page>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 14 },
  rowWide: { gap: 14, paddingVertical: 12, paddingHorizontal: 18 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  who: { flex: 1, minWidth: 0, gap: 1 },
  nameLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 6, rowGap: 3 },
  name: { flexShrink: 1 },
  metaLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 8, rowGap: 4, marginTop: 5 },
  smallPill: { paddingHorizontal: 8, paddingVertical: 2 },
  colCity: { width: 120 },
  colJoined: { width: 110 },
  colRole: { width: 150, alignItems: 'flex-start' },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 11, backgroundColor: colors.surfaceAlt, borderBottomWidth: 1, borderBottomColor: colors.line },
  headText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.muted },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 20, marginBottom: 10 },
  searchRowWide: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 18 },
  toolbarWide: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 14, paddingBottom: 16 },
  clear: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt },
  segment: { flexDirection: 'row', alignSelf: 'flex-start', padding: 4, gap: 2, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.line },
  // Same height as the search field beside it on a wide screen.
  segmentTall: { height: CONTROL_HEIGHT, alignItems: 'stretch', borderRadius: 16, padding: 5 },
  segItemTall: { borderRadius: 12, paddingHorizontal: 14 },
  // Phones: the control spans the column with equal segments.
  segmentFull: { alignSelf: 'stretch' },
  segItemFull: { flexGrow: 1, justifyContent: 'center' },
  segItem: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.pill },
  segItemOn: { backgroundColor: colors.surface, ...softShadow },
  segText: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 18, color: colors.muted },
  segTextOn: { fontFamily: fonts.semibold, color: colors.ink },
  segCount: { minWidth: 22, paddingHorizontal: 6, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.line },
  segCountText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colors.forest, fontVariant: ['tabular-nums'] },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 16 },
  pagerBtn: { minWidth: 120 },
});
