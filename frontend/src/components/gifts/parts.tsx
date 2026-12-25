// Building blocks for the Bouquet & Gift Builder screens.
import { Ionicons } from '@expo/vector-icons';
import { memo, ReactNode, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, type ScrollViewInstance, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { AnimatedNumber, Crossfade, Rise } from '@/components/motion';
import { Page, TopBar } from '@/components/layout';
import { Card, EmptyState, IconButton, Pill, T, Tap, typeStyles } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useWide } from '@/hooks/useWide';
import { prefetch } from '@/lib/cache';
import {
  addDays,
  CARD_LOOK,
  dayParts,
  DeliveryWindow,
  formatDateTime,
  formatPKR,
  GiftCard,
  GiftOrder,
  GiftStatus,
  Quote,
  relativeDay,
  Schedule,
  STATUS_META,
  STEPS,
  WindowKey,
} from '@/lib/gifts';
import { colors, fonts, radius } from '@/theme';
import { BouquetPreview } from './BouquetPreview';

// Ordering screens opened by link from an account that can't order. Points to that role's own page.
export function HomeOwnersOnly({ title }: { title: string }) {
  const router = useRouter();
  const { user } = useAuth();
  if (!user) return null;
  const gardener = user.role === 'gardener';
  return (
    <Page>
      <TopBar title={title} />
      <EmptyState
        icon="lock-closed-outline"
        title="For home owners"
        text="Only home owners can order bouquets."
        action={gardener ? 'Go to garden visits' : 'Go to bouquet orders'}
        onAction={() => router.replace(gardener ? '/services' : '/gifts')}
      />
    </Page>
  );
}

export function StatusPill({ status, style }: { status: GiftStatus; style?: StyleProp<ViewStyle> }) {
  const m = STATUS_META[status];
  return <Pill label={m.label} icon={m.icon} bg={m.bg} fg={m.fg} style={style} />;
}

// ---------- Greeting card ----------
function Sprig({ color }: { color: string }) {
  return (
    <Svg width={54} height={54} viewBox="0 0 54 54">
      <Path d="M6 50 C18 38 30 24 46 6" stroke={color} strokeWidth={1.4} fill="none" strokeLinecap="round" />
      <Path d="M16 40 C10 36 9 30 12 26 C17 29 18 35 16 40 Z M24 31 C30 30 34 33 35 37 C30 38 26 36 24 31 Z M28 26 C23 22 22 16 25 12 C30 16 30 22 28 26 Z M36 17 C41 16 45 18 46 22 C41 23 38 21 36 17 Z" fill={color} opacity={0.75} />
    </Svg>
  );
}

// The whole card is shown on every platform: the florist copies it out by hand (up to 250
// characters). Browsers don't break a very long word on their own, so let it wrap there too.
const BREAK_WORDS = Platform.OS === 'web' ? ({ wordBreak: 'break-word' } as object) : null;

export function CardPreview({ card, style }: { card: Partial<GiftCard> & { style: string }; style?: StyleProp<ViewStyle> }) {
  const look = CARD_LOOK[card.style] ?? CARD_LOOK.classic!;
  const empty = !card.message?.trim();
  // A new card style fades in (like turning over a fresh card); typing doesn't animate.
  return (
    <Crossfade contentKey={card.style} style={style}>
    <View style={[styles.card, { backgroundColor: look.bg, borderColor: look.edge }]}>
      {card.style === 'classic' && <View pointerEvents="none" style={[styles.cardInner, { borderColor: look.edge }]} />}
      {card.style === 'botanical' && (
        <View pointerEvents="none" style={{ position: 'absolute', right: 6, top: 6, opacity: 0.9 }}>
          <Sprig color={look.accent} />
        </View>
      )}
      {card.style === 'blush' && <View pointerEvents="none" style={[styles.blushArc, { backgroundColor: look.edge }]} />}
      <T style={[styles.cardTo, BREAK_WORDS, { color: look.label }]}>
        {card.to?.trim() ? `For ${card.to.trim()}` : 'For someone special'}
      </T>
      <T style={[styles.cardMsg, BREAK_WORDS, { color: empty ? colors.muted : look.ink }, card.style === 'blush' && { fontFamily: fonts.serifItalic }]}>
        {empty ? 'Your message will appear here.' : card.message!.trim()}
      </T>
      <T style={[styles.cardFrom, BREAK_WORDS, { color: look.ink }]}>
        {card.from?.trim() ? `With love, ${card.from.trim()}` : 'With love'}
      </T>
    </View>
    </Crossfade>
  );
}

// ---------- Delivery date and window ----------
const DAY_W = 64;

