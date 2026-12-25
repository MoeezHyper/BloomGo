import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Wordmark } from '@/components/auth/parts';
import { Animated, EASE_OUT, Fade, PressableScale, Rise, useReducedMotion } from '@/components/motion';
import { Button, Img } from '@/components/ui';
import { useWide } from '@/hooks/useWide';
import { welcomeHero } from '@/lib/welcomeHero';
import { fetchCached, prefetchImages } from '@/lib/cache';
import { colors, fonts, motion, space } from '@/theme';


// Warms the image cache (memory + disk) with the first flower photos while someone reads the
// welcome screen or types their password, so the home screen paints with images after sign-in.
// Public catalogue only; once per app session.
let warmed = false;
function warmPublicImages() {
  if (warmed) return;
  warmed = true;
  fetchCached<{ flowers: { image?: string }[] }>('/flowers')
    .then((r) => prefetchImages(r.flowers.slice(0, 12).map((f) => f.image)))
    .catch(() => {
      warmed = false;
    });
}

export default function Welcome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = width < 380;
  const reduced = useReducedMotion();
  // Desktop browsers: keep the copy and buttons in a readable column instead of spanning the window.
  const wide = useWide();

  // The photo fades up from the forest background and settles from a slight zoom.
  // Transform and opacity only, so it runs on the UI thread. The reveal starts when the photo
  // has actually been drawn (onDisplay), so a slow decode never fades into an empty area and then
  // pops; a fallback timer starts it anyway so a failed load never leaves the screen blank.
  const reveal = useSharedValue(reduced ? 1 : 0);
  const settle = useSharedValue(reduced ? 1 : 0);
  const revealed = useRef(reduced);
  const startReveal = useCallback(() => {
    if (revealed.current) return;
    revealed.current = true;
    reveal.value = withTiming(1, { duration: 520, easing: EASE_OUT });
    settle.value = withTiming(1, { duration: 2200, easing: EASE_OUT });
    // Shared values are stable refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const fallback = setTimeout(startReveal, 1200);
    const t = setTimeout(warmPublicImages, 900);
    return () => {
      clearTimeout(fallback);
      clearTimeout(t);
    };
  }, [startReveal]);
  const heroStyle = useAnimatedStyle(() => ({ opacity: reveal.value, transform: [{ scale: 1.06 - 0.06 * settle.value }] }));

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Animated.View style={[StyleSheet.absoluteFill, heroStyle]}>
        <Img source={welcomeHero(width > height)} style={StyleSheet.absoluteFill} transition={0} onDisplay={startReveal} onError={startReveal} />
      </Animated.View>
      {/* Scrim: darkens the top for the status bar and wordmark, and the area behind the copy: the
          lower half on phones, the left side on desktop so the rest of the photo stays bright. */}
      {wide ? (
        <>
          <LinearGradient
            colors={['rgba(8,20,13,0.45)', 'rgba(8,20,13,0)', 'rgba(8,20,13,0.12)', 'rgba(8,20,13,0.62)']}
            locations={[0, 0.2, 0.5, 1]}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={['rgba(8,20,13,0.8)', 'rgba(8,20,13,0.62)', 'rgba(8,20,13,0)']}
            locations={[0, 0.34, 0.72]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </>
      ) : (
        <LinearGradient
          colors={['rgba(8,20,13,0.5)', 'rgba(8,20,13,0)', 'rgba(8,20,13,0.14)', 'rgba(8,20,13,0.76)', 'rgba(8,20,13,0.95)']}
          locations={[0, 0.18, 0.36, 0.58, 1]}
          style={StyleSheet.absoluteFill}
        />
      )}

      <View style={[styles.top, { paddingTop: insets.top + space.lg }, wide && styles.topWide]}>
        <Fade delay={120} duration={motion.slow}>
          <Wordmark light />
        </Fade>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.lg }, wide && styles.bottomWide]}>
        <Rise delay={220} distance={16}>
          <Text style={[styles.title, compact && styles.titleCompact, wide && styles.titleWide]} accessibilityRole="header">
            Bring the garden home.
          </Text>
        </Rise>
        <Rise delay={300} distance={12}>
          <Text style={[styles.sub, wide && styles.subWide]}>Flowers chosen for your city and season, with trusted gardeners and decorators when you want a hand.</Text>
        </Rise>
        <Rise delay={400} distance={12} style={[styles.actions, wide && styles.actionsWide]}>
          <Button title="Get started" kind="light" onPress={() => router.push('/register')} />
        </Rise>
        <Rise delay={460} distance={10} style={wide && styles.actionsWide}>
          <PressableScale
            onPress={() => router.push('/login')}
            scaleTo={0.97}
            accessibilityRole="button"
            accessibilityLabel="I already have an account. Sign in"
            style={styles.secondary}
          >
            <Text style={styles.secondaryText}>
              I already have an account. <Text style={styles.secondaryStrong}>Sign in</Text>
            </Text>
          </PressableScale>
        </Rise>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.forestDeep, overflow: 'hidden' },
  top: { paddingHorizontal: space.page },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.page },
  topWide: { paddingHorizontal: 64, paddingTop: 40 },
  bottomWide: { right: undefined, width: 720, paddingLeft: 64, paddingRight: 0, paddingBottom: 56 },
  titleWide: { fontSize: 58, lineHeight: 64 },
  subWide: { fontSize: 18, lineHeight: 27, maxWidth: 460 },
  actionsWide: { maxWidth: 420 },
  title: { fontFamily: fonts.serif, fontSize: 46, lineHeight: 52, color: colors.onDark, letterSpacing: -0.6 },
  titleCompact: { fontSize: 40, lineHeight: 46 },
  sub: { fontFamily: fonts.regular, fontSize: 16.5, lineHeight: 25, color: colors.onDarkMuted, marginTop: space.lg, maxWidth: 340 },
  actions: { marginTop: space.xxxl },
  secondary: { height: 56, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
  secondaryText: { fontFamily: fonts.regular, fontSize: 16, color: colors.onDarkMuted },
  secondaryStrong: { fontFamily: fonts.semibold, color: colors.onDark },
});
