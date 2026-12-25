// Flower-specific presentation components.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { memo, useEffect } from 'react';
import { Platform, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { prefetch } from '@/lib/cache';
import { MONTHS, SUN_META } from '@/lib/constants';
import type { FlowerSummary, Pick } from '@/lib/types';
import { useContentWidth } from '@/hooks/useWide';
import { colors, fonts, radius, shadow, space } from '@/theme';
import { Animated, EASE_OUT, Pop, useReducedMotion } from './motion';
import { Img, Pill, T, Tap } from './ui';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const GRID_GAP = 14;

// Card width for flower grids. Phones keep two columns across the screen. In a browser the
// cards are sized from the content column (beside the sidebar on wide screens), so a desktop
// window gets three or four columns instead of two photos stretched to the full width.
export function useFlowerGrid(maxCols = 4) {
  const width = useContentWidth();
  if (Platform.OS !== 'web') {
    return { cols: 2, cardW: (width - space.gutter * 2 - GRID_GAP) / 2, gridStyle: styles.gridNative };
  }
  const avail = width - space.gutter * 2;
  const cols = Math.min(maxCols, avail >= 780 ? 4 : avail >= 560 ? 3 : 2);
  // Rounded down so sub-pixel widths never push the last card onto the next row.
  const cardW = Math.floor((avail - GRID_GAP * (cols - 1)) / cols);
  return { cols, cardW, gridStyle: styles.gridWeb };
}

// Warms the flower detail cache on press-in so the page opens with data already there.
const warmFlower = (slug: string, city?: string, space?: string) => prefetch(`/flowers/${slug}`, { city, space });

export function HeartButton({ slug, size = 36, style }: { slug: string; size?: number; style?: StyleProp<ViewStyle> }) {
  const { user, toggleFavorite } = useAuth();
  const toast = useToast();
  const active = !!user?.favorites.includes(slug);
  // Admins browse the library to moderate it and have no favourites page, so no heart for them.
  if (user?.role === 'admin') return null;
  return (
    <Tap
      scaleTo={0.86}
      accessibilityRole="button"
      accessibilityLabel={active ? 'Remove from favourites' : 'Save to favourites'}
      accessibilityState={{ selected: active }}
      hitSlop={6}
      onPress={async () => {
        try {
          const now = await toggleFavorite(slug);
          if (now) toast('Saved to your favourites');
        } catch (e: any) {
          toast(e.message, 'error');
        }
      }}
      style={[
        styles.heart,
        { width: size, height: size, borderRadius: size / 2 },
        style,
      ]}
    >
      <Pop trigger={active} scale={1.28}>
        <Ionicons name={active ? 'heart' : 'heart-outline'} size={size * 0.52} color={active ? colors.terracotta : colors.forest} />
      </Pop>
    </Tap>
  );
}

// Grid card: image with tag + heart, serif name below. Memoised: cached lists keep the same
// flower objects across revalidations, so rows don't re-render unless something changed.
export const FlowerCard = memo(function FlowerCard({ flower, width, arch, style }: { flower: FlowerSummary; width: number; arch?: boolean; style?: StyleProp<ViewStyle> }) {
  const router = useRouter();
  const h = width * 1.25;
  const badgeLabel = flower.inSeason
    ? 'Seasonal favourite'
    : flower.fragrant
    ? 'Florist favourite'
    : flower.difficulty === 'easy'
    ? 'Easy to love'
    : null;

  const open = () => router.push(`/flower/${flower.slug}`);
  return (
    <Tap
      onPressIn={() => warmFlower(flower.slug)}
      onPress={open}
      style={[{ width }, style]}
      scaleTo={0.97}
      // A web "button" renders as <button>, which can't hold the heart button inside it.
      accessibilityRole={Platform.OS === 'web' ? 'link' : 'button'}
      accessibilityLabel={`${flower.name}, ${flower.category}`}
      // A link-role div gets no native click from the Enter key, so open it here (not when
      // Enter lands on the heart inside the card).
      {...(Platform.OS === 'web' && {
        onKeyDown: (e: any) => {
          if (e.nativeEvent.key === 'Enter' && e.target === e.currentTarget) open();
        },
      })}
    >
      <View
        style={[
          styles.cardImg,
          { height: h },
          arch
            ? { borderTopLeftRadius: width * 0.48, borderTopRightRadius: width * 0.48, borderRadius: radius.lg }
            : { borderRadius: radius.xl },
        ]}
      >
        <Img src={flower.image} style={StyleSheet.absoluteFill} transition={250} />
        {badgeLabel && (
          <Pill
            label={badgeLabel}
            icon={flower.inSeason ? 'leaf' : flower.fragrant ? 'sparkles' : undefined}
            style={[styles.tag, arch && { top: width * 0.28 }]}
            bg="rgba(244,249,243,0.96)"
            fg={colors.forest}
          />
        )}
        <HeartButton slug={flower.slug} style={styles.cardHeart} size={36} />
      </View>
      <View style={{ paddingTop: 12, paddingHorizontal: 4 }}>
        <T variant="subheading" style={{ fontFamily: fonts.serif, fontSize: 18, lineHeight: 23, color: colors.ink }} numberOfLines={1}>
          {flower.name}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <Ionicons name={SUN_META[flower.sunlight].icon} size={13} color={colors.muted} />
          <T variant="caption" numberOfLines={1} style={{ flex: 1, color: colors.muted }}>
            {flower.localName !== flower.name ? `${flower.localName} · ` : ''}
            {flower.category}
          </T>
        </View>
      </View>
    </Tap>
  );
});

// Match score ring. The arc draws in on mount (and eases to a new value on change).
export function MatchRing({ value, size = 52, stroke = 4, light }: { value: number; size?: number; stroke?: number; light?: boolean }) {
  const reduced = useReducedMotion();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const tone = value >= 80 ? colors.forest : value >= 60 ? colors.gold : colors.terracotta;
  const p = useSharedValue(reduced ? value : 0);
  useEffect(() => {
    p.value = reduced ? value : withTiming(value, { duration: 700, easing: EASE_OUT });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, reduced]);
  const arc = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - Math.max(0, Math.min(100, p.value)) / 100) }));
  // Never below 12px: the number stays crisp even on the small photo badge.
  const num = Math.max(13, size * 0.27);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`${value}% match`}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={light ? 'rgba(255,255,255,0.3)' : colors.line} strokeWidth={stroke} fill={light ? 'rgba(8,20,13,0.55)' : colors.surface} />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={light ? colors.white : tone}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          animatedProps={arc}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={{ fontFamily: fonts.bold, fontSize: num, color: light ? colors.white : colors.ink, fontVariant: ['tabular-nums'], letterSpacing: -0.2 }}>
        {value}
        <Text style={{ fontFamily: fonts.semibold, fontSize: 12 }}>%</Text>
      </Text>
    </View>
  );
}

