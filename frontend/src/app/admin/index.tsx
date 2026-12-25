import { Ionicons } from '@expo/vector-icons';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { memo, type ReactNode, useCallback, useEffect } from 'react';
import { Platform, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Gutter, ListRow, Page } from '@/components/layout';
import { Animated, AnimatedNumber, EASE_OUT, enterDelay, Rise, useReducedMotion } from '@/components/motion';
import { Avatar, Card, ErrorState, Img, Loading, Pill, SectionHeader, T, Tap, typeStyles } from '@/components/ui';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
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
  // Missing only while an older cached reply is on screen.
  operations?: {
    bookings: { total: number; open: number; waiting: number; completed: number };
    decor: { plans: number; requests: number; pending: number; accepted: number; completed: number };
    gifts: { total: number; open: number; placed: number; delivered: number };
  };
  topFavorites: { slug: string; name: string; image: string; count: number }[];
  recent: User[];
};

type IconName = keyof typeof Ionicons.glyphMap;

const ROLES: Role[] = ['customer', 'gardener', 'decorator', 'admin'];
const ROLE_PLURAL: Record<Role, string> = { customer: 'Home owners', gardener: 'Gardeners', decorator: 'Decorators', admin: 'Administrators' };
const wrapAnywhere = Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as object) : null;
const breakable = (email: string) => email.replace(/([@.])/g, '$1\u200B');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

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
      hover="row"
      accessibilityRole="button"
      accessibilityLabel={`${rank}. ${f.name}, ${plural(f.count, 'favourite')}`}
    >
      <Text style={styles.rank}>{rank}</Text>
      <Img src={f.image} style={styles.favImg} accessibilityIgnoresInvertColors />
      <T variant="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>{f.name}</T>
      <Pill label={`${f.count}`} icon="heart" bg={colors.blush} fg={colors.ink} style={styles.centerPill} />
    </Tap>
  );
});

