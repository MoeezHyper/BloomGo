// Desktop browser layout. Wide windows get a sidebar with every section for the signed-in
// role and a centred content column; sign-in screens get a garden picture beside the form.
// Phones and narrow windows render the app exactly as on mobile.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname, useRouter } from 'expo-router';
import { ComponentRef, ReactNode, useEffect, useRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import { webLinkKeys } from '@/components/motion';
import { leaveScreen } from '@/lib/leaveGuard';
import { Avatar, Img, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { CONTENT_MAX, SIDEBAR_WIDTH, useWide } from '@/hooks/useWide';
import { showAlert } from '@/lib/alert';
import { heroImage } from '@/lib/api';
import { ROLE_META } from '@/lib/constants';
import type { User } from '@/lib/types';
import { colors, fonts, radius } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;
type NavItem = { label: string; href: string; icon: IconName };
type NavGroup = { title?: string; items: NavItem[] };

function navFor(user: User): NavGroup[] {
  switch (user.role) {
    case 'customer':
      return [
        {
          items: [
            { label: 'Home', href: '/customer', icon: 'home-outline' },
            { label: 'Flower library', href: '/customer/explore', icon: 'search-outline' },
            { label: 'Seasonal guide', href: '/customer/seasonal', icon: 'sunny-outline' },
            { label: 'Ask Flora', href: '/customer/assistant', icon: 'chatbubble-ellipses-outline' },
          ],
        },
        {
          title: 'Services',
          items: [
            { label: 'Garden visits', href: '/services', icon: 'leaf-outline' },
            { label: 'Ceremony decor', href: '/decor', icon: 'sparkles-outline' },
            { label: 'Bouquets & gifts', href: '/gifts', icon: 'gift-outline' },
          ],
        },
        {
          title: 'My garden',
          items: [
            { label: 'Favourites', href: '/favorites', icon: 'heart-outline' },
            { label: 'Planting calendar', href: '/calendar', icon: 'calendar-outline' },
            { label: 'Profile', href: '/customer/profile', icon: 'person-outline' },
          ],
        },
      ];
    case 'gardener':
      return [
        {
          items: [
            { label: 'Dashboard', href: '/pro', icon: 'grid-outline' },
            { label: 'Garden visits', href: '/services', icon: 'leaf-outline' },
            { label: 'Flower library', href: '/pro/explore', icon: 'search-outline' },
            { label: 'Ask Flora', href: '/pro/assistant', icon: 'chatbubble-ellipses-outline' },
            { label: 'Profile', href: '/pro/profile', icon: 'person-outline' },
          ],
        },
      ];
    case 'decorator':
      return [
        {
          items: [
            { label: 'Dashboard', href: '/pro', icon: 'grid-outline' },
            { label: 'Decor requests', href: '/decor', icon: 'sparkles-outline' },
            { label: 'Bouquet orders', href: '/gifts', icon: 'gift-outline' },
            { label: 'Flower library', href: '/pro/explore', icon: 'search-outline' },
            { label: 'Ask Flora', href: '/pro/assistant', icon: 'chatbubble-ellipses-outline' },
            { label: 'Profile', href: '/pro/profile', icon: 'person-outline' },
          ],
        },
      ];
    default:
      return [
        {
          items: [
            { label: 'Overview', href: '/admin', icon: 'stats-chart-outline' },
            { label: 'Users', href: '/admin/users', icon: 'people-outline' },
            { label: 'Flower library', href: '/admin/explore', icon: 'flower-outline' },
          ],
        },
        {
          title: 'Operations',
          items: [
            { label: 'Garden bookings', href: '/services', icon: 'leaf-outline' },
            { label: 'Decor plans', href: '/decor', icon: 'sparkles-outline' },
            { label: 'Gift orders', href: '/gifts', icon: 'gift-outline' },
          ],
        },
        { items: [{ label: 'Profile', href: '/admin/profile', icon: 'person-outline' }] },
      ];
  }
}

const profileHref = (user: User) => (user.role === 'customer' ? '/customer/profile' : user.role === 'admin' ? '/admin/profile' : '/pro/profile');

// Pages with no sidebar entry of their own light up the section they are opened from.
const RELATED: [RegExp, RegExp][] = [
  [/^\/flower\//, /\/explore$/],
  [/^\/settings\//, /\/profile$/],
  [/^\/user\//, /^\/admin\/users$/],
];

// The item whose address is the longest match for the current page. A page with no entry of its
// own keeps the section it was opened from lit (a new address while booking a visit stays under
// "Garden visits"); opened directly, it falls back to the RELATED section.
function activeHref(pathname: string, groups: NavGroup[], previous = '') {
  let best = '';
  const items = groups.flatMap((g) => g.items);
  for (const it of items) {
    if ((pathname === it.href || pathname.startsWith(it.href + '/')) && it.href.length > best.length) best = it.href;
  }
  if (best) return best;
  if (previous && items.some((it) => it.href === previous)) return previous;
  const related = RELATED.find(([page]) => page.test(pathname))?.[1];
  return (related && items.find((it) => related.test(it.href))?.href) || '';
}

function Sidebar({ user }: { user: User }) {
  const router = useRouter();
  const pathname = usePathname();
  const { signOut } = useAuth();
  const groups = navFor(user);
  const lastActive = useRef('');
  const active = activeHref(pathname, groups, lastActive.current);
  lastActive.current = active;
  const go = (href: string) => leaveScreen(() => router.navigate(href as any));
  const goHome = () => go(groups[0]!.items[0]!.href);

  return (
    // The id lets the keyboard focus ring turn white on the dark sidebar (see app/_layout).
    <View style={styles.sidebar} nativeID="app-sidebar">
      {/* A faint top-to-bottom deepening gives the flat green some depth. */}
      <LinearGradient colors={['rgba(255,255,255,0.035)', 'rgba(0,0,0,0.12)']} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <Pressable
        style={({ hovered }: any) => [styles.brand, hovered && { opacity: 0.9 }]}
        onPress={goHome}
        {...webLinkKeys(goHome)}
        accessibilityRole="link"
        accessibilityLabel={`${APP_TITLE}, home page`}
      >
        <View style={styles.brandMark}>
          <BrandMark size={40} />
        </View>
        <View style={{ flex: 1 }}>
          <T style={styles.brandName}>Smart Home Gardening</T>
          <T style={styles.brandSub}>& Decoration System</T>
        </View>
      </Pressable>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        {groups.map((g, gi) => (
          <View key={gi} style={{ marginTop: gi ? 18 : 6 }}>
            {g.title && <T style={styles.groupTitle}>{g.title.toUpperCase()}</T>}
            {g.items.map((it) => {
              const on = it.href === active;
              return (
                <Pressable
                  key={it.href}
                  onPress={() => go(it.href)}
                  {...webLinkKeys(() => go(it.href))}
                  accessibilityRole="link"
                  accessibilityLabel={it.label}
                  accessibilityState={{ selected: on }}
                  // Screen readers announce the current page (aria-selected doesn't apply to links).
                  aria-current={on ? 'page' : undefined}
                  style={({ hovered, pressed }: any) => [styles.item, on ? styles.itemOn : (hovered || pressed) && styles.itemHover, pressed && !on && styles.itemPressed]}
                >
                  {/* The current page also gets a small blush marker, so it reads at a glance. */}
                  {on && <View style={styles.itemMarker} />}
                  <Ionicons name={(on ? it.icon.replace('-outline', '') : it.icon) as IconName} size={19} color={on ? colors.white : colors.onDarkMuted} />
                  <T style={[styles.itemLabel, on && styles.itemLabelOn]} numberOfLines={1}>{it.label}</T>
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>

      <View style={styles.userCard}>
        {/* Name and avatar open the profile, as in most web apps. */}
        <Pressable
          onPress={() => go(profileHref(user))}
          {...webLinkKeys(() => go(profileHref(user)))}
          accessibilityRole="link"
          accessibilityLabel={`${user.name}, your profile`}
          style={({ hovered }: any) => [styles.userLink, hovered && { backgroundColor: 'rgba(255,255,255,0.08)' }]}
        >
          <Avatar name={user.name} color={user.avatarColor} size={38} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T style={styles.userName} numberOfLines={1}>{user.name}</T>
            <T style={styles.userRole} numberOfLines={1}>{ROLE_META[user.role]?.label ?? user.role}</T>
          </View>
        </Pressable>
        <Pressable
          onPress={() =>
            showAlert('Sign out?', 'You can sign back in at any time.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out', style: 'destructive', onPress: () => signOut() },
            ])
          }
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          style={({ hovered }: any) => [styles.signOut, hovered && { backgroundColor: 'rgba(255,255,255,0.12)' }]}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.white} />
        </Pressable>
      </View>
    </View>
  );
}

// Sign-in, sign-up and recovery on a wide screen: a garden picture on the left, the form on the right.
function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <View style={styles.authRow}>
      <View style={styles.authArt}>
        <Img large src={heroImage('rosegarden')} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['rgba(16,40,26,0.15)', 'rgba(16,40,26,0.85)']} style={StyleSheet.absoluteFill} />
        <View style={styles.authArtText}>
          <BrandMark size={64} />
          <T style={styles.authTitle}>Smart Home Gardening{'\n'}& Decoration System</T>
          <T style={styles.authBlurb}>Flowers chosen for your city and season, trusted gardeners at your door, ceremony decor and bouquets, all in one place.</T>
        </View>
      </View>
      <View style={styles.authForm}>
        <View style={{ flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center' }}>{children}</View>
      </View>
    </View>
  );
}

// Browser tab titles, so tabs and history entries say which page they are.
const APP_TITLE = 'Smart Home Gardening';
const PAGE_TITLES: [RegExp, string][] = [
  [/^\/(welcome)?$/, 'Welcome'],
  [/^\/login/, 'Sign in'],
  [/^\/register/, 'Create an account'],
  [/^\/(forgot|reset)-password/, 'Reset your password'],
  [/^\/complete-profile/, 'Complete your profile'],
  [/^\/customer$/, 'Home'],
  [/^\/pro$/, 'Dashboard'],
  [/^\/admin$/, 'Overview'],
  [/^\/admin\/users/, 'Users'],
  [/^\/user\//, 'User details'],
  [/^\/\w+\/explore/, 'Flower library'],
  [/^\/customer\/seasonal/, 'Seasonal guide'],
  [/^\/\w+\/assistant/, 'Ask Flora'],
  [/^\/\w+\/profile/, 'Profile'],
  [/^\/favorites/, 'Favourites'],
  [/^\/calendar/, 'Planting calendar'],
  [/^\/services\/book/, 'Book a garden visit'],
  [/^\/services\/success/, 'Booking sent'],
  [/^\/services\/./, 'Garden visit'],
  [/^\/services/, 'Garden visits'],
  [/^\/decor\/plan/, 'Plan a ceremony'],
  [/^\/decor\/hire/, 'Choose a decorator'],
  [/^\/decor\/./, 'Decor plan'],
  [/^\/decor/, 'Ceremony decor'],
  [/^\/gifts\/builder/, 'Bouquet builder'],
  [/^\/gifts\/checkout/, 'Checkout'],
  [/^\/gifts\/edit-card/, 'Gift card'],
  [/^\/gifts\/orders/, 'Your orders'],
  [/^\/gifts\/order\//, 'Order'],
  [/^\/gifts\/template\//, 'Bouquet'],
  [/^\/gifts/, 'Bouquets & gifts'],
  [/^\/settings\/edit-profile/, 'Personal details'],
  [/^\/settings\/address/, 'Saved addresses'],
  [/^\/settings\/password/, 'Change password'],
  [/^\/settings\/garden/, 'Your garden'],
  [/^\/settings\/professional/, 'Professional profile'],
];

function pageTitle(pathname: string) {
  const flower = pathname.match(/^\/flower\/([^/]+)/);
  if (flower) {
    const name = decodeURIComponent(flower[1]!).replace(/-/g, ' ');
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  return PAGE_TITLES.find(([re]) => re.test(pathname))?.[1];
}

// Keyboard users need to see where focus is; mouse clicks don't show the ring (:focus-visible).
// Text fields already draw their own focused border. On the dark sidebar the ring is white.
// Edge adds its own eye and clear buttons to fields, beside the app's: hide them.
const FOCUS_CSS = `
:focus-visible { outline: 2px solid ${colors.forest}; outline-offset: 2px; }
input:focus-visible, textarea:focus-visible { outline: none; }
input::-ms-reveal, input::-ms-clear { display: none; }
#app-sidebar :focus-visible { outline-color: ${colors.white}; outline-offset: -2px; }
`;

// navLabel: the sidebar's name for this page, so the tab and the highlighted item agree.
function useWebDocument(pathname: string, navLabel?: string) {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || document.getElementById('app-focus-style')) return;
    const style = document.createElement('style');
    style.id = 'app-focus-style';
    style.textContent = FOCUS_CSS;
    document.head.appendChild(style);
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const title = navLabel ?? pageTitle(pathname);
    document.title = title ? `${title} · ${APP_TITLE}` : APP_TITLE;
  }, [pathname, navLabel]);
}

// The content column is narrower than the window, so the mouse wheel over the empty space
// either side of it would do nothing. Scroll whatever is scrollable under the column instead.
function forwardWheel(column: HTMLElement | null, e: WheelEvent) {
  if (!column || column.contains(e.target as Node)) return;
  const r = column.getBoundingClientRect();
  if (e.clientY < r.top || e.clientY > r.bottom) return;
  let el = document.elementFromPoint(r.left + r.width / 2, e.clientY) as HTMLElement | null;
  for (; el && el !== column.parentElement; el = el.parentElement) {
    const oy = getComputedStyle(el).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) {
      el.scrollBy({ top: e.deltaY, left: 0 });
      return;
    }
  }
}

export function WebShell({ children }: { children: ReactNode }) {
  const wide = useWide();
  const { user } = useAuth();
  const pathname = usePathname();
  const column = useRef<ComponentRef<typeof View>>(null);
  useWebDocument(pathname, user ? navFor(user).flatMap((g) => g.items).find((it) => it.href === pathname)?.label : undefined);
  if (!wide) return <>{children}</>;

  if (!user) {
    // The welcome page is already a full-screen picture.
    if (pathname === '/' || pathname === '/welcome' || pathname === '/google-auth') return <>{children}</>;
    return <AuthFrame>{children}</AuthFrame>;
  }

  return (
    <View style={styles.row}>
      <Sidebar user={user} />
      <View style={styles.main} {...({ onWheel: (e: { nativeEvent: WheelEvent }) => forwardWheel(column.current as unknown as HTMLElement, e.nativeEvent) } as object)}>
        <View ref={column} style={styles.column}>
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', backgroundColor: colors.bg },
  main: { flex: 1, backgroundColor: colors.bg },
  column: { flex: 1, width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center' },
  sidebar: { width: SIDEBAR_WIDTH, backgroundColor: colors.forest, paddingHorizontal: 14, paddingTop: 20, paddingBottom: 14, overflow: 'hidden' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingBottom: 18, marginBottom: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.12)' },
  brandMark: { width: 44, height: 44, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  brandName: { fontFamily: fonts.serif, fontSize: 17, color: colors.white, lineHeight: 20 },
  brandSub: { fontFamily: fonts.medium, fontSize: 11.5, color: '#C9D6CC', letterSpacing: 0.3 },
  groupTitle: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1.2, color: '#9FB5A6', paddingHorizontal: 12, marginBottom: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.md, marginBottom: 2 },
  itemHover: { backgroundColor: 'rgba(255,255,255,0.08)' },
  itemPressed: { backgroundColor: 'rgba(255,255,255,0.12)' },
  itemOn: { backgroundColor: 'rgba(255,255,255,0.15)' },
  itemMarker: { position: 'absolute', left: 0, top: 11, bottom: 11, width: 3, borderTopRightRadius: 3, borderBottomRightRadius: 3, backgroundColor: colors.blushDeep },
  itemLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 14.5, color: '#DCE6DF' },
  itemLabelOn: { color: colors.white, fontFamily: fonts.semibold },
  userCard: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6, borderRadius: radius.lg, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  userLink: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 4, borderRadius: radius.md },
  userName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.white },
  userRole: { fontFamily: fonts.regular, fontSize: 12, color: '#C9D6CC' },
  signOut: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  authRow: { flex: 1, flexDirection: 'row', backgroundColor: colors.bg },
  authArt: { flex: 1, overflow: 'hidden', justifyContent: 'flex-end' },
  authArtText: { padding: 48, gap: 14, maxWidth: 620 },
  authTitle: { fontFamily: fonts.serif, fontSize: 40, lineHeight: 46, color: colors.white },
  authBlurb: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24, color: '#E4ECE6' },
  authForm: { width: 600, backgroundColor: colors.bg, paddingHorizontal: 40 },
});
