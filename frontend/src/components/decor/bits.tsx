// Small presentation pieces shared by the ceremony decor screens.
import { Ionicons } from '@expo/vector-icons';
import { memo, ReactNode, useEffect } from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useWide } from '@/hooks/useWide';
import { prefetch } from '@/lib/cache';
import { cityName } from '@/lib/constants';
import { DecorRequest, Estimate, formatDateTime, num, pkr, PlanSummary, relativeDay, RequestStatus, STATUS_META, statusLabel, StatusViewer, timeAgo } from '@/lib/decor';
import { colors, fonts, radius } from '@/theme';
import { Animated, AnimatedNumber, EASE_OUT, Pop, useReducedMotion } from '../motion';
import { Avatar, Card, Img, Pill, T, Tap, typeStyles } from '../ui';

type IconName = keyof typeof Ionicons.glyphMap;

// Wide palette strip used on theme cards and the plan header.
export function PaletteStrip({ colors: swatches, height = 10, style }: { colors: string[]; height?: number; style?: StyleProp<ViewStyle> }) {
  // A hairline keeps white or ivory swatches visible on white cards.
  const light = swatches.some((c) => /^#[0-9a-f]{6}$/i.test(c) && [1, 3, 5].every((i) => parseInt(c.slice(i, i + 2), 16) > 0xf0));
  return (
    <View style={[{ flexDirection: 'row', height, borderRadius: height / 2, overflow: 'hidden' }, light && { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line }, style]}>
      {swatches.map((c, i) => (
        <View key={`${c}-${i}`} style={{ flex: 1, backgroundColor: c }} />
      ))}
    </View>
  );
}

export function StatusPill({ status, viewer, style }: { status: RequestStatus; viewer: StatusViewer; style?: StyleProp<ViewStyle> }) {
  const m = STATUS_META[status];
  return <Pill label={statusLabel(status, viewer)} icon={m.icon} bg={m.bg} fg={m.fg} style={style} />;
}

// Animated bar fill (0-100). Grows from 0 on mount and glides to new values.
function Fill({ pct, color, height, delay = 0 }: { pct: number; color: string; height: number; delay?: number }) {
  const reduced = useReducedMotion();
  const target = Math.max(0, Math.min(100, pct));
  const w = useSharedValue(reduced ? target : 0);
  useEffect(() => {
    w.value = reduced ? target : withDelay(delay, withTiming(target, { duration: 560, easing: EASE_OUT }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, reduced]);
  const anim = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  return <Animated.View style={[{ height, borderRadius: height / 2, backgroundColor: color }, anim]} />;
}

// The wizard re-mounts this on each step, so the current step's segment fills in as you arrive.
export function ProgressBar({ step, total, labels }: { step: number; total: number; labels: string[] }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 5 }} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: total, now: step + 1 }}>
        {Array.from({ length: total }).map((_, i) => (
          <View key={i} style={[styles.progressSeg, { backgroundColor: i < step ? colors.forest : colors.line }]}>
            {i === step && <Fill pct={100} color={colors.forest} height={5} delay={80} />}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <T variant="caption">Step {step + 1} of {total}</T>
        <T variant="caption" color={colors.forest} style={{ fontFamily: fonts.semibold }}>{labels[step]}</T>
      </View>
    </View>
  );
}

// label: what is being counted, for screen readers ("Fewer: Table centrepieces").
export function QtyStepper({ value, min, max, onChange, label, step = 1 }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string; step?: number }) {
  return (
    <View style={styles.stepper}>
      <Tap onPress={() => onChange(Math.max(min, value - step))} disabled={value <= min} style={[styles.stepBtn, value <= min && styles.stepBtnOff]} scaleTo={0.88} accessibilityRole="button" accessibilityLabel={`Fewer: ${label}`} accessibilityState={{ disabled: value <= min }}>
        <Ionicons name="remove" size={18} color={value <= min ? colors.faint : colors.forest} />
      </Tap>
      <Pop trigger={value} scale={1.12}>
        <Text style={styles.stepValue}>{num(value)}</Text>
      </Pop>
      <Tap onPress={() => onChange(Math.min(max, value + step))} disabled={value >= max} style={[styles.stepBtn, value >= max && styles.stepBtnOff]} scaleTo={0.88} accessibilityRole="button" accessibilityLabel={`More: ${label}`} accessibilityState={{ disabled: value >= max }}>
        <Ionicons name="add" size={18} color={value >= max ? colors.faint : colors.forest} />
      </Tap>
    </View>
  );
}

