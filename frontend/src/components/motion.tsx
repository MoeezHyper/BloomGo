// Shared motion primitives (react-native-reanimated 4, bundled with Expo Go SDK 58).
// Short (150-350 ms), ease-out, no bouncy springs except the tiny Pop. Everything is skipped
// when the system "Remove animations" / reduce-motion setting is on.
//
// Entrance animations run once, when the component MOUNTS. Cached data refreshed in the
// background or by pull-to-refresh keeps the same keyed components mounted, so nothing
// re-animates. Use stable keys (ids/slugs), never array indexes, for animated list items.
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, PressableProps, StyleProp, StyleSheet, Text, TextProps, TextStyle, useWindowDimensions, View, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn as RFadeIn,
  FadeInDown as RFadeInDown,
  FadeOut as RFadeOut,
  LinearTransition,
  makeMutable,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { colors, motion, radius as radii } from '@/theme';

export { Animated, useReducedMotion };

export const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1); // ease-out-quint-ish
const EASE_IN_OUT = Easing.inOut(Easing.quad);

// Delay for the i-th item of a list entrance. Items past `maxStaggerItems` (8) get no
// entrance at all (see Rise `index`), so the whole stagger stays under ~400 ms.
export const enterDelay = (index: number, step: number = motion.stagger) => Math.min(index, motion.maxStaggerItems - 1) * step;

// Ready-made Reanimated layout animations for <Animated.View entering/exiting/layout>.
export const presets = {
  enter: RFadeIn.duration(motion.base).easing(EASE_OUT),
  enterUp: RFadeInDown.duration(motion.slow).easing(EASE_OUT),
  exit: RFadeOut.duration(motion.fast),
  // Smoothly moves siblings when an item is added/removed from a list.
  layout: LinearTransition.duration(motion.base).easing(EASE_OUT),
};

