// Building blocks for the Bouquet & Gift Builder screens.
import { Ionicons } from '@expo/vector-icons';
import { memo, ReactNode, useEffect, useRef } from 'react';
import { ScrollView, type ScrollViewInstance, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AnimatedNumber, Crossfade, Rise } from '@/components/motion';
import { Card, Pill, T, Tap, typeStyles } from '@/components/ui';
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
  QuoteItem,
  relativeDay,
  Schedule,
  STATUS_META,
  STEPS,
  WindowKey,
} from '@/lib/gifts';
import { colors, fonts, radius } from '@/theme';
import { BouquetPreview } from './BouquetPreview';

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
      <T style={[styles.cardTo, { color: look.label }]} numberOfLines={1}>
        {card.to?.trim() ? `For ${card.to.trim()}` : 'For someone special'}
      </T>
      <T style={[styles.cardMsg, { color: empty ? colors.muted : look.ink }, card.style === 'blush' && { fontFamily: fonts.serifItalic }]} numberOfLines={6}>
        {empty ? 'Your message will appear here.' : card.message!.trim()}
      </T>
      <T style={[styles.cardFrom, { color: look.ink }]} numberOfLines={1}>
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
  const index = Math.max(0, days.indexOf(value));
  useEffect(() => {
    const t = setTimeout(() => ref.current?.scrollTo({ x: Math.max(0, index * (DAY_W + 8) - 40), animated: false }), 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
      {days.map((d) => {
        const p = dayParts(d);
        const active = d === value;
        const rel = relativeDay(d, schedule.today);
        return (
          <Tap key={d} onPress={() => onChange(d)} scaleTo={0.94} style={[styles.day, active && styles.dayActive]} accessibilityState={{ selected: active }}>
            <T style={[styles.dayTop, active && { color: colors.onDarkMuted }]} numberOfLines={1}>{rel === 'Today' || rel === 'Tomorrow' ? rel : p.weekday}</T>
            <T style={[styles.dayNum, active && { color: colors.onDark }]}>{p.date}</T>
            <T style={[styles.dayTop, active && { color: colors.onDarkMuted }]}>{p.month}</T>
          </Tap>
        );
      })}
    </ScrollView>
  );
}

export function WindowPicker({ windows, schedule, date, value, onChange }: { windows: DeliveryWindow[]; schedule: Schedule; date: string; value: WindowKey | null; onChange: (w: WindowKey) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {windows.map((w) => {
        const closed = date === schedule.today && !schedule.todayWindows.includes(w.key);
        const active = value === w.key && !closed;
        return (
          <Tap key={w.key} disabled={closed} onPress={() => onChange(w.key)} scaleTo={0.95} haptic={!closed} style={[styles.window, active && styles.windowActive, closed && styles.windowClosed]} accessibilityState={{ selected: active, disabled: closed }}>
            <Ionicons name={w.key === 'morning' ? 'sunny-outline' : w.key === 'afternoon' ? 'partly-sunny-outline' : 'moon-outline'} size={18} color={active ? colors.onDark : closed ? colors.faint : colors.forest} />
            <T style={[styles.windowLabel, active && { color: colors.onDark }, closed && { color: colors.muted }]}>{w.label}</T>
            <T style={[styles.windowRange, active && { color: colors.onDarkMuted }]}>{closed ? 'Too soon' : w.range}</T>
          </Tap>
        );
      })}
    </View>
  );
}

// ---------- Price breakdown ----------
const GROUP_LABEL: Record<QuoteItem['group'], string> = { stems: 'Stems', greenery: 'Greenery', wrapping: 'Wrapping', size: 'Size', addon: 'Add-ons', delivery: 'Delivery' };

export function PriceBreakdown({ quote, style }: { quote: Quote; style?: StyleProp<ViewStyle> }) {
  const groups = (Object.keys(GROUP_LABEL) as QuoteItem['group'][]).map((g) => ({ g, items: quote.items.filter((i) => i.group === g) })).filter((x) => x.items.length);
  return (
    <View style={style}>
      {groups.map(({ g, items }) => (
        <View key={g} style={{ marginBottom: 10 }}>
          <T variant="eyebrow" style={{ marginBottom: 6 }}>{GROUP_LABEL[g]}</T>
          {items.map((i) => (
            <View key={i.key} style={styles.priceRow}>
              <View style={{ flex: 1 }}>
                <T variant="label" color={colors.ink}>{i.label}</T>
                {!!i.detail && <T variant="caption">{i.detail}</T>}
              </View>
              <T variant="label" color={i.amount === 0 ? colors.forest : colors.ink} style={styles.tabular}>{i.amount === 0 ? 'Included' : formatPKR(i.amount)}</T>
            </View>
          ))}
        </View>
      ))}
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
export const OrderRow = memo(OrderRowImpl, (a, b) => !a.action && !b.action && a.order === b.order && a.today === b.today && a.showCustomer === b.showCustomer);

function OrderRowImpl({ order, today, onPress, showCustomer, action }: { order: GiftOrder; today?: string; onPress: () => void; showCustomer?: boolean; action?: ReactNode }) {
  return (
    <Tap onPress={onPress} onPressIn={() => prefetch(`/gifts/orders/${order.id}`)} scaleTo={0.98}>
      <Card padded={false} style={{ padding: 14 }}>
        <View style={{ flexDirection: 'row', gap: 14 }}>
          <View style={styles.thumb}>
            <BouquetPreview design={order.design} width={72} lite />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <T variant="caption" color={colors.text} style={{ fontFamily: fonts.semibold, letterSpacing: 0.3 }}>{order.code}</T>
              <StatusPill status={order.status} />
            </View>
            <T variant="subheading" numberOfLines={1} style={{ marginTop: 4 }}>{order.title}</T>
            <T variant="caption" numberOfLines={1}>
              For {order.recipient.name} · {order.address.area}, {order.address.cityName}
            </T>
            {showCustomer && order.customer && (
              <T variant="caption" numberOfLines={1}>From {order.customer.name}</T>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
              <Ionicons name={order.overdue ? 'alert-circle-outline' : 'calendar-outline'} size={14} color={order.overdue ? colors.danger : colors.forest} />
              <T variant="label" color={order.overdue ? colors.danger : colors.forest} style={{ flex: 1 }} numberOfLines={1}>
                {order.overdue ? 'Overdue · ' : ''}{relativeDay(order.delivery.date, today)} · {order.delivery.windowLabel.split(',')[0]}
              </T>
              <T variant="label" color={colors.ink} style={[styles.tabular, { fontFamily: fonts.semibold }]}>{formatPKR(order.price.total)}</T>
            </View>
          </View>
        </View>
        {action}
      </Card>
    </Tap>
  );
}

const TINTS = ['#F6E7E1', '#EDF3EA', '#F5EEDD', '#EEE9F3', '#E8F0F2'];

export function BouquetTile({ title, subtitle, price, design, width, index = 0, onPress, onPressIn, badge, right }: { title: string; subtitle?: string; price: number; design: GiftOrder['design']; width: number; index?: number; onPress?: () => void; onPressIn?: () => void; badge?: string; right?: ReactNode }) {
  return (
    <Tap onPress={onPress} onPressIn={onPressIn} scaleTo={0.97} style={{ width }}>
      <View style={[styles.tileArt, { backgroundColor: TINTS[index % TINTS.length], height: width * 1.08 }]}>
        <BouquetPreview design={design} width={width * 0.92} lite={width < 150} />
        {badge && <Pill label={badge} bg="rgba(255,255,255,0.92)" style={{ position: 'absolute', top: 10, left: 10 }} />}
        {right && <View style={{ position: 'absolute', top: 8, right: 8 }}>{right}</View>}
      </View>
      <T variant="subheading" numberOfLines={1} style={{ fontFamily: fonts.serif, fontSize: 17, marginTop: 10 }}>{title}</T>
      {subtitle && <T variant="caption" numberOfLines={1}>{subtitle}</T>}
      <T variant="label" color={colors.forest} style={[styles.tabular, { marginTop: 2, fontFamily: fonts.semibold }]}>{formatPKR(price)}</T>
    </Tap>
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
  window: { flex: 1, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface, gap: 4 },
  windowActive: { backgroundColor: colors.forest, borderColor: colors.forest },
  windowClosed: { backgroundColor: colors.surfaceAlt, borderColor: colors.line },
  windowLabel: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  windowRange: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
  priceRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingVertical: 4 },
  totalRow: { borderTopWidth: 1, borderTopColor: colors.line, marginTop: 4, paddingTop: 12 },
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: colors.lineStrong, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  rail: { flex: 1, width: 2, backgroundColor: colors.line, marginVertical: 2 },
  tabular: { fontVariant: ['tabular-nums'] },
  thumb: { width: 72, height: 84, borderRadius: 14, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tileArt: { borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
