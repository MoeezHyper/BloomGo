// Small building blocks for the Garden Service Booking screens.
import { Ionicons } from '@expo/vector-icons';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text, useWindowDimensions, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { interpolateColor, LayoutAnimationConfig, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Animated, AnimatedNumber, EASE_OUT, Pop, presets, Rise, Skeleton, useReducedMotion } from '@/components/motion';
import { Divider, IconButton, Img, T, Tap } from '@/components/ui';
import { BookingStatus, Estimate, formatPKR, STATUS_META } from '@/lib/bookings';
import { colors, fonts, motion, radius, space } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

export function StatusPill({ status, open, style }: { status: BookingStatus; open?: boolean; style?: StyleProp<ViewStyle> }) {
  const m = STATUS_META[status];
  const label = open ? 'Open request' : m.label;
  return (
    <View style={[styles.pill, { backgroundColor: m.bg }, style]}>
      <Ionicons name={open ? 'people-outline' : m.icon} size={12} color={m.fg} />
      <Text style={[styles.pillText, { color: m.fg }]}>{label}</Text>
    </View>
  );
}

// Pops its child only when `on` turns true (an item being picked), not when it is deselected.
// The counter is derived state (React's "adjust state on prop change" pattern), so it only
// moves on a false -> true change and Pop's trigger stays put otherwise.
export function SelectPop({ on, scale, style, children }: { on: boolean; scale?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const [state, setState] = useState({ on, picks: 0 });
  if (state.on !== on) setState({ on, picks: on ? state.picks + 1 : state.picks });
  return (
    <Pop trigger={state.picks} scale={scale} style={style}>
      {children}
    </Pop>
  );
}

// Pill-shaped tab switcher with optional counts. The forest pill slides to the chosen tab.
export function Segmented<K extends string>({ tabs, value, onChange, style }: { tabs: { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const index = Math.max(0, tabs.findIndex((t) => t.key === value));
  const [width, setWidth] = useState(0);
  // Width of one tab: inner width minus the gaps, split evenly (tabs are flex: 1).
  const itemW = width ? (width - SEG_PAD * 2 - SEG_GAP * (tabs.length - 1)) / tabs.length : 0;
  const x = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (!itemW) return;
    const to = index * (itemW + SEG_GAP);
    // First layout: jump into place. After that: slide.
    x.value = !placed.current || reduced ? to : withTiming(to, { duration: motion.base, easing: EASE_OUT });
    placed.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, itemW, reduced]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View
      style={[styles.segment, style]}
      accessibilityRole="tablist"
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        // Place the pill before the first paint so it never starts on the wrong tab.
        if (!placed.current) x.value = index * ((w - SEG_PAD * 2 - SEG_GAP * (tabs.length - 1)) / tabs.length + SEG_GAP);
        setWidth(w);
      }}
    >
      {itemW > 0 && <Animated.View pointerEvents="none" style={[styles.segmentThumb, { width: itemW }, thumb]} />}
      {tabs.map((t, i) => {
        const on = t.key === value;
        return (
          <Tap
            key={t.key}
            onPress={() => onChange(t.key)}
            scaleTo={0.96}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            // Before the first layout there is no sliding pill yet, so the tab paints its own.
            style={[styles.segmentItem, on && !itemW && styles.segmentOn]}
          >
            {itemW > 0 ? (
              <SegmentLabel label={t.label} x={x} at={i * (itemW + SEG_GAP)} span={itemW + SEG_GAP} />
            ) : (
              <Text style={[styles.segmentText, on && { color: colors.onDark }]} numberOfLines={1}>{t.label}</Text>
            )}
            {t.count !== undefined && t.count > 0 && (
              <View style={styles.count}>
                <Text style={styles.countText}>{t.count}</Text>
              </View>
            )}
          </Tap>
        );
      })}
    </View>
  );
}

const SEG_PAD = 4;
const SEG_GAP = 4;

// Tab label whose colour follows the sliding pill, so it is never white on the light track.
function SegmentLabel({ label, x, at, span }: { label: string; x: SharedValue<number>; at: number; span: number }) {
  const anim = useAnimatedStyle(() => {
    const covered = Math.max(0, 1 - Math.abs(x.value - at) / span);
    return { color: interpolateColor(covered, [0, 1], [colors.text, colors.onDark]) };
  });
  return (
    <Animated.Text style={[styles.segmentText, anim]} numberOfLines={1}>
      {label}
    </Animated.Text>
  );
}