const RecentRow = memo(function RecentRow({ u, first, wide, onOpen }: { u: User; first: boolean; wide: boolean; onOpen: (id: string) => void }) {
  const suspended = u.status === 'suspended';
  const badge = suspended && <Pill label="Suspended" icon="ban" bg={colors.dangerSoft} fg={colors.danger} style={wide ? styles.centerPill : { marginTop: 5 }} />;
  return (
    <Tap
      onPressIn={() => prefetch(`/admin/users/${u.id}`)}
      onPress={() => onOpen(u.id)}
      style={[styles.row, !first && styles.rowBorder]}
      scaleTo={0.985}
      hover="row"
      accessibilityRole="button"
      accessibilityLabel={`${u.name}, ${ROLE_META[u.role].label}${suspended ? ', suspended' : ''}`}
    >
      <Avatar name={u.name} color={u.avatarColor} size={40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="bodyStrong" numberOfLines={wide ? 2 : 1} style={wrapAnywhere}>{u.name}</T>
        <T variant="caption" numberOfLines={1} style={wrapAnywhere}>
          {wide ? `${breakable(u.email)} · ` : ''}Joined {new Date(u.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
        </T>
        {/* Phones: under the date, so the name and date keep a full line each. */}
        {!wide && badge}
      </View>
      {wide && badge}
      <Pill label={ROLE_META[u.role].label} bg={ROLE_META[u.role].tint} style={styles.centerPill} />
    </Tap>
  );
});

// One live-operations card (desktop): open work, the total, and what needs attention.
function OpCard({ icon, tint, title, open, total, note, onPress, index }: { icon: IconName; tint: string; title: string; open: number; total: number; note: string; onPress: () => void; index: number }) {
  return (
    <Rise index={index} style={{ flex: 1 }}>
      <Card onPress={onPress} style={styles.opCard}>
        <View style={styles.opHead}>
          <View style={[styles.icon, { backgroundColor: tint }]}>
            <Ionicons name={icon} size={18} color={colors.forest} />
          </View>
          <Ionicons name="arrow-forward" size={17} color={colors.faint} style={{ transform: [{ rotate: '-45deg' }] }} />
        </View>
        <T variant="subheading" style={{ marginTop: 14 }}>{title}</T>
        <View style={styles.opNumbers}>
          <Text style={styles.opValue}>{open}</Text>
          <T variant="label" color={colors.muted} style={{ marginBottom: 6 }}>open of {total}</T>
        </View>
        <T variant="caption" color={colors.text} style={{ marginTop: 2 }}>{note}</T>
      </Card>
    </Rise>
  );
}

function Mini({ value, label, skip, onPress, wide }: { value: number; label: string; skip: boolean; onPress?: () => void; wide: boolean }) {
  const body = (
    <>
      <AnimatedNumber skip={skip} value={value} style={styles.heroMiniValue} />
      <Text style={styles.heroMiniLabel} numberOfLines={1}>{label}</Text>
    </>
  );
  const style = [styles.heroMini, wide && styles.heroMiniWide];
  return onPress ? (
    <Tap onPress={onPress} style={style} scaleTo={0.97} hover="clearLight" accessibilityRole="button" accessibilityLabel={`${value} ${label.toLowerCase()}, view list`}>
      {body}
    </Tap>
  ) : (
    <View style={style}>{body}</View>
  );
}

// Two cards side by side on a wide screen, stacked on a phone.
function Pair({ wide, children, style }: { wide: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <Gutter style={[wide ? styles.pairWide : styles.pairStack, style]}>{children}</Gutter>;
}

export default function AdminOverview() {
  const router = useRouter();
  const wide = useWide();
  const { data, loading, error, refresh, refreshing, revalidate, fromCache } = useFetch<Stats>('/admin/stats');
  useFocusEffect(
    useCallback(() => {
      revalidate();
    }, [revalidate])
  );
  const openFlower = useCallback((slug: string) => router.push(`/flower/${slug}`), [router]);
  const openUser = useCallback((id: string) => router.push(`/user/${id}`), [router]);
  const openUsers = useCallback((params?: { role?: Role; status?: 'suspended' }) => router.push({ pathname: '/admin/users', params } as Href), [router]);

  const maxRole = data ? Math.max(1, ...ROLES.map((r) => data.byRole[r] ?? 0)) : 1;
  const ops = data?.operations;
  const opItems = ops
    ? [
        {
          icon: 'leaf-outline' as const,
          tint: colors.sageSoft,
          title: 'Garden bookings',
          subtitle: 'Gardener visits across the platform',
          open: ops.bookings.open,
          total: ops.bookings.total,
          short: ops.bookings.waiting ? `${ops.bookings.waiting} to confirm` : `${ops.bookings.completed} completed`,
          note: ops.bookings.waiting ? `${ops.bookings.waiting} awaiting a gardener’s confirmation` : `${ops.bookings.completed} completed so far`,
          href: '/services' as const,
        },
        {
          icon: 'sparkles-outline' as const,
          tint: colors.blush,
          title: 'Ceremony decor',
          subtitle: 'Decor plans and decorator requests',
          open: ops.decor.pending + ops.decor.accepted,
          total: ops.decor.requests,
          short: ops.decor.pending ? `${ops.decor.pending} awaiting a reply` : plural(ops.decor.plans, 'saved plan'),
          note: ops.decor.pending ? `${ops.decor.pending} awaiting a decorator’s reply · ${plural(ops.decor.plans, 'plan')}` : `${plural(ops.decor.plans, 'saved plan')}`,
          href: '/decor' as const,
        },
        {
          icon: 'gift-outline' as const,
          tint: colors.goldSoft,
          title: 'Bouquet & gift orders',
          subtitle: 'Orders and deliveries',
          open: ops.gifts.open,
          total: ops.gifts.total,
          short: ops.gifts.placed ? `${ops.gifts.placed} to prepare` : `${ops.gifts.delivered} delivered`,
          note: ops.gifts.placed ? `${plural(ops.gifts.placed, 'new order')} to prepare` : `${ops.gifts.delivered} delivered so far`,
          href: '/gifts' as const,
        },
      ]
    : null;

  return (
    <Page tabBar refreshing={refreshing} onRefresh={refresh}>
      <Gutter>
        <T variant="eyebrow">{greeting()} · Admin</T>
        <T variant="display" style={{ marginTop: 6 }}>{wide ? 'Platform overview.' : 'Platform\noverview.'}</T>
        {wide && (
          <T variant="body" color={colors.muted} style={{ marginTop: 6 }}>
            People, bookings and orders across the whole platform.
          </T>
        )}
      </Gutter>

      {loading && !data ? (
        <Gutter style={{ marginTop: 22 }}>
          <Loading variant="cards" />
        </Gutter>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : data ? (
        <>
          <Pair wide={wide} style={{ marginTop: 22 }}>
            <Rise style={wide ? { flex: 2 } : undefined}>
              <View style={[styles.hero, wide && styles.heroWide]}>
                <View style={{ flex: wide ? undefined : 1 }}>
                  <Text style={styles.heroLabel}>Total users</Text>
                  <AnimatedNumber skip={fromCache} value={data.totalUsers} style={styles.heroValue} accessibilityLabel={`${data.totalUsers} total users`} />
                  <View style={{ flexDirection: 'row', marginTop: 8 }}>
                    <Pill label={`+${data.newThisWeek} this week`} icon="trending-up" bg={colors.sage} fg={colors.forest} />
                  </View>
                </View>
                <View style={wide ? styles.heroMinisWide : { gap: 10 }}>
                  <Mini value={data.active} label="Active" skip={fromCache} wide={wide} />
                  <Mini value={data.suspended} label="Suspended" skip={fromCache} wide={wide} onPress={data.suspended ? () => openUsers({ status: 'suspended' }) : undefined} />
                  {wide && <Mini value={data.byRole.gardener + data.byRole.decorator} label="Professionals" skip={fromCache} wide={wide} />}
                </View>
              </View>
            </Rise>

            <View style={wide ? styles.tilesWide : styles.tilesRow}>
              {[
                { icon: 'leaf-outline' as const, value: data.gardenProfiles, label: 'Garden profiles', tint: colors.sageSoft },
                { icon: 'flower-outline' as const, value: data.flowers, label: 'Flowers in library', tint: colors.blush, onPress: () => router.push('/admin/explore') },
              ].map((s, i) => (
                <Rise key={s.label} index={i + 1} style={{ flex: 1 }}>
                  <Card onPress={s.onPress} style={[styles.tile, wide && styles.tileWide]}>
                    <View style={[styles.icon, { backgroundColor: s.tint }, wide && styles.iconSmall]}>
                      <Ionicons name={s.icon} size={wide ? 16 : 18} color={colors.forest} />
                    </View>
                    <View style={wide ? { flex: 1 } : undefined}>
                      <AnimatedNumber skip={fromCache} value={s.value} style={[styles.statValue, wide && { marginTop: 0 }]} />
                      <T variant="label" color={colors.muted}>{s.label}</T>
                    </View>
                  </Card>
                </Rise>
              ))}
            </View>
          </Pair>

          <Gutter style={{ marginTop: 28 }}>
            <SectionHeader eyebrow="Operations" title="Bookings & orders" />
            {wide && opItems ? (
              <View style={styles.opRow}>
                {opItems.map((o, i) => (
                  <OpCard key={o.title} index={i} icon={o.icon} tint={o.tint} title={o.title} open={o.open} total={o.total} note={o.note} onPress={() => router.push(o.href)} />
                ))}
              </View>
            ) : (
              <Card padded={false}>
                {(opItems ?? [
                  { icon: 'leaf-outline' as const, tint: colors.sageSoft, title: 'Garden bookings', subtitle: 'Gardener visits across the platform', href: '/services' as const, open: undefined },
                  { icon: 'sparkles-outline' as const, tint: colors.blush, title: 'Ceremony decor', subtitle: 'Decor plans and decorator requests', href: '/decor' as const, open: undefined },
                  { icon: 'gift-outline' as const, tint: colors.goldSoft, title: 'Bouquet & gift orders', subtitle: 'Orders and deliveries', href: '/gifts' as const, open: undefined },
                ]).map((o, i) => (
                  <ListRow
                    key={o.title}
                    icon={o.icon}
                    tint={o.tint}
                    title={o.title}
                    // Phones: the row keeps one line under the title, so the short note.
                    subtitle={'short' in o ? o.short : o.subtitle}
                    onPress={() => router.push(o.href)}
                    last={i === 2}
                    right={
                      o.open !== undefined ? (
                        <View style={styles.rowRight}>
                          <View style={[styles.countBadge, !o.open && { backgroundColor: colors.surfaceAlt }]}>
                            <Text style={[styles.countText, !o.open && { color: colors.muted }]}>{o.open} open</Text>
                          </View>
                          <Ionicons name="chevron-forward" size={18} color={colors.faint} />
                        </View>
                      ) : undefined
                    }
                  />
                ))}
              </Card>
            )}
          </Gutter>

          {/* Stacked on a phone these are two sections, so they get the gap of every other section. */}
          <Pair wide={wide} style={[{ marginTop: 28 }, !wide && { gap: 28 }]}>
            <View style={wide ? { flex: 1 } : undefined}>
              <SectionHeader eyebrow="Breakdown" title="Users by role" action="Manage" onAction={() => openUsers()} />
              <Card padded={false} style={wide ? { flex: 1 } : undefined}>
                {ROLES.map((r, i) => {
                  const n = data.byRole[r] ?? 0;
                  return (
                    <Tap
                      key={r}
                      onPress={() => openUsers({ role: r })}
                      hover="row"
                      scaleTo={0.99}
                      accessibilityRole="button"
                      accessibilityLabel={`${ROLE_PLURAL[r]}: ${n}. View list`}
                      style={[styles.roleRow, i > 0 && styles.rowBorder]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <View style={[styles.icon, styles.iconSmall, { backgroundColor: ROLE_META[r].tint }]}>
                          <Ionicons name={ROLE_META[r].icon} size={15} color={colors.forest} />
                        </View>
                        <T variant="bodyStrong" style={{ flex: 1 }}>{ROLE_PLURAL[r]}</T>
                        <AnimatedNumber skip={fromCache} value={n} style={styles.roleValue} />
                      </View>
                      <Bar pct={(n / maxRole) * 100} index={i} />
                    </Tap>
                  );
                })}
              </Card>
            </View>

            <View style={wide ? { flex: 1 } : undefined}>
              <SectionHeader eyebrow="Engagement" title="Most-loved flowers" action={wide ? undefined : 'Library'} onAction={() => router.push('/admin/explore')} />
              <Card padded={false} style={wide ? { flex: 1 } : undefined}>
                {data.topFavorites.length ? (
                  data.topFavorites.map((f, i) => (
                    <Rise key={f.slug} index={i}>
                      <FavRow f={f} rank={i + 1} first={i === 0} onOpen={openFlower} />
                    </Rise>
                  ))
                ) : (
                  <View style={styles.emptyCard}>
                    <Ionicons name="heart-outline" size={22} color={colors.faint} />
                    <T variant="caption" center>No favourites yet. Flowers people save will rank here.</T>
                  </View>
                )}
              </Card>
            </View>
          </Pair>

          <Gutter style={{ marginTop: 28 }}>
            <SectionHeader eyebrow="Latest" title="Recent sign-ups" action="All users" onAction={() => openUsers()} />
            <Card padded={false}>
              {data.recent.map((u, i) => (
                <Rise key={u.id} index={i}>
                  <RecentRow u={u} first={i === 0} wide={wide} onOpen={openUser} />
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
  pairWide: { flexDirection: 'row', alignItems: 'stretch', gap: 16 },
  pairStack: { gap: 12 },
  hero: { flexDirection: 'row', alignItems: 'center', padding: 22, borderRadius: radius.xl, backgroundColor: colors.forest },
  heroWide: { flex: 1, flexDirection: 'column', alignItems: 'stretch', justifyContent: 'space-between', gap: 20, padding: 26 },
  // sage on forest: 10:1.
  heroLabel: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 16, letterSpacing: 1.6, color: colors.sage, textTransform: 'uppercase' },
  heroValue: { fontFamily: fonts.serif, fontSize: 60, lineHeight: 68, color: colors.onDark },
  heroMini: { width: 100, paddingVertical: 11, paddingHorizontal: 13, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.12)' },
  heroMiniWide: { width: undefined, flex: 1 },
  heroMinisWide: { flexDirection: 'row', gap: 10 },
  heroMiniValue: { fontFamily: fonts.serif, fontSize: 25, lineHeight: 30, color: colors.onDark },
  heroMiniLabel: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 17, color: colors.onDarkMuted },
  tilesRow: { flexDirection: 'row', gap: 10 },
  tilesWide: { flex: 1, gap: 16 },
  tile: { flex: 1 },
  tileWide: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  statValue: { ...typeStyles.title, fontSize: 30, lineHeight: 36, color: colors.ink, marginTop: 10 },
  roleValue: { fontFamily: fonts.serif, fontSize: 21, lineHeight: 26, color: colors.ink, fontVariant: ['tabular-nums'] },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  iconSmall: { width: 32, height: 32, borderRadius: 10 },
  barTrack: { height: 7, borderRadius: 4, backgroundColor: colors.surfaceAlt, marginTop: 10, overflow: 'hidden' },
  bar: { height: 7, borderRadius: 4, backgroundColor: colors.forest },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  roleRow: { paddingVertical: 13, paddingHorizontal: 16 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  countBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.sage },
  countText: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 17, color: colors.forest, fontVariant: ['tabular-nums'] },
  opRow: { flexDirection: 'row', gap: 16 },
  opCard: { flex: 1, padding: 20 },
  opHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  opNumbers: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 6 },
  opValue: { fontFamily: fonts.serif, fontSize: 40, lineHeight: 46, color: colors.ink, fontVariant: ['tabular-nums'] },
  rank: { fontFamily: fonts.serif, fontSize: 19, lineHeight: 24, width: 22, color: colors.muted, fontVariant: ['tabular-nums'] },
  favImg: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.surfaceAlt },
  // Pills sit at the top of their row by default, which reads as raised beside a line of text.
  centerPill: { alignSelf: 'center' },
  emptyCard: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 28 },
});
