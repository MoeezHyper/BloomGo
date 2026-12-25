import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Extrapolation, interpolate, runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlowerCard, HeartButton, Legend, MonthStrip, useFlowerGrid } from '@/components/flowers';
import { Animated, Rise, useReducedMotion } from '@/components/motion';
import { Button, Card, EmptyState, ErrorState, IconButton, Img, Loading, Pill, SectionHeader, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useContentWidth, useWide } from '@/hooks/useWide';
import { imageUrl } from '@/lib/api';
import { prefetchImages } from '@/lib/cache';
import { COLOR_SWATCH, DIFFICULTY_LABEL, SPACE_META, SUN_META, WATER_META } from '@/lib/constants';
import type { Flower, FlowerSummary } from '@/lib/types';
import { colors, fonts, radius, shadow, space } from '@/theme';

const HERO = 440;
// Desktop: the hero sits inside the content column as a rounded card instead of bleeding to its edges.
const WIDE_TOP = 24;
const WIDE_BTN_TOP = WIDE_TOP + 16;
// 44px buttons centred in the 64px header.
const HEADER_BTN_TOP = 10;

const CARE: { key: keyof Flower['care']; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'water', label: 'Watering', icon: 'water-outline' },
  { key: 'light', label: 'Light', icon: 'sunny-outline' },
  { key: 'soil', label: 'Soil', icon: 'layers-outline' },
  { key: 'feeding', label: 'Feeding', icon: 'nutrition-outline' },
  { key: 'pruning', label: 'Pruning', icon: 'cut-outline' },
  { key: 'propagation', label: 'Propagation', icon: 'git-branch-outline' },
];