export function DateStrip({ schedule, value, onChange, from }: { schedule: Schedule; value: string; onChange: (d: string) => void; from?: string }) {
  const start = from && from > schedule.earliest ? from : schedule.earliest;
  const days: string[] = [];
  for (let d = start; d <= schedule.latest; d = addDays(d, 1)) days.push(d);
  const ref = useRef<ScrollViewInstance>(null);
  const wide = useWide();
  // Desktop: a mouse can't easily scroll sideways, so arrows page through the days.
  const [view, setView] = useState({ x: 0, w: 0, content: 0 });
  const index = Math.max(0, days.indexOf(value));
  useEffect(() => {
    const t = setTimeout(() => ref.current?.scrollTo({ x: Math.max(0, index * (DAY_W + 8) - 40), animated: false }), 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const page = (dir: 1 | -1) => {
    const step = Math.max(DAY_W + 8, Math.floor((view.w - 40) / (DAY_W + 8)) * (DAY_W + 8));
    ref.current?.scrollTo({ x: Math.max(0, Math.min(view.content - view.w, view.x + dir * step)), animated: true });
  };
  const strip = (
    <ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
      style={wide ? { flex: 1 } : undefined}
      scrollEventThrottle={32}
      onLayout={wide ? (e) => { const w = e.nativeEvent.layout.width; setView((v) => (v.w === w ? v : { ...v, w })); } : undefined}
      onContentSizeChange={wide ? (cw) => setView((v) => (v.content === cw ? v : { ...v, content: cw })) : undefined}
      onScroll={wide ? (e) => { const x = e.nativeEvent.contentOffset.x; setView((v) => (Math.abs(v.x - x) < 1 ? v : { ...v, x })); } : undefined}
    >
      {days.map((d) => {
        const p = dayParts(d);
        const active = d === value;
        const rel = relativeDay(d, schedule.today);
        return (
          <Tap key={d} onPress={() => onChange(d)} scaleTo={0.94} style={[styles.day, active && styles.dayActive]} accessibilityRole="button" accessibilityLabel={`${rel === 'Today' || rel === 'Tomorrow' ? `${rel}, ` : ''}${p.weekday} ${p.date} ${p.month}`} accessibilityState={{ selected: active }}>
            <T style={[styles.dayTop, active && { color: colors.onDarkMuted }]} numberOfLines={1}>{rel === 'Today' || rel === 'Tomorrow' ? rel : p.weekday}</T>
            <T style={[styles.dayNum, active && { color: colors.onDark }]}>{p.date}</T>
            <T style={[styles.dayTop, active && { color: colors.onDarkMuted }]}>{p.month}</T>
          </Tap>
        );
      })}
    </ScrollView>
  );
  if (!wide) return strip;
  const atStart = view.x <= 2;
  const atEnd = view.content > 0 && view.x >= view.content - view.w - 2;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <IconButton icon="chevron-back" size={34} onPress={() => page(-1)} disabled={atStart} accessibilityLabel="Earlier dates" />
      {strip}
      <IconButton icon="chevron-forward" size={34} onPress={() => page(1)} disabled={atEnd} accessibilityLabel="Later dates" />
    </View>
  );
}

export function WindowPicker({ windows, schedule, date, value, onChange }: { windows: DeliveryWindow[]; schedule: Schedule; date: string; value: WindowKey | null; onChange: (w: WindowKey) => void }) {
  // Three tiles side by side when there is room; on a narrow phone card they become rows, so
  // "Afternoon" and "9 AM – 12 PM" never break mid-word.
  const [w, setW] = useState(0);
  const rows = w > 0 && (w - 16) / 3 < 100;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: rows ? 'column' : 'row', gap: 8 }}>
      {windows.map((win) => {
        const closed = date === schedule.today && !schedule.todayWindows.includes(win.key);
        const active = value === win.key && !closed;
        const icon = win.key === 'morning' ? 'sunny-outline' : win.key === 'afternoon' ? 'partly-sunny-outline' : 'moon-outline';
        return (
          <Tap key={win.key} disabled={closed} onPress={() => onChange(win.key)} scaleTo={0.97} haptic={!closed} style={[styles.window, rows && styles.windowRow, active && styles.windowActive, closed && styles.windowClosed]} accessibilityRole="radio" accessibilityLabel={`${win.label}, ${closed ? 'too soon' : win.range}`} accessibilityState={{ selected: active, disabled: closed }}>
            <Ionicons name={icon} size={18} color={active ? colors.onDark : closed ? colors.faint : colors.forest} />
            <T style={[styles.windowLabel, rows && { flex: 1 }, active && { color: colors.onDark }, closed && { color: colors.muted }]}>{win.label}</T>
            <T style={[styles.windowRange, active && { color: colors.onDarkMuted }]}>{closed ? 'Too soon' : win.range}</T>
          </Tap>
        );
      })}
    </View>
  );
}