const STATUS = {
  blooming: { label: 'Blooming now', bg: colors.sageSoft, fg: colors.forest, icon: 'flower-outline' as const },
  sow: { label: 'Sow now', bg: colors.goldSoft, fg: colors.goldText, icon: 'leaf-outline' as const },
  soon: { label: 'Next month', bg: colors.blush, fg: '#8A3F31', icon: 'time-outline' as const },
  off: { label: 'Off season', bg: colors.surfaceAlt, fg: colors.muted, icon: 'moon-outline' as const },
};

// Status label for a list planned for another month: "now" and "next month" would be read as today's.
function statusLabel(status: Pick['status'], month?: number) {
  if (!month || month === new Date().getMonth() + 1) return STATUS[status].label;
  if (status === 'blooming') return `In bloom in ${MONTHS[month - 1]}`;
  if (status === 'sow') return `Sow in ${MONTHS[month - 1]}`;
  if (status === 'soon') return `Starts in ${MONTHS[month % 12]}`;
  return STATUS[status].label;
}

const usableWindow = (w?: string) => !!w && !/not suited/i.test(w);
// The pet warning the garden profile promises (sent only to people with pets).
export const petWarning = (pick: Pick) => pick.warnings.find((w) => /toxic to pets/i.test(w));

// Recommendation row with match ring and the reasons behind it.
// city, month: what the list was made for, so the flower opens for that city and the label names that month.
// space: the garden space the list was made for, so the flower page shows the same months.
// style: lets a grid cell stretch the card to the row's height (desktop Seasons grid).
export const PickCard = memo(function PickCard({ pick, city, month, space, style }: { pick: Pick; city?: string; month?: number; space?: string; style?: StyleProp<ViewStyle> }) {
  const router = useRouter();
  const s = STATUS[pick.status];
  const label = statusLabel(pick.status, month);
  // The pet warning always shows, on its own line; one other note fits under it.
  const pets = petWarning(pick);
  const note = pick.warnings.find((w) => w !== pets);
  // "Flowers Oct – Apr · Sow Aug – Sep": the guide's when-to-sow answer without opening the flower.
  const seasons = [
    usableWindow(pick.bloomWindow) && `Flowers ${pick.bloomWindow}`,
    usableWindow(pick.sowWindow) && `Sow ${pick.sowWindow}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Tap
      onPressIn={() => warmFlower(pick.slug, city, space)}
      onPress={() => router.push({ pathname: '/flower/[slug]', params: { slug: pick.slug, ...(city && { city }), ...(space && { space }) } })}
      style={[styles.pick, style]}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={`${pick.name}, ${label}, ${pick.match}% match${pets ? ', toxic to pets' : ''}`}
    >
      <Img src={pick.image} style={styles.pickImg} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <T variant="subheading" style={{ fontFamily: fonts.serif, fontSize: 19 }} numberOfLines={1}>
              {pick.name}
            </T>
            <Pill label={label} icon={s.icon} bg={s.bg} fg={s.fg} style={{ marginTop: 4 }} />
          </View>
          <MatchRing value={pick.match} size={50} />
        </View>
        {pick.reasons.slice(0, 2).map((r) => (
          <View key={r} style={styles.reason}>
            <Ionicons name="checkmark" size={14} color={colors.forest} />
            <T variant="caption" style={{ flex: 1, color: colors.text }} numberOfLines={2}>
              {r}
            </T>
          </View>
        ))}
        {!!seasons && (
          <View style={styles.reason}>
            <Ionicons name="calendar-outline" size={14} color={colors.forest} />
            <T variant="caption" style={{ flex: 1 }} numberOfLines={2}>
              {seasons}
            </T>
          </View>
        )}
        {pets && (
          <View style={styles.reason}>
            <Ionicons name="paw" size={14} color={colors.danger} />
            <T variant="caption" style={{ flex: 1, color: colors.danger, fontFamily: fonts.semibold }} numberOfLines={2}>
              {pets}
            </T>
          </View>
        )}
        {note && (
          <View style={styles.reason}>
            <Ionicons name="alert-circle-outline" size={14} color={colors.terracotta} />
            <T variant="caption" style={{ flex: 1, color: colors.terracotta }} numberOfLines={3}>
              {note}
            </T>
          </View>
        )}
      </View>
    </Tap>
  );
});

// 12-month strip: bloom months in forest, sowing months in gold, split in half when a month is both.
export function MonthStrip({ bloom, sow, current, compact }: { bloom: number[]; sow: number[]; current?: number; compact?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: compact ? 2 : 4 }}>
      {MONTHS.map((m, i) => {
        const month = i + 1;
        const isBloom = bloom.includes(month);
        const isSow = sow.includes(month);
        const bg = isBloom ? colors.forest : isSow ? colors.gold : colors.surfaceAlt;
        return (
          <View key={m} style={{ flex: 1, alignItems: 'center', gap: 5 }}>
            <View
              style={{
                height: compact ? 8 : 30,
                alignSelf: 'stretch',
                borderRadius: compact ? 3 : 8,
                backgroundColor: bg,
                borderWidth: current === month ? 2 : 0,
                borderColor: colors.terracotta,
                overflow: 'hidden',
              }}
            >
              {isBloom && isSow && <View style={styles.sowHalf} />}
            </View>
            {!compact && (
              <Text style={{ fontFamily: current === month ? fonts.bold : fonts.medium, fontSize: 12, lineHeight: 15, color: current === month ? colors.terracotta : colors.muted }}>
                {m[0]}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

// currentLabel: what the outlined month means (the calendar outlines the month being viewed).
export function Legend({ currentLabel = 'This month' }: { currentLabel?: string }) {
  const item = (c: string, l: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: c }} />
      <T variant="caption">{l}</T>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
      {item(colors.forest, 'In bloom')}
      {item(colors.gold, 'Sow / plant')}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 12, height: 12, borderRadius: 4, borderWidth: 2, borderColor: colors.terracotta }} />
        <T variant="caption">{currentLabel}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heart: { backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(0,0,0,0.06)' },
  cardImg: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
  tag: { position: 'absolute', top: 12, left: 12 },
  cardHeart: { position: 'absolute', bottom: 10, right: 10 },
  pick: {
    flexDirection: 'row',
    gap: 14,
    padding: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow,
    elevation: 1.5,
  },
  pickImg: { width: 96, height: 120, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  sowHalf: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%', backgroundColor: colors.gold },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  gridNative: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 22 },
  // Fixed gaps so a short last row stays left-aligned instead of spreading out.
  gridWeb: { flexDirection: 'row', flexWrap: 'wrap', columnGap: GRID_GAP, rowGap: 22 },
});