export function ScoreBadge({ score }: { score: number }) {
  const bg = score >= 75 ? colors.sage : score >= 55 ? colors.goldSoft : colors.surfaceAlt;
  const fg = score >= 75 ? colors.forest : score >= 55 ? colors.goldText : colors.muted;
  return (
    <View style={[styles.score, { backgroundColor: bg }]} accessibilityLabel={`${score} percent fit`}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 16, lineHeight: 19, color: fg }}>{score}</Text>
      <Text style={{ fontFamily: fonts.semibold, fontSize: 12, lineHeight: 14, color: fg }}>fit</Text>
    </View>
  );
}

export function InfoRow({ icon, label, value, last }: { icon: IconName; label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.infoRow, !last && { borderBottomWidth: 1, borderBottomColor: colors.line }]}>
      <Ionicons name={icon} size={18} color={colors.forestSoft} />
      <T variant="caption" style={{ width: 72 }}>{label}</T>
      {/* minWidth 0 lets a long unbroken value (e.g. a pasted address) wrap instead of overflowing on web. */}
      <T variant="bodyStrong" style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>{value.replace(/ (AM|PM)$/, '\u00A0$1')}</T>
    </View>
  );
}

export function BudgetMeter({ total, budget }: { total: number; budget: number }) {
  const pct = budget > 0 ? total / budget : 0;
  const over = total > budget;
  return (
    <View>
      <View style={styles.meterTrack}>
        <Fill pct={pct * 100} color={over ? colors.terracotta : colors.forest} height={8} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <T variant="caption">{Math.round(pct * 100)}% of {pkr(budget)}</T>
        <AnimatedNumber
          value={Math.abs(budget - total)}
          format={(n) => `${pkr(n)} ${over ? 'over' : 'left'}`}
          style={[typeStyles.caption, { fontFamily: fonts.semibold, color: over ? colors.danger : colors.forest }]}
        />
      </View>
    </View>
  );
}

export function CostBreakdown({ estimate }: { estimate: Estimate }) {
  return (
    <View>
      {estimate.costs.map((c) => (
        <View key={c.key} style={styles.costRow}>
          <T variant="body" style={{ flex: 1 }}>{c.label}</T>
          <T variant="bodyStrong" color={c.amount ? colors.ink : colors.muted} style={styles.tabular}>{c.amount ? pkr(c.amount) : '—'}</T>
        </View>
      ))}
      <View style={[styles.costRow, { borderBottomWidth: 0, paddingTop: 14 }]}>
        <T variant="subheading" style={{ flex: 1 }}>Estimated total</T>
        <AnimatedNumber value={estimate.total} format={pkr} style={styles.total} />
      </View>
      <T variant="caption" style={{ textAlign: 'right' }}>About {pkr(estimate.perGuest)} per guest</T>
    </View>
  );
}