// ---------- Price breakdown ----------
export function PriceBreakdown({ quote, style }: { quote: Quote; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      {quote.items.map((i) => {
        // "Luxe black" on its own doesn't say what it is.
        const detail = i.detail || (i.group === 'wrapping' ? 'Wrapping' : '');
        return (
          <View key={`${i.group}:${i.key}`} style={styles.priceRow}>
            <View style={{ flex: 1 }}>
              <T variant="label" color={colors.ink}>{i.label}</T>
              {!!detail && <T variant="caption">{detail}</T>}
            </View>
            <T variant="label" color={i.amount === 0 ? colors.forest : colors.ink} style={styles.tabular}>{i.amount === 0 ? 'Included' : formatPKR(i.amount)}</T>
          </View>
        );
      })}
      <View style={[styles.priceRow, styles.totalRow]}>
        <T variant="subheading">Total</T>
        <AnimatedNumber value={quote.total} format={formatPKR} style={[typeStyles.subheading, { fontSize: 18 }]} />
      </View>
    </View>
  );
}

// ---------- Status timeline ----------
export function StatusTimeline({ order }: { order: GiftOrder }) {
  const at = (s: GiftStatus) => order.timeline.find((t) => t.status === s);
  const cancelled = order.status === 'cancelled';
  const steps: GiftStatus[] = cancelled ? [...STEPS.filter((s) => at(s)), 'cancelled'] : STEPS;
  const currentIndex = steps.indexOf(order.status);
  return (
    <View>
      {steps.map((s, i) => {
        const done = i <= currentIndex;
        const entry = at(s);
        const m = STATUS_META[s];
        const last = i === steps.length - 1;
        const tone = s === 'cancelled' ? colors.danger : colors.forest;
        return (
          <Rise key={s} index={i} style={{ flexDirection: 'row', gap: 14 }}>
            <View style={{ alignItems: 'center', width: 28 }}>
              <View style={[styles.dot, done ? { backgroundColor: tone, borderColor: tone } : null]}>
                {done && <Ionicons name={s === 'cancelled' ? 'close' : 'checkmark'} size={14} color={colors.white} />}
              </View>
              {!last && <View style={[styles.rail, i < currentIndex && { backgroundColor: colors.forest }]} />}
            </View>
            <View style={{ flex: 1, paddingBottom: last ? 0 : 18 }}>
              <T variant={i === currentIndex ? 'subheading' : 'bodyStrong'} color={done ? (s === 'cancelled' ? colors.danger : colors.ink) : colors.muted}>{m.label}</T>
              {entry ? (
                <T variant="caption">
                  {formatDateTime(entry.at)}
                  {entry.by ? ` · ${entry.by}` : ''}
                </T>
              ) : (
                <T variant="caption" color={colors.muted}>Waiting</T>
              )}
            </View>
          </Rise>
        );
      })}
    </View>
  );
}

// ---------- List items ----------
// Pressing in warms the order detail. Memoised on the order object (cached lists keep the same
// objects when nothing changed); rows with an action slot always re-render.
export const OrderRow = memo(OrderRowImpl, (a, b) => !a.action && !b.action && a.order === b.order && a.today === b.today && a.showCustomer === b.showCustomer && a.flagNoFlorist === b.flagNoFlorist);

function OrderRowImpl({ order, today, onPress, showCustomer, flagNoFlorist, action }: { order: GiftOrder; today?: string; onPress: () => void; showCustomer?: boolean; flagNoFlorist?: boolean; action?: ReactNode }) {
  const open = { onPress, onPressIn: () => prefetch(`/gifts/orders/${order.id}`), scaleTo: 0.98, accessibilityRole: 'button' } as const;
  const row = (
        <View style={{ flexDirection: 'row', gap: 14 }}>
          <View style={styles.thumb}>
            <BouquetPreview design={order.design} width={72} lite />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <T variant="caption" color={colors.text} style={{ fontFamily: fonts.semibold, letterSpacing: 0.3 }}>{order.code}</T>
              <StatusPill status={order.status} />
            </View>
            {/* The price sits beside the title so the delivery line below has room for the full date. */}
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 4 }}>
              <T variant="subheading" numberOfLines={1} style={{ flex: 1 }}>{order.title}</T>
              <T variant="label" color={colors.ink} style={[styles.tabular, { fontFamily: fonts.semibold }]}>{formatPKR(order.price.total)}</T>
            </View>
            <T variant="caption" numberOfLines={1}>
              For {order.recipient.name} · {order.address.area}, {order.address.cityName}
            </T>
            {showCustomer && order.customer && (
              <T variant="caption" numberOfLines={1}>From {order.customer.name}</T>
            )}
            {flagNoFlorist && !order.florist && STEPS.indexOf(order.status) >= 0 && order.status !== 'delivered' && (
              <Pill label="No florist" icon="alert-circle-outline" bg={colors.goldSoft} fg={colors.goldText} style={{ alignSelf: 'flex-start', marginTop: 6 }} />
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
              <Ionicons name={order.overdue ? 'alert-circle-outline' : 'calendar-outline'} size={14} color={order.overdue ? colors.danger : colors.forest} />
              <T variant="label" color={order.overdue ? colors.danger : colors.forest} style={{ flex: 1 }} numberOfLines={1}>
                {order.overdue ? 'Overdue · ' : ''}{relativeDay(order.delivery.date, today)} · {order.delivery.windowLabel.split(',')[0]}
              </T>
            </View>
          </View>
        </View>
  );
  // A button inside the row sits beside the tappable part, so a keyboard or screen reader can reach both.
  if (action) {
    return (
      <Card padded={false} style={{ padding: 14 }}>
        <Tap {...open}>{row}</Tap>
        {action}
      </Card>
    );
  }
  return (
    <Tap {...open}>
      <Card padded={false} style={{ padding: 14 }}>{row}</Card>
    </Tap>
  );
}