// "all year round", "not suited to this climate": capitalised where the value stands on its own.
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function FlowerDetail() {
  // city, space: what the seasonal guide was showing, so its months and these are the same.
  const { slug, city, space: growSpace } = useLocalSearchParams<{ slug: string; city?: string; space?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const wide = useWide();
  const grid = useFlowerGrid(3);
  const contentW = useContentWidth();
  // Two care cards per row on desktop; one column on phones.
  const careW = wide ? Math.floor((contentW - space.gutter * 2 - 10) / 2) : undefined;
  const { data, loading, error, notFound, refresh } = useFetch<{ flower: Flower & { local: { indoor?: boolean } }; related: FlowerSummary[] }>(`/flowers/${slug}`, { city, space: growSpace });
  const [darkBar, setDarkBar] = useState(false);
  const focused = useIsFocused();

  // Scroll-linked hero (UI thread): parallax + pull-to-zoom on the photo, cream header fades in.
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    y.value = e.contentOffset.y;
  });
  // Status bar icons turn dark once the cream header is showing.
  useAnimatedReaction(
    () => y.value > HERO - 120,
    (dark, prev) => {
      if (dark !== prev) runOnJS(setDarkBar)(dark);
    }
  );
  const heroImg = useAnimatedStyle(() => {
    if (reduced) return {};
    return {
      transform: [
        { translateY: interpolate(y.value, [0, HERO], [0, HERO * 0.4], Extrapolation.CLAMP) },
        { scale: interpolate(y.value, [-200, 0], [1.4, 1], Extrapolation.CLAMP) },
      ],
    };
  });
  // Hero title drifts up and fades as it scrolls under the header.
  const heroText = useAnimatedStyle(() => {
    if (reduced) return {};
    return {
      opacity: interpolate(y.value, [0, HERO * 0.55], [1, 0], Extrapolation.CLAMP),
      transform: [{ translateY: interpolate(y.value, [0, HERO], [0, -HERO * 0.12], Extrapolation.CLAMP) }],
    };
  });
  const headerBg = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [HERO - 160, HERO - 80], [0, 1], Extrapolation.CLAMP) }));

  // Desktop: the buttons start inside the rounded hero, then move up to sit centred in the header.
  const headerBtns = useAnimatedStyle(() => ({
    transform: [{ translateY: wide ? interpolate(y.value, [HERO - 160, HERO - 80], [0, HEADER_BTN_TOP - WIDE_BTN_TOP], Extrapolation.CLAMP) : 0 }],
  }));

  // Warm the "Similar blooms" photos so the carousel is ready when it scrolls into view.
  useEffect(() => {
    if (data) prefetchImages(data.related.map((r) => r.image));
  }, [data]);

  const month = new Date().getMonth() + 1;
  const assistant = user?.role === 'customer' ? '/customer/assistant' : user?.role === 'admin' ? null : '/pro/assistant';
  // Opened straight from a link or after a reload there is no page to go back to, so Back
  // lands on the flower library instead of doing nothing.
  const library = () => router.replace((user?.role === 'customer' ? '/customer/explore' : user?.role === 'admin' ? '/admin/explore' : user ? '/pro/explore' : '/') as any);
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else library();
  };

  if (!data) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 10 }}>
        <View style={{ paddingHorizontal: 20, marginBottom: 12 }}>
          <IconButton icon="chevron-back" onPress={goBack} accessibilityLabel="Back" />
        </View>
        <View style={{ paddingHorizontal: space.gutter }}>
          {error && !loading ? (
            // A mistyped or removed flower link: trying again can't help, so offer the library.
            notFound ? (
              <EmptyState icon="flower-outline" title="Flower not found" text="This flower isn’t in the library. It may have been renamed or the link is incomplete." action="Browse the library" onAction={library} />
            ) : (
              <ErrorState message={error} onRetry={refresh} />
            )
          ) : (
            <Loading variant="detail" />
          )}
        </View>
      </View>
    );
  }

  const f = data.flower;
  // Months for a plant kept in a room differ from the city's outdoor ones, so say which these are.
  const place = f.local.indoor ? `Indoors in ${f.local.city.name}` : f.local.city.name;

  const stats = [
    { icon: SUN_META[f.sunlight].icon, label: 'Light', value: SUN_META[f.sunlight].label },
    { icon: WATER_META[f.water].icon, label: 'Water', value: WATER_META[f.water].label },
    { icon: 'ribbon-outline' as const, label: 'Care', value: DIFFICULTY_LABEL[f.difficulty] },
    { icon: 'resize-outline' as const, label: 'Height', value: f.heightCm >= 100 ? `${(f.heightCm / 100).toFixed(1)} m` : `${f.heightCm} cm` },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Only while in front: a page opened over this one sets its own status bar icons. */}
      {focused && <StatusBar style={darkBar ? 'dark' : 'light'} />}
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
      >
        <View style={[{ height: HERO, overflow: 'hidden', backgroundColor: colors.forest }, wide && styles.heroWide]}>
          <Animated.View style={[StyleSheet.absoluteFill, heroImg]}>
            <Img src={f.image} large placeholder={{ uri: imageUrl(f.image) }} placeholderContentFit="cover" style={StyleSheet.absoluteFill} transition={250} />
          </Animated.View>
          {/* Top scrim for the buttons/status bar, bottom scrim for the title. */}
          <LinearGradient colors={['rgba(10,22,14,0.5)', 'rgba(10,22,14,0)', 'rgba(10,22,14,0.15)', 'rgba(10,24,16,0.9)']} locations={[0, 0.25, 0.5, 1]} style={StyleSheet.absoluteFill} />
          <Animated.View style={[styles.heroText, wide && { left: 32, right: 32, bottom: 52 }, heroText]}>
            <Rise delay={60} distance={14}>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                <Pill label={f.category} bg="rgba(255,255,255,0.95)" />
                {f.local.inSeason && <Pill label={`In season · ${place}`} icon="sunny-outline" bg={colors.sage} />}
              </View>
              <Text style={styles.name} accessibilityRole="header">{f.name}</Text>
              <Text style={styles.sci}>
                {f.localName !== f.name ? `${f.localName} · ` : ''}
                <Text style={{ fontFamily: fonts.serifItalic }}>{f.scientificName}</Text>
              </Text>
            </Rise>
          </Animated.View>
        </View>

        {/* Stats card overlapping the hero */}
        <Rise delay={120} style={{ paddingHorizontal: wide ? space.gutter + 24 : space.gutter, marginTop: -26 }}>
          <View style={styles.stats}>
            {stats.map((s, i) => (
              <View key={s.label} style={[styles.stat, i > 0 && { borderLeftWidth: 1, borderLeftColor: colors.line }]} accessible accessibilityLabel={`${s.label}: ${s.value}`}>
                <Ionicons name={s.icon} size={20} color={colors.forest} />
                <T variant="caption" style={{ marginTop: 6, fontSize: 12.5, lineHeight: 16 }}>{s.label}</T>
                <T style={{ fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19, textAlign: 'center' }} color={colors.ink} numberOfLines={1}>{s.value}</T>
              </View>
            ))}
          </View>
        </Rise>

        <View style={{ paddingHorizontal: space.gutter, marginTop: 26 }}>
          <T style={{ fontFamily: fonts.serifItalic, fontSize: 21, lineHeight: 28 }} color={colors.forest}>“{f.tagline}”</T>
          <T variant="body" style={{ marginTop: 12 }}>{f.description}</T>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
            {f.colors.map((c) => (
              <View key={c} style={styles.colorChip}>
                <View style={[styles.swatch, { backgroundColor: COLOR_SWATCH[c] ?? colors.line }]} />
                <T style={{ fontFamily: fonts.medium, fontSize: 13 }} color={colors.text}>{c[0]!.toUpperCase() + c.slice(1)}</T>
              </View>
            ))}
            {/* Centred on the taller colour chips beside them. */}
            {f.fragrant && <Pill label="Fragrant" icon="flower-outline" bg={colors.blush} style={styles.tagPill} />}
            <Pill label={f.toxicToPets ? 'Toxic to pets' : 'Pet safe'} icon="paw-outline" bg={f.toxicToPets ? colors.dangerSoft : colors.sageSoft} fg={f.toxicToPets ? colors.danger : colors.forest} style={styles.tagPill} />
          </View>

          {f.toxicToPets && user?.garden?.hasPets && (
            <View style={styles.petNote}>
              <Ionicons name="paw" size={18} color={colors.danger} />
              <T variant="label" color={colors.danger} style={{ flex: 1 }}>Toxic to cats and dogs. Keep it out of your pets’ reach.</T>
            </View>
          )}

          {/* Local calendar */}
          <Card style={{ marginTop: 26 }}>
            <T variant="eyebrow">Your local calendar</T>
            <T variant="heading" style={{ marginTop: 4 }}>{place}</T>
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 14 }}>
              <View style={styles.window}>
                <Ionicons name="flower-outline" size={16} color={colors.forest} />
                <View style={{ flex: 1 }}>
                  <T variant="caption">Blooms</T>
                  <T variant="bodyStrong" style={{ fontSize: 14 }}>{sentence(f.local.bloomWindow)}</T>
                </View>
              </View>
              <View style={[styles.window, { backgroundColor: colors.goldSoft }]}>
                <Ionicons name="leaf-outline" size={16} color={colors.goldText} />
                <View style={{ flex: 1 }}>
                  <T variant="caption">Sow / plant</T>
                  <T variant="bodyStrong" style={{ fontSize: 14 }}>{sentence(f.local.sowWindow)}</T>
                </View>
              </View>
            </View>
            <View style={{ marginTop: 16 }}>
              <MonthStrip bloom={f.local.bloomMonths} sow={f.local.sowMonths} current={month} />
            </View>
            <View style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <Legend />
              <Tap
                onPress={() => router.push({ pathname: '/calendar', params: { city: f.local.city.id } })}
                haptic={false}
                hover="clear"
                // The padding is only the hover area: pull the text back in line with the card's edge
                // (right edge beside the legend on desktop, left edge on its own line on phones).
                style={[styles.calLink, wide ? { marginRight: -10 } : { marginLeft: -10 }]}
                accessibilityRole="link"
                accessibilityLabel={`Open the planting calendar for ${f.local.city.name}`}
              >
                <T style={{ fontFamily: fonts.semibold, fontSize: 13.5 }} color={colors.forest}>Planting calendar</T>
                <Ionicons name="arrow-forward" size={14} color={colors.forest} />
              </Tap>
            </View>
            {f.local.notes.map((n) => (
              <View key={n} style={styles.note}>
                <Ionicons name="information-circle-outline" size={16} color={colors.terracotta} />
                <T variant="caption" style={{ flex: 1, color: colors.text }}>{n}</T>
              </View>
            ))}
          </Card>

          {/* Care guide */}
          <SectionHeader eyebrow="Care guide" title="How to keep it thriving" style={{ marginTop: 32 }} />
          <View style={wide ? { flexDirection: 'row', flexWrap: 'wrap', gap: 10 } : { gap: 10 }}>
            {CARE.map((c, i) => (
              <Rise key={c.key} index={i} style={careW ? { width: careW } : undefined}>
                <View style={[styles.care, wide && { flex: 1 }]}>
                  <View style={styles.careIcon}>
                    <Ionicons name={c.icon} size={19} color={colors.forest} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T variant="subheading" style={{ fontSize: 15 }}>{c.label}</T>
                    <T variant="body" style={{ fontSize: 15, lineHeight: 22, marginTop: 2 }}>{f.care[c.key]}</T>
                  </View>
                </View>
              </Rise>
            ))}
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
            <T variant="caption" style={{ width: '100%' }}>Grows well in</T>
            {f.spaces.map((s) => (
              <Pill key={s} label={SPACE_META[s].label} icon={SPACE_META[s].icon} />
            ))}
            {f.potFriendly && <Pill label="Pot friendly" icon="cube-outline" bg={colors.goldSoft} fg={colors.goldText} />}
          </View>

          {/* Precautions */}
          <View style={styles.precautions}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={[styles.careIcon, { backgroundColor: 'rgba(255,255,255,0.7)' }]}>
                <Ionicons name="shield-outline" size={19} color={colors.terracotta} />
              </View>
              <T variant="heading" style={{ fontSize: 21 }}>Precautions</T>
            </View>
            {f.precautions.map((p) => (
              <View key={p} style={styles.bullet}>
                <View style={styles.dot} />
                <T variant="body" style={{ flex: 1, fontSize: 15, lineHeight: 22 }}>{p}</T>
              </View>
            ))}
          </View>

          {/* Problems */}
          <SectionHeader eyebrow="Troubleshooting" title="Common problems" style={{ marginTop: 30 }} />
          <Card padded={false}>
            {f.problems.map((p, i) => (
              <View key={p.issue} style={[{ padding: 16 }, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="bug-outline" size={16} color={colors.terracotta} />
                  <T variant="subheading" style={{ fontSize: 15 }}>{p.issue}</T>
                </View>
                <T variant="body" style={{ fontSize: 15, lineHeight: 22, marginTop: 4 }}>{p.fix}</T>
              </View>
            ))}
          </Card>

          {assistant && (
            <Button
              title={`Ask about ${f.name}`}
              icon="chatbubble-ellipses-outline"
              onPress={() => router.push({ pathname: assistant as any, params: { flower: f.slug, ask: `Tell me about ${f.name}`, t: String(Date.now()) } })}
              style={wide ? { marginTop: 26, alignSelf: 'flex-start', paddingHorizontal: 28 } : { marginTop: 22 }}
            />
          )}
        </View>

        {data.related.length > 0 && (
          <>
            <View style={{ paddingHorizontal: space.gutter, marginTop: 36 }}>
              <SectionHeader eyebrow="You may also love" title="Similar blooms" />
            </View>
            {wide ? (
              // A mouse wheel can't scroll a sideways carousel, so desktop shows the picks as a grid.
              <View style={[grid.gridStyle, { paddingHorizontal: space.gutter }]}>
                {data.related.map((r) => (
                  <FlowerCard key={r.slug} flower={r} width={grid.cardW} />
                ))}
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 14 }}>
                {data.related.map((r) => (
                  <FlowerCard key={r.slug} flower={r} width={width * 0.42} />
                ))}
              </ScrollView>
            )}
          </>
        )}
      </Animated.ScrollView>

      {/* Floating header */}
      <Animated.View pointerEvents="none" style={[styles.headerBg, { height: insets.top + 64 }, headerBg]}>
        <T variant="subheading" style={{ fontFamily: fonts.serif, fontSize: 20, lineHeight: 26, marginTop: insets.top + 18, paddingHorizontal: 72 }} numberOfLines={1}>{f.name}</T>
      </Animated.View>
      <Animated.View style={[styles.headerBtns, wide ? { top: WIDE_BTN_TOP, left: space.gutter + 16, right: space.gutter + 16 } : { top: insets.top + 8 }, headerBtns]}>
        <IconButton icon="chevron-back" onPress={goBack} bg="rgba(255,255,255,0.96)" bordered={false} accessibilityLabel="Back" />
        <HeartButton slug={f.slug} size={44} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  heroWide: { marginTop: WIDE_TOP, marginHorizontal: space.gutter, borderRadius: 28 },
  calLink: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10 },
  heroText: { position: 'absolute', left: space.gutter, right: space.gutter, bottom: 46 },
  name: { fontFamily: fonts.serif, fontSize: 44, lineHeight: 50, color: colors.white },
  sci: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: colors.onDarkMuted, marginTop: 2 },
  stats: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.lg, paddingVertical: 16, ...shadow },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  colorChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  tagPill: { alignSelf: 'center' },
  petNote: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, padding: 14, borderRadius: 14, backgroundColor: colors.dangerSoft },
  swatch: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)' },
  window: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', padding: 12, borderRadius: 14, backgroundColor: colors.sageSoft },
  note: { flexDirection: 'row', gap: 8, marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: '#FBF1EC' },
  care: { flexDirection: 'row', gap: 14, padding: 16, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line },
  careIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  precautions: { marginTop: 26, padding: 20, borderRadius: radius.lg, backgroundColor: '#FBEDE8', gap: 10 },
  bullet: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.terracotta, marginTop: 8 },
  headerBg: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.bg, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.line },
  headerBtns: { position: 'absolute', left: space.gutter, right: space.gutter, flexDirection: 'row', justifyContent: 'space-between' },
});