// One bar of the step progress. The current step's bar fills from the left when it mounts.
function StepBar({ state }: { state: 'done' | 'current' | 'todo' }) {
  const reduced = useReducedMotion();
  const fill = useSharedValue(state === 'current' && !reduced ? 0 : 1);
  useEffect(() => {
    if (state === 'current' && !reduced) fill.value = withTiming(1, { duration: motion.slow + 80, easing: EASE_OUT });
    // Mount only: the booking screen remounts the page on every step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const anim = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <View style={styles.bar}>
      {state !== 'todo' && <Animated.View style={[styles.barFill, anim]} />}
    </View>
  );
}

// "Step 3 of 7 · Date & time" with a segmented bar.
export function StepProgress({ step, steps }: { step: number; steps: string[] }) {
  return (
    <View accessible accessibilityLabel={`Step ${step + 1} of ${steps.length}: ${steps[step]}`}>
      <View style={{ flexDirection: 'row', gap: 5 }}>
        {steps.map((s, i) => (
          <StepBar key={s} state={i < step ? 'done' : i === step ? 'current' : 'todo'} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
        <T variant="eyebrow">Step {step + 1} of {steps.length}</T>
        <T variant="label" color={colors.ink} style={{ fontFamily: fonts.semibold }}>{steps[step]}</T>
      </View>
    </View>
  );
}

// Lines of a price estimate and a total that counts to its new value. Lines added or removed
// later (extras toggled) fade in/out; the first render doesn't animate them.
export function PriceBreakdown({ estimate, style, totalLabel = 'Estimated total', updating }: { estimate: Estimate; style?: StyleProp<ViewStyle>; totalLabel?: string; updating?: boolean }) {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  return (
    // skipExiting: when the whole breakdown unmounts (leaving the step), the lines go with it
    // instead of lingering as fading ghosts over the next step. Lines removed while it stays
    // mounted (an extra unticked) still fade out.
    <LayoutAnimationConfig skipExiting>
      <View style={style}>
        {estimate.lines.map((l) => {
          const tone = l.amount < 0 ? colors.forestSoft : colors.ink;
          return (
            <Animated.View key={l.key} entering={mounted.current ? presets.enter : undefined} exiting={presets.exit} layout={presets.layout} style={styles.priceRow}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <T variant="bodyStrong" color={tone}>{l.label}</T>
                {!!l.detail && <T variant="caption">{l.detail}</T>}
              </View>
              <T variant="bodyStrong" color={tone} style={styles.amount}>{formatPKR(l.amount)}</T>
            </Animated.View>
          );
        })}
        <Animated.View layout={presets.layout}>
          <Divider style={{ marginVertical: 12 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T variant="subheading">{totalLabel}</T>
              {updating && <T variant="caption">Updating…</T>}
            </View>
            <AnimatedNumber value={estimate.total} format={formatPKR} style={[styles.total, updating && { color: colors.muted }]} accessibilityLabel={`${totalLabel} ${formatPKR(estimate.total)}`} />
          </View>
        </Animated.View>
      </View>
    </LayoutAnimationConfig>
  );
}

// Placeholder while the first estimate loads.
export function PriceSkeleton() {
  return (
    <View style={{ gap: 14, paddingVertical: 4 }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 20 }}>
          <View style={{ flex: 1, gap: 7 }}>
            <Skeleton width={i === 1 ? '45%' : '60%'} height={14} />
            <Skeleton width="35%" height={11} />
          </View>
          <Skeleton width={70} height={14} />
        </View>
      ))}
      <Divider />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Skeleton width="40%" height={16} />
        <Skeleton width={110} height={26} />
      </View>
    </View>
  );
}

// Label/value line used in summaries and detail cards.
export function InfoRow({ icon, label, value, sub, right, last }: { icon: IconName; label: string; value: string; sub?: string; right?: ReactNode; last?: boolean }) {
  return (
    <View style={[styles.info, !last && styles.infoBorder]}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={17} color={colors.forest} />
      </View>
      <View style={{ flex: 1 }}>
        <T variant="caption">{label}</T>
        <T variant="bodyStrong">{value}</T>
        {!!sub && <T variant="caption" style={{ marginTop: 1 }}>{sub}</T>}
      </View>
      {right}
    </View>
  );
}

export function CardTitle({ icon, title, right }: { icon: IconName; title: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
      <Ionicons name={icon} size={17} color={colors.forestSoft} />
      <T variant="subheading" style={{ flex: 1 }}>{title}</T>
      {right}
    </View>
  );
}

// Thumbnails that open a full-screen viewer.
export function PhotoGrid({ photos, size = 92 }: { photos: string[]; size?: number }) {
  const [open, setOpen] = useState<number | null>(null);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Browsers: the arrow keys step through the photos while the viewer is open.
  useEffect(() => {
    if (Platform.OS !== 'web' || open === null || photos.length < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') setOpen((i) => ((i ?? 0) + (e.key === 'ArrowLeft' ? -1 : 1) + photos.length) % photos.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, photos.length]);
  if (!photos.length) return null;
  // Browsers: one photo at a time, fitted to the window, with arrows (a mouse can't swipe a pager).
  const web = Platform.OS === 'web';
  const at = open ?? 0;
  const go = (d: number) => setOpen((at + d + photos.length) % photos.length);
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {photos.map((p, i) => (
          <Rise key={p} index={i} distance={6}>
            <Tap onPress={() => setOpen(i)} scaleTo={0.95} accessibilityRole="imagebutton" accessibilityLabel={`Garden photo ${i + 1} of ${photos.length}`}>
              <Img src={p} style={{ width: size, height: size, borderRadius: radius.md, backgroundColor: colors.skeleton }} />
            </Tap>
          </Rise>
        ))}
      </View>
      <Modal visible={open !== null} transparent animationType="fade" onRequestClose={() => setOpen(null)} statusBarTranslucent>
        <View style={styles.viewer}>
          {web ? (
            <Pressable onPress={() => setOpen(null)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }} accessibilityLabel="Close photo">
              <Img src={photos[at]} style={{ width: Math.min(width - 48, 1100), height: height - 140 }} contentFit="contain" accessibilityLabel={`Garden photo ${at + 1} of ${photos.length}`} />
            </Pressable>
          ) : (
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentOffset={{ x: (open ?? 0) * width, y: 0 }}>
              {photos.map((p) => (
                <Pressable key={p} onPress={() => setOpen(null)} style={{ width, justifyContent: 'center' }}>
                  <Img src={p} style={{ width, height: width * 1.2 }} contentFit="contain" />
                </Pressable>
              ))}
            </ScrollView>
          )}
          <IconButton icon="close" onPress={() => setOpen(null)} bg="rgba(255,255,255,0.92)" style={{ position: 'absolute', top: insets.top + 12, right: space.gutter }} accessibilityLabel="Close" />
          {web && photos.length > 1 && (
            <>
              <IconButton icon="chevron-back" onPress={() => go(-1)} bg="rgba(255,255,255,0.92)" style={[styles.viewerArrow, { left: space.gutter }]} accessibilityLabel="Previous photo" />
              <IconButton icon="chevron-forward" onPress={() => go(1)} bg="rgba(255,255,255,0.92)" style={[styles.viewerArrow, { right: space.gutter }]} accessibilityLabel="Next photo" />
            </>
          )}
          {photos.length > 1 && (
            <View style={[styles.viewerHint, { bottom: insets.bottom + 24 }]}>
              <T variant="caption" color={colors.onDarkMuted} center>{web ? `Photo ${at + 1} of ${photos.length}` : `Swipe to see all ${photos.length} photos`}</T>
            </View>
          )}
        </View>
      </Modal>
    </>
  );
}

// Inline error or note inside sheets (toasts render underneath modals).
export function Note({ text, tone = 'info', style }: { text: string; tone?: 'info' | 'error' | 'success'; style?: StyleProp<ViewStyle> }) {
  const c = tone === 'error' ? { bg: colors.dangerSoft, fg: colors.danger, icon: 'alert-circle-outline' as IconName } : tone === 'success' ? { bg: colors.sageSoft, fg: colors.forest, icon: 'checkmark-circle-outline' as IconName } : { bg: colors.surfaceAlt, fg: colors.text, icon: 'information-circle-outline' as IconName };
  return (
    <View style={[styles.note, { backgroundColor: c.bg }, style]}>
      <Ionicons name={c.icon} size={17} color={c.fg} style={{ marginTop: 1 }} />
      <T variant="caption" color={c.fg} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, alignSelf: 'flex-start' },
  pillText: { fontFamily: fonts.semibold, fontSize: 12 },
  segment: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, padding: SEG_PAD, gap: SEG_GAP },
  segmentItem: { flex: 1, height: 40, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6 },
  segmentThumb: { position: 'absolute', top: SEG_PAD, bottom: SEG_PAD, left: SEG_PAD, borderRadius: radius.pill, backgroundColor: colors.forest },
  segmentOn: { backgroundColor: colors.forest },
  segmentText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text, includeFontPadding: false },
  count: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: fonts.bold, fontSize: 12, color: colors.forest, includeFontPadding: false },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.line, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2, backgroundColor: colors.forest },
  priceRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 7 },
  amount: { fontVariant: ['tabular-nums'] },
  total: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.forest },
  info: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  infoBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
  infoIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  viewer: { flex: 1, backgroundColor: 'rgba(8,16,11,0.96)', justifyContent: 'center' },
  viewerArrow: { position: 'absolute', top: '50%', marginTop: -22 },
  viewerHint: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.45)' },
  note: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: radius.md },
});
