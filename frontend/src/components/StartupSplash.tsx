import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { BrandMark } from '@/components/BrandMark';
import { EASE_OUT } from '@/components/motion';
import { colors, fonts } from '@/theme';

// Background shared with the native splash (app.json → expo-splash-screen backgroundColor).
export const SPLASH_BG = '#163824';
// The native splash draws assets/splash-icon.png at this width (app.json imageWidth).
const NATIVE_IMAGE = 200;
// Shortest time the startup screen stays up, so the intro can play once.
const MIN_SHOW = 1700;

// Animated startup screen. It takes over from the native splash with the mark in exactly
// the same place, lifts it to make room for the name, then fades away once the app is ready.
export function StartupSplash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const reduce = useReducedMotion();
  const [minElapsed, setMinElapsed] = useState(false);

  const lift = useSharedValue(0); // 0 = native-splash position, 1 = final
  const text = useSharedValue(0);
  const glow = useSharedValue(0);
  const bar = useSharedValue(0);
  const out = useSharedValue(1);

  useEffect(() => {
    const t = setTimeout(() => setMinElapsed(true), reduce ? 500 : MIN_SHOW);
    if (reduce) {
      lift.value = 1;
      text.value = 1;
      glow.value = 1;
    } else {
      glow.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) });
      lift.value = withDelay(180, withTiming(1, { duration: 620, easing: EASE_OUT }));
      text.value = withDelay(420, withTiming(1, { duration: 560, easing: EASE_OUT }));
      bar.value = withDelay(700, withRepeat(withSequence(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 0 })), -1));
    }
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready || !minElapsed) return;
    out.value = withTiming(0, { duration: reduce ? 120 : 360, easing: Easing.out(Easing.quad) }, (finished) => {
      if (finished) runOnJS(onDone)();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, minElapsed]);

  const rootStyle = useAnimatedStyle(() => ({ opacity: out.value }));
  const markStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -58 * lift.value }, { scale: 1 - 0.1 * lift.value + 0.04 * (1 - out.value) }],
  }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: 0.9 * glow.value, transform: [{ scale: 0.8 + 0.2 * glow.value }] }));
  const textStyle = useAnimatedStyle(() => ({ opacity: text.value, transform: [{ translateY: 14 * (1 - text.value) }] }));
  const barStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -60 + 120 * bar.value }], opacity: text.value }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, rootStyle]} pointerEvents="auto">
      <StatusBar style="light" />
      <Animated.View style={[styles.glow, glowStyle]} pointerEvents="none">
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#3A7A55" stopOpacity="1" />
              <Stop offset="1" stopColor={SPLASH_BG} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#glow)" />
        </Svg>
      </Animated.View>
      <Animated.View style={markStyle}>
        <BrandMark size={NATIVE_IMAGE} scale={1.2} />
      </Animated.View>
      <Animated.View style={[styles.words, textStyle]}>
        <Text style={styles.name}>Smart Home Gardening</Text>
        <Text style={styles.sub}>{'& DECORATION SYSTEM'}</Text>
      </Animated.View>
      <View style={styles.footer}>
        <View style={styles.track}>
          <Animated.View style={[styles.bar, barStyle]} />
        </View>
        <Animated.Text style={[styles.tagline, textStyle]}>Grow something beautiful</Animated.Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: SPLASH_BG, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  glow: { position: 'absolute', width: 560, height: 560, marginTop: -90 },
  words: { position: 'absolute', top: '50%', marginTop: 24, alignItems: 'center' },
  name: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, color: colors.onDark, letterSpacing: -0.3 },
  sub: { marginTop: 8, fontFamily: fonts.semibold, fontSize: 12.5, letterSpacing: 2.6, color: '#E9C98F' },
  footer: { position: 'absolute', bottom: 72, alignItems: 'center' },
  track: { width: 120, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.16)', overflow: 'hidden' },
  bar: { width: 60, height: 3, borderRadius: 2, backgroundColor: '#E9C98F' },
  tagline: { marginTop: 16, fontFamily: fonts.medium, fontSize: 14, color: colors.onDarkMuted, letterSpacing: 0.2 },
});
