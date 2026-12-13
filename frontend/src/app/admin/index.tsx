import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Gutter, ListRow, Page } from '@/components/layout';
import { Animated, AnimatedNumber, EASE_OUT, enterDelay, Rise, useReducedMotion } from '@/components/motion';
import { Avatar, Card, ErrorState, Img, Loading, Pill, SectionHeader, T, Tap, typeStyles } from '@/components/ui';
import { useFetch } from '@/hooks/useFetch';
import { prefetch } from '@/lib/cache';
import { greeting, ROLE_META } from '@/lib/constants';
import type { Role, User } from '@/lib/types';
import { colors, fonts, radius } from '@/theme';

type Stats = {
  totalUsers: number;
  byRole: Record<Role, number>;
  active: number;
  suspended: number;
  newThisWeek: number;
  gardenProfiles: number;
  flowers: number;
  topFavorites: { slug: string; name: string; image: string; count: number }[];
  recent: User[];
};

const ROLES: Role[] = ['customer', 'gardener', 'decorator', 'admin'];

// Horizontal bar that grows from 0 on mount and glides to the new width when the value changes.
function Bar({ pct, index }: { pct: number; index: number }) {
  const reduced = useReducedMotion();
  const w = useSharedValue(reduced ? pct : 0);
  useEffect(() => {
    w.value = reduced ? pct : withDelay(enterDelay(index) + 120, withTiming(pct, { duration: 600, easing: EASE_OUT }));
  }, [pct, index, reduced, w]);
  const anim = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  return (
    <View style={styles.barTrack}>
      <Animated.View style={[styles.bar, anim]} />
    </View>
  );
}

const FavRow = memo(function FavRow({ f, rank, first, onOpen }: { f: Stats['topFavorites'][number]; rank: number; first: boolean; onOpen: (slug: string) => void }) {
  return (
    <Tap
      onPressIn={() => prefetch(`/flowers/${f.slug}`)}
      onPress={() => onOpen(f.slug)}
      style={[styles.row, !first && styles.rowBorder]}
      scaleTo={0.985}
      accessibilityRole="button"
      accessibilityLabel={`${rank}. ${f.name}, ${f.count} favourites`}
    >
      <Text style={styles.rank}>{rank}</Text>
      <Img src={f.image} style={styles.favImg} />
      <T variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{f.name}</T>
      <Pill label={`${f.count}`} icon="heart" bg={colors.blush} fg={colors.ink} />
    </Tap>
  );
});