const TINTS = ['#F6E7E1', '#EDF3EA', '#F5EEDD', '#EEE9F3', '#E8F0F2'];

export function BouquetTile({ title, subtitle, price, design, width, index = 0, onPress, onPressIn, badge, right }: { title: string; subtitle?: string; price: number; design: GiftOrder['design']; width: number; index?: number; onPress?: () => void; onPressIn?: () => void; badge?: string; right?: ReactNode }) {
  return (
    <View style={{ width }}>
    <Tap onPress={onPress} onPressIn={onPressIn} scaleTo={0.97} accessibilityRole="button" accessibilityLabel={[title, badge, subtitle, formatPKR(price)].filter(Boolean).join(', ')}>
      <View style={[styles.tileArt, { backgroundColor: TINTS[index % TINTS.length], height: width * 1.08 }]}>
        <BouquetPreview design={design} width={width * 0.92} lite={width < 150} />
        {badge && <Pill label={badge} bg="rgba(255,255,255,0.92)" style={{ position: 'absolute', top: 10, left: 10 }} />}
      </View>
      {/* Two lines rather than cutting a bouquet's name off mid-word. */}
      <T variant="subheading" numberOfLines={2} style={{ fontFamily: fonts.serif, fontSize: 17, lineHeight: 22, marginTop: 10 }}>{title}</T>
      {subtitle && <T variant="caption" numberOfLines={2}>{subtitle}</T>}
      <T variant="label" color={colors.forest} style={[styles.tabular, { marginTop: 2, fontFamily: fonts.semibold }]}>{formatPKR(price)}</T>
    </Tap>
    {/* Beside the tile, not inside it: a button within a button can't be reached by a screen reader. */}
    {right && <View style={{ position: 'absolute', top: 8, right: 8 }}>{right}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, padding: 18, minHeight: 168, justifyContent: 'center', overflow: 'hidden' },
  cardInner: { position: 'absolute', top: 6, left: 6, right: 6, bottom: 6, borderWidth: 1, borderRadius: 10, opacity: 0.6 },
  blushArc: { position: 'absolute', width: 160, height: 160, borderRadius: 80, right: -70, top: -90, opacity: 0.35 },
  cardTo: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 1.4, textTransform: 'uppercase', marginBottom: 8 },
  cardMsg: { fontFamily: fonts.serif, fontSize: 18, lineHeight: 25 },
  cardFrom: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, marginTop: 12 },
  day: { width: DAY_W, paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface, alignItems: 'center' },
  dayActive: { backgroundColor: colors.forest, borderColor: colors.forest },
  dayTop: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.muted },
  dayNum: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, color: colors.ink },
  window: { flex: 1, paddingVertical: 12, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface, gap: 4 },
  windowActive: { backgroundColor: colors.forest, borderColor: colors.forest },
  windowClosed: { backgroundColor: colors.surfaceAlt, borderColor: colors.line },
  windowRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  windowLabel: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: colors.ink },
  windowRange: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: colors.muted },
  priceRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingVertical: 4 },
  totalRow: { borderTopWidth: 1, borderTopColor: colors.line, marginTop: 8, paddingTop: 12 },
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: colors.lineStrong, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  rail: { flex: 1, width: 2, backgroundColor: colors.line, marginVertical: 2 },
  tabular: { fontVariant: ['tabular-nums'] },
  thumb: { width: 72, height: 84, borderRadius: 14, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tileArt: { borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