// ---------- Rise: fade + lift on mount ----------
// <Rise>...</Rise>                      fade in and lift 10px
// <Rise index={i}>...</Rise>            staggered list item (index >= 8 renders without animation)
// <Rise delay={120} distance={16}>      custom
// <Rise skip={fromCache}>               no entrance (e.g. data came from cache)
export function Rise({
  children,
  delay = 0,
  index,
  distance = 10,
  duration = motion.slow,
  skip,
  style,
}: {
  children: ReactNode;
  delay?: number;
  index?: number;
  distance?: number;
  duration?: number;
  skip?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const off = !!skip || reduced || (index !== undefined && index >= motion.maxStaggerItems);
  const p = useSharedValue(off ? 1 : 0);
  useEffect(() => {
    if (off) return;
    p.value = withDelay((index !== undefined ? enterDelay(index) : 0) + delay, withTiming(1, { duration, easing: EASE_OUT }));
    // Mount only, by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const anim = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * distance }] }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

// ---------- Fade: opacity only, on mount ----------
export function Fade({ children, delay = 0, duration = motion.base, skip, style }: { children: ReactNode; delay?: number; duration?: number; skip?: boolean; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const off = !!skip || reduced;
  const p = useSharedValue(off ? 1 : 0);
  useEffect(() => {
    if (!off) p.value = withDelay(delay, withTiming(1, { duration, easing: EASE_OUT }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const anim = useAnimatedStyle(() => ({ opacity: p.value }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

// ---------- Crossfade: fades new content in when `contentKey` changes (not on first mount) ----------
// <Crossfade contentKey={tab}>{tab === 'a' ? <A/> : <B/>}</Crossfade>
// The wrapper is keyed by contentKey, so new content mounts with a Reanimated entering animation
// that is applied before its first frame (no flash of the new content at full opacity).
// Children remount on each key change.
export function Crossfade({ contentKey, children, style, duration = motion.base }: { contentKey: string | number; children: ReactNode; style?: StyleProp<ViewStyle>; duration?: number }) {
  const reduced = useReducedMotion();
  const firstKey = useRef(contentKey);
  const changed = useRef(false);
  if (contentKey !== firstKey.current) changed.current = true;
  const entering = useMemo(
    () => RFadeInDown.duration(duration).easing(EASE_OUT).withInitialValues({ opacity: 0, transform: [{ translateY: 6 }] }),
    [duration]
  );
  return (
    <Animated.View key={String(contentKey)} entering={changed.current && !reduced ? entering : undefined} style={style}>
      {children}
    </Animated.View>
  );
}

// ---------- PressableScale: press feedback for cards and buttons ----------
// Same props as Pressable plus: scaleTo (default 0.97), haptic (default true: light selection tick).
// `Tap` in components/ui.tsx is this component.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function PressableScale({
  children,
  style,
  onPress,
  onPressIn,
  onPressOut,
  haptic = true,
  scaleTo = 0.97,
  disabled,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; haptic?: boolean; scaleTo?: number; children: ReactNode }) {
  const s = useSharedValue(1);
  const reduced = useReducedMotion();
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        if (!reduced) s.value = withTiming(scaleTo, { duration: 90, easing: EASE_OUT });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        s.value = withTiming(1, { duration: motion.fast, easing: EASE_OUT });
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic) Haptics.selectionAsync().catch(() => {});
        onPress?.(e);
      }}
      style={[style, anim]}
    >
      {children}
    </AnimatedPressable>
  );
}

// ---------- Pop: tiny scale pop whenever `trigger` changes (hearts, checks, badges) ----------
// <Pop trigger={isFavorite}><Ionicons name={isFavorite ? 'heart' : 'heart-outline'} .../></Pop>
export function Pop({ trigger, children, style, scale = 1.22 }: { trigger: unknown; children: ReactNode; style?: StyleProp<ViewStyle>; scale?: number }) {
  const reduced = useReducedMotion();
  const s = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduced) return;
    s.value = withSequence(withTiming(scale, { duration: 110, easing: EASE_OUT }), withSpring(1, { damping: 14, stiffness: 320, mass: 0.6 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger]);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

// ---------- AnimatedNumber: counts up to `value` (prices, stats) ----------
// <AnimatedNumber value={total} format={pkr} style={typeStyles.title} />
// Counts from 0 on mount, then from the previous value on change. Plain Text: pass the style.
// <AnimatedNumber value={n} skip={fromCache} />  starts at `value` (no count-up for cached data).
// Re-renders every other frame while counting, to keep the JS thread free during transitions.
export function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString(),
  duration = 600,
  skip,
  style,
  ...rest
}: Omit<TextProps, 'children'> & { value: number; format?: (n: number) => string; duration?: number; skip?: boolean; style?: StyleProp<TextStyle> }) {
  const reduced = useReducedMotion();
  const startAtValue = reduced || !!skip;
  const [shown, setShown] = useState(startAtValue ? value : 0);
  const from = useRef(startAtValue ? value : 0);
  useEffect(() => {
    if (reduced || !Number.isFinite(value)) {
      setShown(value);
      from.current = value;
      return;
    }
    const start = from.current;
    if (start === value) {
      setShown(value);
      return;
    }
    const t0 = Date.now();
    let raf = 0;
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - t0) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = start + (value - start) * eased;
      if (t >= 1 || frame++ % 2 === 0) setShown(v);
      from.current = v;
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, reduced]);
  return (
    <Text {...rest} style={[{ fontVariant: ['tabular-nums'] }, style]}>
      {format(shown)}
    </Text>
  );
}

// ---------- Skeletons: shimmering placeholders while content loads ----------
// <Skeleton width={120} height={14} />           a text line
// <Skeleton height={160} radius={22} />          an image/card block (full width)
// <SkeletonList variant="grid" count={6} />      ready-made layouts: cards | rows | grid | detail
// All skeletons share one shimmer clock and travel the same fixed distance (band + screen
// width), so every block's highlight moves at the same speed and in phase: one wave.
// The clock runs only while at least one skeleton is mounted.
const SHIMMER_BAND = 220;
const shimmerClock = makeMutable(0);
let shimmerUsers = 0;
function useShimmerClock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    if (shimmerUsers++ === 0) {
      shimmerClock.value = 0;
      shimmerClock.value = withRepeat(withTiming(1, { duration: 1500, easing: EASE_IN_OUT }), -1, false);
    }
    return () => {
      if (--shimmerUsers === 0) cancelAnimation(shimmerClock);
    };
  }, [active]);
  return shimmerClock;
}

export function Skeleton({ width, height = 14, radius = 8, style }: { width?: ViewStyle['width']; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const { width: screenW } = useWindowDimensions();
  const clock = useShimmerClock(!reduced);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateX: -SHIMMER_BAND + clock.value * (screenW + SHIMMER_BAND) }] }));
  return (
    <View
      style={[{ width: width ?? '100%', height, borderRadius: radius, backgroundColor: colors.skeleton, overflow: 'hidden' }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {!reduced && (
        <Animated.View style={[sk.band, anim]}>
          <LinearGradient
            colors={['rgba(246,242,234,0)', colors.skeletonHighlight, 'rgba(246,242,234,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}
    </View>
  );
}

export type SkeletonVariant = 'cards' | 'rows' | 'grid' | 'detail';

export function SkeletonList({ variant = 'cards', count, style }: { variant?: SkeletonVariant; count?: number; style?: StyleProp<ViewStyle> }) {
  const n = count ?? (variant === 'grid' ? 4 : variant === 'detail' ? 1 : 3);
  const items = Array.from({ length: n }, (_, i) => i);
  let body: ReactNode;
  if (variant === 'grid') {
    body = (
      <View style={sk.grid}>
        {items.map((i) => (
          <View key={i} style={sk.gridItem}>
            <Skeleton height={i % 4 === 1 ? 190 : 170} radius={radii.lg} />
            <Skeleton width="70%" height={14} style={{ marginTop: 12 }} />
            <Skeleton width="45%" height={11} style={{ marginTop: 8 }} />
          </View>
        ))}
      </View>
    );
  } else if (variant === 'rows') {
    body = items.map((i) => (
      <View key={i} style={sk.row}>
        <Skeleton width={44} height={44} radius={14} />
        <View style={{ flex: 1, gap: 8 }}>
          <Skeleton width="60%" height={14} />
          <Skeleton width="38%" height={11} />
        </View>
      </View>
    ));
  } else if (variant === 'detail') {
    body = (
      <View>
        <Skeleton height={220} radius={radii.xl} />
        <Skeleton width="65%" height={26} style={{ marginTop: 22 }} />
        <Skeleton width="40%" height={13} style={{ marginTop: 10 }} />
        <Skeleton height={13} style={{ marginTop: 22 }} />
        <Skeleton height={13} style={{ marginTop: 9 }} />
        <Skeleton width="80%" height={13} style={{ marginTop: 9 }} />
      </View>
    );
  } else {
    body = items.map((i) => (
      <View key={i} style={sk.card}>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <Skeleton width={56} height={56} radius={16} />
          <View style={{ flex: 1, gap: 9 }}>
            <Skeleton width="55%" height={15} />
            <Skeleton width="35%" height={11} />
          </View>
        </View>
        <Skeleton height={11} style={{ marginTop: 16 }} />
        <Skeleton width="70%" height={11} style={{ marginTop: 8 }} />
      </View>
    ));
  }
  return (
    <Fade style={[{ paddingVertical: 8 }, style]} delay={60}>
      {body}
    </Fade>
  );
}

const sk = StyleSheet.create({
  band: { position: 'absolute', top: 0, bottom: 0, left: 0, width: SHIMMER_BAND },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 22 },
  gridItem: { width: '48%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.line, padding: 18, marginBottom: 12 },
});

// ---------- Screen transitions (expo-router Stack screenOptions) ----------
// Android: ios_from_right = iOS-style slide with parallax; fade for role/auth swaps; sheets from bottom.
// animationDuration only applies on iOS (react-native-screens), kept for consistency.
export const screenTransitions = {
  push: { animation: 'ios_from_right', animationDuration: 280 },
  fade: { animation: 'fade', animationDuration: 220 },
  modal: { animation: 'slide_from_bottom', animationDuration: 300 },
} as const;

// Tab switches (expo-router/js-tabs screenOptions): quick cross-fade.
export const tabTransition = {
  animation: 'fade',
  transitionSpec: { animation: 'timing', config: { duration: 180, easing: Easing.out(Easing.quad) } },
} as const;