const RecentRow = memo(function RecentRow({ u, first, onOpen }: { u: User; first: boolean; onOpen: (id: string) => void }) {
  return (
    <Tap
      onPressIn={() => prefetch(`/admin/users/${u.id}`)}
      onPress={() => onOpen(u.id)}
      style={[styles.row, !first && styles.rowBorder]}
      scaleTo={0.985}
      accessibilityRole="button"
    >
      <Avatar name={u.name} color={u.avatarColor} size={40} />
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong" numberOfLines={1}>{u.name}</T>
        <T variant="caption">Joined {new Date(u.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</T>
      </View>
      <Pill label={ROLE_META[u.role].label} bg={ROLE_META[u.role].tint} />
    </Tap>
  );
});

export default function AdminOverview() {
  const router = useRouter();
  const { data, loading, error, refresh, refreshing, revalidate, fromCache } = useFetch<Stats>('/admin/stats');
  useFocusEffect(
    useCallback(() => {
      revalidate();
    }, [revalidate])
  );
  const openFlower = useCallback((slug: string) => router.push(`/flower/${slug}`), [router]);
  const openUser = useCallback((id: string) => router.push(`/user/${id}`), [router]);

  const maxRole = data ? Math.max(1, ...ROLES.map((r) => data.byRole[r] ?? 0)) : 1;

  return (
    <Page tabBar refreshing={refreshing} onRefresh={refresh}>
      <Gutter>
        <T variant="eyebrow">{greeting()} · Admin</T>
        <T variant="display" style={{ marginTop: 6 }}>Platform{'\n'}overview.</T>
      </Gutter>

      {loading && !data ? (
        <Gutter style={{ marginTop: 22 }}>
          <Loading variant="cards" />
        </Gutter>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : data ? (
        <>
          <Gutter style={{ marginTop: 22 }}>
            <Rise>
              <View style={styles.hero}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroLabel}>Total users</Text>
                  <AnimatedNumber skip={fromCache} value={data.totalUsers} style={styles.heroValue} accessibilityLabel={`${data.totalUsers} total users`} />
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                    <Pill label={`+${data.newThisWeek} this week`} icon="trending-up" bg={colors.sage} fg={colors.forest} />
                  </View>
                </View>
                <View style={{ gap: 10 }}>
                  <View style={styles.heroMini}>
                    <AnimatedNumber skip={fromCache} value={data.active} style={styles.heroMiniValue} />
                    <Text style={styles.heroMiniLabel}>Active</Text>
                  </View>
                  <View style={styles.heroMini}>
                    <AnimatedNumber skip={fromCache} value={data.suspended} style={styles.heroMiniValue} />
                    <Text style={styles.heroMiniLabel}>Suspended</Text>
                  </View>
                </View>
              </View>
            </Rise>
          </Gutter>

          <Gutter style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            {[
              { icon: 'leaf-outline' as const, value: data.gardenProfiles, label: 'Garden profiles', tint: colors.sageSoft },
              { icon: 'flower-outline' as const, value: data.flowers, label: 'Flowers in library', tint: colors.blush },
            ].map((s, i) => (
              <Rise key={s.label} index={i + 1} style={{ flex: 1 }}>
                <Card>
                  <View style={[styles.icon, { backgroundColor: s.tint }]}>
                    <Ionicons name={s.icon} size={18} color={colors.forest} />
                  </View>
                  <AnimatedNumber skip={fromCache} value={s.value} style={styles.statValue} />
                  <T variant="label" color={colors.muted}>{s.label}</T>
                </Card>
              </Rise>
            ))}
          </Gutter>

          <Gutter style={{ marginTop: 28 }}>
            <SectionHeader eyebrow="Operations" title="Bookings & orders" />
            <Card padded={false}>
              <ListRow icon="leaf-outline" title="Garden service bookings" subtitle="Gardener visits across the platform" onPress={() => router.push('/services')} />
              <ListRow icon="sparkles-outline" tint={colors.blush} title="Ceremony decor" subtitle="Decor plans and requests" onPress={() => router.push('/decor')} />
              <ListRow icon="gift-outline" tint={colors.goldSoft} title="Bouquet & gift orders" subtitle="Orders and deliveries" onPress={() => router.push('/gifts')} last />
            </Card>
          </Gutter>

          <Gutter style={{ marginTop: 28 }}>
            <SectionHeader eyebrow="Breakdown" title="Users by role" action="Manage" onAction={() => router.push('/admin/users')} />
            <Card>
              {ROLES.map((r, i) => {
                const n = data.byRole[r] ?? 0;
                return (
                  <View key={r} style={[{ paddingVertical: 11 }, i > 0 && styles.rowBorder]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={[styles.icon, { backgroundColor: ROLE_META[r].tint, width: 32, height: 32, borderRadius: 10 }]}>
                        <Ionicons name={ROLE_META[r].icon} size={15} color={colors.forest} />
                      </View>
                      <T variant="bodyStrong" style={{ flex: 1 }}>{ROLE_META[r].label}s</T>
                      <AnimatedNumber skip={fromCache} value={n} style={styles.roleValue} />
                    </View>
                    <Bar pct={(n / maxRole) * 100} index={i} />
                  </View>
                );
              })}
            </Card>
          </Gutter>

          {data.topFavorites.length > 0 && (
            <Gutter style={{ marginTop: 28 }}>
              <SectionHeader eyebrow="Engagement" title="Most-loved flowers" />
              <Card padded={false}>
                {data.topFavorites.map((f, i) => (
                  <Rise key={f.slug} index={i}>
                    <FavRow f={f} rank={i + 1} first={i === 0} onOpen={openFlower} />
                  </Rise>
                ))}
              </Card>
            </Gutter>
          )}

          <Gutter style={{ marginTop: 28 }}>
            <SectionHeader eyebrow="Latest" title="Recent sign-ups" action="All users" onAction={() => router.push('/admin/users')} />
            <Card padded={false}>
              {data.recent.map((u, i) => (
                <Rise key={u.id} index={i}>
                  <RecentRow u={u} first={i === 0} onOpen={openUser} />
                </Rise>
              ))}
            </Card>
          </Gutter>
        </>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', padding: 22, borderRadius: radius.xl, backgroundColor: colors.forest },
  // sage on forest: 10:1.
  heroLabel: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 16, letterSpacing: 1.6, color: colors.sage, textTransform: 'uppercase' },
  heroValue: { fontFamily: fonts.serif, fontSize: 60, lineHeight: 68, color: colors.onDark },
  heroMini: { width: 100, paddingVertical: 11, paddingHorizontal: 13, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.12)' },
  heroMiniValue: { fontFamily: fonts.serif, fontSize: 25, lineHeight: 30, color: colors.onDark },
  heroMiniLabel: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 17, color: colors.onDarkMuted },
  statValue: { ...typeStyles.title, fontSize: 30, lineHeight: 36, color: colors.ink, marginTop: 10 },
  roleValue: { fontFamily: fonts.serif, fontSize: 21, lineHeight: 26, color: colors.ink },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  barTrack: { height: 7, borderRadius: 4, backgroundColor: colors.surfaceAlt, marginTop: 10, overflow: 'hidden' },
  bar: { height: 7, borderRadius: 4, backgroundColor: colors.forest },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  rank: { fontFamily: fonts.serif, fontSize: 19, lineHeight: 24, width: 22, color: colors.muted, fontVariant: ['tabular-nums'] },
  favImg: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.surfaceAlt },
});