export function BudgetStatus({ estimate }: { estimate: Estimate }) {
  const ok = estimate.fitsBudget;
  return (
    <View style={[styles.budgetBox, { backgroundColor: ok ? colors.sageSoft : colors.dangerSoft }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={ok ? 'checkmark-circle' : 'alert-circle'} size={20} color={ok ? colors.forest : colors.danger} />
        <T variant="subheading" color={ok ? colors.forest : colors.danger} style={{ flex: 1 }}>
          {ok ? 'Fits your budget' : `${pkr(-estimate.difference)} over budget`}
        </T>
      </View>
      <BudgetMeter total={estimate.total} budget={estimate.budget} />
      {estimate.suggestions.length > 0 && (
        <View style={{ marginTop: 12, gap: 8 }}>
          {!ok && <T variant="label" color={colors.ink}>Ways to save</T>}
          {estimate.suggestions.map((s) => (
            <View key={s.text} style={{ flexDirection: 'row', gap: 8 }}>
              <Ionicons name={ok ? 'bulb-outline' : 'trending-down-outline'} size={16} color={ok ? colors.forestSoft : colors.terracotta} style={{ marginTop: 2 }} />
              <T variant="caption" color={colors.text} style={{ flex: 1 }}>{s.text}</T>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// Stems total for the section's title row, when a plan has nothing else to count (see FlowerQuantities).
const stemsOnly = ({ petals, laris }: Estimate) => !(petals.roseKg || petals.marigoldKg || laris.marigold || laris.jasmine);
export const flowerTotal = (estimate: Estimate) => (stemsOnly(estimate) ? <Pill label={`${num(estimate.totalStems)} stems`} /> : undefined);

// Petals, laris and stems by flower.
export function FlowerQuantities({ estimate }: { estimate: Estimate }) {
  const { petals, laris } = estimate;
  const wide = useWide();
  const kg = (target: number) => (n: number) => `${Number.isInteger(target) ? Math.round(n) : n.toFixed(1)} kg`;
  const tiles = [
    petals.roseKg > 0 && { icon: 'rose-outline' as IconName, value: petals.roseKg, format: kg(petals.roseKg), label: 'Rose petals' },
    petals.marigoldKg > 0 && { icon: 'sunny-outline' as IconName, value: petals.marigoldKg, format: kg(petals.marigoldKg), label: 'Marigold petals' },
    laris.marigold > 0 && { icon: 'git-commit-outline' as IconName, value: laris.marigold, format: num, label: 'Genda laris' },
    laris.jasmine > 0 && { icon: 'git-commit-outline' as IconName, value: laris.jasmine, format: num, label: 'Motia laris' },
    { icon: 'flower-outline' as IconName, value: estimate.totalStems, format: num, label: 'Fresh stems' },
  ].filter(Boolean) as { icon: IconName; value: number; format: (n: number) => string; label: string }[];
  // Even rows: all tiles in one row on a desktop; on a phone four tiles make a 2 x 2 grid rather
  // than three small ones and a stretched fourth.
  const cols = wide ? Math.max(3, tiles.length) : tiles.length === 4 ? 2 : Math.min(3, Math.max(2, tiles.length));
  // A short last row keeps tile widths instead of stretching one tile across the card.
  const grow = tiles.length >= cols ? 1 : 0;
  return (
    <View>
      {!stemsOnly(estimate) && <View style={styles.tiles}>
        {tiles.map((t) => (
          <View key={t.label} style={[styles.tile, { flexBasis: `${Math.floor(100 / cols) - 4}%`, flexGrow: grow }]}>
            <Ionicons name={t.icon} size={18} color={colors.terracotta} />
            <AnimatedNumber value={t.value} format={t.format} style={styles.tileValue} />
            <T variant="caption" color={colors.text}>{t.label}</T>
          </View>
        ))}
      </View>}
      {estimate.flowers.map((f, i) => (
        <View key={f.slug} style={[styles.flowerRow, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
          <Img src={f.image} style={styles.flowerImg} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <T variant="bodyStrong">{f.name}</T>
              {!f.inSeason && <Pill label="Off season" bg={colors.goldSoft} fg={colors.goldText} />}
            </View>
            <T variant="caption">{f.uses.map((u) => `${u.label.split(' /')[0]} ${num(u.stems)}`).join(' · ')}</T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T variant="bodyStrong" style={styles.tabular}>{num(f.stems)} stems</T>
            <T variant="caption" style={styles.tabular}>{pkr(f.cost)}</T>
          </View>
        </View>
      ))}
    </View>
  );
}

export function ElementList({ estimate }: { estimate: Estimate }) {
  return (
    <View>
      {estimate.elements.map((e, i) => (
        <View key={e.key} style={[styles.flowerRow, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
          <View style={styles.elIcon}>
            <Ionicons name={e.icon} size={18} color={colors.forest} />
          </View>
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong">{e.label}</T>
            <T variant="caption">{e.optionLabel} · {e.size}{e.qty > 1 ? ` · ${num(e.qty)} × ${e.unit}` : ''}</T>
          </View>
          <T variant="bodyStrong" style={styles.tabular}>{pkr(e.price)}</T>
        </View>
      ))}
    </View>
  );
}

export function SectionCard({ title, icon, children, right, style }: { title: string; icon?: IconName; children: ReactNode; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Card style={[{ marginTop: 16 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        {icon && <Ionicons name={icon} size={18} color={colors.forestSoft} />}
        <T variant="subheading" style={{ flex: 1 }}>{title}</T>
        {right}
      </View>
      {children}
    </Card>
  );
}

// Plan row for lists (home owner and admin). Pressing in warms the plan's detail in the cache.
// Memoised on the plan object: cached lists keep the same objects when nothing changed.
export const PlanCard = memo(PlanCardImpl, (a, b) => a.plan === b.plan && a.showCustomer === b.showCustomer && a.fill === b.fill);

// fill: stretch to the row's height in a desktop grid, footer kept at the bottom.
function PlanCardImpl({ plan, onPress, showCustomer, fill }: { plan: PlanSummary; onPress: () => void; showCustomer?: boolean; fill?: boolean }) {
  const r = plan.request;
  return (
    <Tap onPress={onPress} onPressIn={() => prefetch(`/decor/plans/${plan.id}`)} scaleTo={0.98} hover="lift" accessibilityRole="button" style={[{ marginBottom: 12, borderRadius: radius.lg }, fill && styles.fill]}>
      <Card padded={false} style={[{ overflow: 'hidden' }, fill && styles.fill]}>
        {plan.theme && <PaletteStrip colors={plan.theme.palette} height={6} style={{ borderRadius: 0, borderWidth: 0 }} />}
        <View style={[{ padding: 16 }, fill && styles.fill]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 28 }}>
            <T variant="eyebrow" style={{ flex: 1 }} numberOfLines={1}>{plan.eventLabel} · {relativeDay(plan.date)}</T>
            {r && <StatusPill status={r.status} viewer={showCustomer ? 'admin' : 'customer'} />}
          </View>
          <T variant="heading" style={{ fontSize: 20, marginTop: 4 }} numberOfLines={2}>{plan.title}</T>
          <T variant="caption" style={{ marginTop: 6 }}>{formatDateTime(plan.date)} · {cityName(plan.city)} · {num(plan.guests)} guests</T>
          {showCustomer && plan.customer && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
              <Avatar name={plan.customer.name} color={plan.customer.avatarColor} size={24} />
              <T variant="label">{plan.customer.name}</T>
              {r?.decorator && <T variant="caption">→ {r.decorator.name}</T>}
            </View>
          )}
          {fill && <View style={styles.fill} />}
          <View style={styles.planFoot}>
            <View style={{ flex: 1 }}>
              <T variant="caption">{plan.theme?.name ?? 'No theme'}</T>
              <T variant="bodyStrong" style={[styles.tabular, { marginTop: 2 }]}>
                {pkr(plan.total)} <T variant="caption" color={plan.fitsBudget ? colors.forest : colors.danger} style={{ fontFamily: fonts.semibold }}>{plan.fitsBudget ? 'within budget' : 'over budget'}</T>
              </T>
            </View>
            {r?.quote && r.status !== 'cancelled' && r.status !== 'declined' ? (
              <View style={{ alignItems: 'flex-end' }}>
                <T variant="caption">Quote</T>
                <T variant="bodyStrong" color={colors.forest} style={styles.tabular}>{pkr(r.quote.amount)}</T>
              </View>
            ) : (
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            )}
          </View>
        </View>
      </Card>
    </Tap>
  );
}

// Request row for decorators and the admin (memoised and prefetched like PlanCard).
export const RequestCard = memo(RequestCardImpl, (a, b) => a.request === b.request && a.showDecorator === b.showDecorator && a.fill === b.fill);

function RequestCardImpl({ request, onPress, showDecorator, fill }: { request: DecorRequest; onPress: () => void; showDecorator?: boolean; fill?: boolean }) {
  const p = request.plan as PlanSummary | undefined;
  const who = request.customer;
  return (
    <Tap onPress={onPress} onPressIn={() => prefetch(`/decor/requests/${request.id}`)} scaleTo={0.98} hover="lift" accessibilityRole="button" style={[{ marginBottom: 12, borderRadius: radius.lg }, fill && styles.fill]}>
      <Card padded={false} style={[{ overflow: 'hidden' }, fill && styles.fill]}>
        {p?.theme && <PaletteStrip colors={p.theme.palette} height={6} style={{ borderRadius: 0, borderWidth: 0 }} />}
        <View style={[{ padding: 16 }, fill && styles.fill]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {who && <Avatar name={who.name} color={who.avatarColor} size={40} />}
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong" numberOfLines={1}>{who?.name ?? 'Home owner'}</T>
              <T variant="caption">{showDecorator && request.decorator ? `To ${request.decorator.name} · ` : ''}Sent {timeAgo(request.createdAt)}</T>
            </View>
            <StatusPill status={request.status} viewer={showDecorator ? 'admin' : 'decorator'} />
          </View>
          {p && (
            <>
              <T variant="heading" style={{ fontSize: 19, marginTop: 12 }} numberOfLines={2}>{p.title.toLowerCase().includes(p.eventLabel.toLowerCase()) ? p.title : `${p.eventLabel} · ${p.title}`}</T>

              <View style={styles.metaRow}>
                <Meta icon="calendar-outline" text={formatDateTime(p.date)} />
                <Meta icon="people-outline" text={`${num(p.guests)} guests`} />
                <Meta icon="location-outline" text={`${p.venueLabel}, ${cityName(p.city)}`} />
              </View>
            </>
          )}
          {fill && <View style={styles.fill} />}
          <View style={styles.planFoot}>
            <View style={{ flex: 1 }}>
              <T variant="caption">Budget</T>
              <T variant="bodyStrong" style={styles.tabular}>{p ? pkr(p.budget) : '—'}</T>
            </View>
            <View style={{ flex: 1 }}>
              <T variant="caption">Estimate</T>
              <T variant="bodyStrong" style={styles.tabular}>{p ? pkr(p.total) : '—'}</T>
            </View>
            {request.quote && (
              <View style={{ alignItems: 'flex-end' }}>
                <T variant="caption">Quote</T>
                <T variant="bodyStrong" color={colors.forest} style={styles.tabular}>{pkr(request.quote.amount)}</T>
              </View>
            )}
          </View>
        </View>
      </Card>
    </Tap>
  );
}

function Meta({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <Ionicons name={icon} size={14} color={colors.muted} />
      <T variant="caption">{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  progressSeg: { flex: 1, height: 5, borderRadius: 3, overflow: 'hidden' },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, padding: 3 },
  stepBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  stepBtnOff: { backgroundColor: 'transparent' },
  stepValue: { minWidth: 44, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  score: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  meterTrack: { height: 8, borderRadius: 4, backgroundColor: 'rgba(24,59,39,0.1)', overflow: 'hidden', marginTop: 12 },
  total: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 31, color: colors.ink },
  tileValue: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, marginTop: 4, color: colors.ink },
  tabular: { fontVariant: ['tabular-nums'] },
  costRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line, gap: 10 },
  budgetBox: { borderRadius: radius.md, padding: 16 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  tile: { flexGrow: 1, minWidth: 0, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 12 },
  flowerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  flowerImg: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.surfaceAlt },
  elIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.blush, alignItems: 'center', justifyContent: 'center' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4, marginTop: 6 },
  fill: { flexGrow: 1 },
  planFoot: { flexDirection: 'row', alignItems: 'center', marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
});
