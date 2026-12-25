import { BrandMark } from '@/components/BrandMark';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ReactNode, useEffect, useMemo, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MatchRing, petWarning } from '@/components/flowers';
import { Gutter, Page } from '@/components/layout';
import { Fade, Rise, Skeleton } from '@/components/motion';
import { ChipRow } from '@/components/pickers';
import { Avatar, Card, Img, Pill, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useContentWidth, useWide } from '@/hooks/useWide';
import { heroImage } from '@/lib/api';
import { prefetch, prefetchImages } from '@/lib/cache';
import { cityName, greeting, SPACE_META, SUN_META } from '@/lib/constants';
import type { Recommendations, Weather } from '@/lib/types';
import { seasonOfMonth, weatherIcon } from '@/lib/weather';
import { colors, fonts, shadow, space } from '@/theme';

const diningImg = require('../../../assets/images/lifestyle_dining.jpg');
const gardenerImg = require('../../../assets/images/lifestyle_gardener.jpg');

// The first card follows the calendar (Dec-Feb winter, Mar-May spring, Jun-Aug summer, Sep-Nov autumn).
const SEASON_EDIT = {
  winter: { subtitle: 'Cool-season colour and crisp blooms', image: heroImage('keukenhof') },
  spring: { subtitle: 'Fresh colour and first blooms', image: heroImage('rosegarden') },
  summer: { subtitle: 'Sun-loving, heat-proof blooms', image: heroImage('butchart') },
  autumn: { subtitle: 'Warm palettes and late blooms', image: heroImage('cottage') },
} as const;

function seasonCard() {
  const season = seasonOfMonth(new Date().getMonth() + 1);
  return {
    tag: 'In season, in love',
    eyebrow: "NATURE'S LATEST CHAPTER",
    title: `Meet the ${season} edit.`,
    subtitle: SEASON_EDIT[season].subtitle,
    image: SEASON_EDIT[season].image,
    href: '/customer/seasonal',
  };
}

const INSPIRATION_CARDS = [
  {
    tag: 'A greener home',
    eyebrow: 'INDOOR BOTANICALS',
    title: 'Find your leafy love.',
    subtitle: 'Plants for every sunny corner',
    image: heroImage('greenhouse'),
    href: '/customer/explore',
  },
  {
    tag: 'Made by you',
    eyebrow: 'FLORAL ARTISTRY',
    title: 'Say it with flowers.',
    subtitle: 'Your stems. Your story.',
    image: heroImage('flowergarden'),
    href: '/gifts',
  },
  {
    tag: 'Care & craft',
    eyebrow: 'EXPERT CARE',
    title: 'Book a gardener.',
    subtitle: 'Vetted pros, same-week visits.',
    image: heroImage('container'),
    href: '/services',
  },
];

// Same names as the Explore chips, so a tap here opens Explore already filtered.
const CATEGORIES = ['All', 'Garden flowers', 'Indoor plants', 'Fresh bouquets'] as const;
// Mirrors ExploreScreen's chip → API filter mapping (used to warm Explore's cache on tap).
const CATEGORY_QUERY = { All: {}, 'Garden flowers': { outdoor: 'true' }, 'Indoor plants': { category: 'Indoor' }, 'Fresh bouquets': { use: 'bouquet' } };

const SERVICES = [
  { icon: 'leaf-outline' as const, title: 'Book a gardener', text: 'Care, planting & lawn visits', tint: colors.sageSoft, href: '/services' as const },
  { icon: 'sparkles-outline' as const, title: 'Plan a ceremony', text: 'Fresh-flower decor', tint: colors.blush, href: '/decor' as const },
  { icon: 'gift-outline' as const, title: 'Send a bouquet', text: 'Seasonal stems & notes', tint: colors.goldSoft, href: '/gifts' as const },
];

const PICK_BADGE = { sow: 'Sow now', soon: 'Next month' } as const;

// A friendly hello that follows the clock on the person's own device.
function hello(name?: string) {
  const part = greeting();
  const first = name?.trim().split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}

// A swipeable row on phones. A desktop mouse can't swipe sideways, so wide browser
// windows lay the same cards out as a wrapping grid instead.
function CardRail({ grid, gap, snap, style, children }: { grid: boolean; gap: number; snap?: number; style?: object; children: ReactNode }) {
  if (grid) return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap, paddingHorizontal: space.gutter }, style]}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[{ paddingHorizontal: space.gutter, gap }, style]} decelerationRate="fast" snapToInterval={snap}>
      {children}
    </ScrollView>
  );
}

export default function CustomerHome() {
  const router = useRouter();
  const wide = useWide();
  // Cards are sized from the content column: the whole window on a phone, the centred column beside the sidebar on desktop.
  const width = useContentWidth();
  const inner = width - space.gutter * 2;
  const inspoWidth = wide ? (inner - 14) / 2 : width * 0.72;
  // Three picks a row: the recommender sends six, so two full rows, with room for the badges.
  const pickCols = 3;
  const pickWidth = wide ? (inner - 14 * (pickCols - 1)) / pickCols : width * 0.52;
  const { user } = useAuth();
  const garden = user?.garden;
  const city = garden?.city ?? user?.city;
  // Same query as the sign-in warm-up and the Seasons tab, so all three share one cache entry.
  const rec = useFetch<Recommendations>('/seasonal/recommendations', { city, space: garden?.spaceType });
  const weather = useFetch<Weather>('/seasonal/weather', { city });
  const tip = weather.data?.tips[0];
  const cards = useMemo(() => [seasonCard(), ...INSPIRATION_CARDS], []);
  // Desktop grid shows whole rows only, so a fourth pick is never left alone on a second row.
  const pickCount = rec.data?.topPicks.length ?? 0;
  const deskPicks = pickCount < pickCols ? pickCount : Math.min(pickCols * 2, pickCount - (pickCount % pickCols));

  // Garden edits (sunlight, pets…) change the picks without changing the query: refetch.
  const reloadRec = useRef(rec.reload);
  reloadRec.current = rec.reload;
  const gardenStamp = garden?.updatedAt;
  const lastStamp = useRef(gardenStamp);
  useEffect(() => {
    if (gardenStamp === lastStamp.current) return;
    lastStamp.current = gardenStamp;
    reloadRec.current();
  }, [gardenStamp]);

  // Warm the top-pick photos so the carousel paints without placeholders.
  useEffect(() => {
    if (rec.data) prefetchImages(rec.data.topPicks.map((p) => p.image));
  }, [rec.data]);

  return (
    <Page tabBar refreshing={rec.refreshing} onRefresh={() => { rec.refresh(); weather.refresh(); }}>
      {/* Brand Header */}
      <Rise distance={6}>
        {/* Desktop: the sidebar already carries the brand and the profile, so the column starts with the greeting. */}
        {!wide && <Gutter style={styles.brandHeader}>
          <View style={styles.logoRow}>
            <View style={styles.logoCircle}>
              <BrandMark size={40} scale={1.25} />
            </View>
            <View>
              <Text style={styles.brandLogo}>Smart Home Gardening</Text>
              <Text style={styles.brandLogoSub}>& DECORATION SYSTEM</Text>
            </View>
          </View>
          <Tap onPress={() => router.push('/customer/profile')} scaleTo={0.9} accessibilityRole="button" accessibilityLabel="Your profile">
            <View style={styles.avatarBorder}>
              <Avatar name={user?.name ?? ''} color={user?.avatarColor ?? colors.sageSoft} size={42} />
            </View>
          </Tap>
        </Gutter>}

        {/* Main Editorial Headline */}
        <Gutter style={{ marginTop: wide ? 36 : 6, marginBottom: 18 }}>
          <T variant="eyebrow">{hello(user?.name)}</T>
          <Text style={styles.mainHeading}>
            Let something{'\n'}
            <Text style={{ fontFamily: fonts.serifItalic }}>beautiful</Text> grow.
          </Text>
          <Text style={styles.subHeading}>
            Find your next bloom, your perfect corner, your new beginning.
          </Text>
        </Gutter>
      </Rise>

      {/* Horizontal Inspiration Cards */}
      <CardRail grid={wide} gap={14} snap={inspoWidth + 14}>
        {cards.map((card, idx) => (
          <Rise key={card.title} index={idx + 1} distance={14}>
            <Tap
              onPress={() => router.push(card.href as any)}
              style={[styles.inspoCard, { width: inspoWidth }, wide && { height: 300 }]}
              scaleTo={0.98}
              accessibilityRole="button"
              accessibilityLabel={`${card.title} ${card.subtitle}`}
            >
              <Img src={card.image} style={StyleSheet.absoluteFill} transition={300} />
              {/* Scrim: keeps the white copy at the bottom readable on any photo. */}
              <LinearGradient
                colors={['rgba(15,30,20,0.08)', 'rgba(15,30,20,0.3)', 'rgba(10,24,16,0.92)']}
                locations={[0, 0.42, 1]}
                style={StyleSheet.absoluteFill}
              />
              {/* Top pill badge */}
              <View style={styles.inspoBadge}>
                <Text style={styles.inspoBadgeText}>{card.tag}</Text>
              </View>

              {/* Bottom editorial content */}
              <View style={styles.inspoBottom}>
                <Text style={styles.inspoEyebrow}>{card.eyebrow}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                  <Text style={styles.inspoTitle}>{card.title}</Text>
                  <View style={styles.inspoArrow}>
                    <Ionicons name="arrow-forward" size={14} color={colors.forest} style={{ transform: [{ rotate: '-45deg' }] }} />
                  </View>
                </View>
                <Text style={styles.inspoSub}>{card.subtitle}</Text>
              </View>
            </Tap>
          </Rise>
        ))}
      </CardRail>

      {/* Weather Strip */}
      {weather.data && (
        <Fade delay={80}>
          <Gutter style={{ marginTop: 22 }}>
            <Card onPress={() => router.push('/customer/seasonal')} style={styles.weatherCard} padded={false}>
              <View style={styles.weatherTempBox}>
                <Ionicons name={weatherIcon(weather.data.current.icon)} size={22} color={colors.forest} />
                <Text style={styles.weatherDegText}>{weather.data.current.temp}°</Text>
              </View>
              <View style={{ flex: 1, paddingRight: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={styles.weatherCity}>{weather.data.city.name}</Text>
                  <Text style={styles.weatherDot}>·</Text>
                  <Text style={styles.weatherCondition}>
                    {weather.data.source === 'climate' ? 'Typical for this month' : weather.data.current.label}
                  </Text>
                  {wide && weather.data.daily[0] && (
                    <>
                      <Text style={styles.weatherDot}>·</Text>
                      <Text style={styles.weatherCondition}>H {weather.data.daily[0].max}° · L {weather.data.daily[0].min}°</Text>
                    </>
                  )}
                </View>
                <Text style={styles.weatherTip} numberOfLines={wide ? 2 : 4}>
                  {tip ? <Text style={styles.weatherTipTitle}>{tip.title}: </Text> : null}
                  {tip?.text ?? 'Check ideal water and sunlight requirements for today.'}
                </Text>
              </View>
              <View style={styles.weatherArrow}>
                <Ionicons name="chevron-forward" size={16} color={colors.forest} />
              </View>
            </Card>
          </Gutter>
        </Fade>
      )}

      {/* Services */}
      <Gutter style={{ marginTop: 32 }}>
        <T variant="eyebrow">Services</T>
        <Text style={[styles.sectionTitle, { marginTop: 4 }]}>Help, right at your door.</Text>
        <View style={styles.serviceRow}>
          {SERVICES.map((s) => (
            <Tap key={s.href} onPress={() => router.push(s.href)} style={styles.serviceCard} scaleTo={0.96} accessibilityRole="button" accessibilityLabel={`${s.title}. ${s.text}`}>
              <View style={[styles.serviceIcon, { backgroundColor: s.tint }]}>
                <Ionicons name={s.icon} size={20} color={colors.forest} />
              </View>
              <Text style={styles.serviceTitle} numberOfLines={2}>{s.title}</Text>
              <Text style={styles.serviceText} numberOfLines={3}>{s.text}</Text>
            </Tap>
          ))}
        </View>
      </Gutter>

      {/* "Find your next favourite" Section */}
      <Gutter style={{ marginTop: 32 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Text style={[styles.sectionTitle, { flexShrink: 1 }]}>Find your next favourite.</Text>
          <Tap onPress={() => router.push('/customer/seasonal')} style={styles.greenWorldPill} scaleTo={0.95} hover="chip" accessibilityRole="link" accessibilityLabel="See all seasonal picks">
            {wide && <Ionicons name="sunny-outline" size={13} color={colors.forest} />}
            <Text style={styles.greenWorldText}>{wide ? 'Seasonal guide' : 'See all'}</Text>
            <Ionicons name="chevron-forward" size={12} color={colors.forest} />
          </Tap>
        </View>
        <Text style={styles.sectionSub}>
          {rec.data
            ? rec.data.avgTemp < 8
              ? `Too cold to grow outdoors in ${rec.data.city.name} this ${rec.data.monthName}, so here’s what flowers indoors.`
              : `In season in ${rec.data.city.name} this ${rec.data.monthName}${rec.data.personalised ? ', matched to your garden' : ''}.`
            : 'Extraordinary blooms and beautiful greenery, thoughtfully selected.'}
        </Text>
      </Gutter>

      {/* Category shortcuts: open Explore already filtered. The picks below are never filtered, so "All" stays selected. */}
      <ChipRow
        options={CATEGORIES}
        value="All"
        style={{ marginTop: 10 }}
        onChange={(cat) => {
          if (cat !== 'All') {
            prefetch('/flowers', CATEGORY_QUERY[cat]);
            router.push({ pathname: '/customer/explore', params: { category: cat, t: String(Date.now()) } });
          }
        }}
      />

      {/* Horizontal Top Picks Cards */}
      <CardRail grid={wide} gap={14} style={{ marginTop: 12 }}>
        {/* Same-size placeholders while picks load, so the sections below don't jump. */}
        {!rec.data && !rec.error
          ? [0, 1, 2].map((i) => (
              <View key={`pick-skeleton-${i}`} style={{ width: pickWidth }}>
                <Skeleton height={210} radius={20} style={i % 2 === 1 ? styles.flowerPickArch : undefined} />
                <View style={{ paddingTop: 12, paddingHorizontal: 4 }}>
                  <Skeleton width="70%" height={18} />
                  <Skeleton width="50%" height={13} style={{ marginTop: 8 }} />
                </View>
              </View>
            ))
          : null}
        {rec.error && !rec.data ? (
          <View style={[styles.picksError, { width: wide ? inner : width - space.gutter * 2 }]}>
            <Ionicons name="cloud-offline-outline" size={20} color={colors.muted} />
            <Text style={[styles.sectionSub, { flex: 1, marginTop: 0 }]}>We couldn’t load this month’s picks. Check your connection and try again.</Text>
            <Tap onPress={() => rec.refresh()} style={styles.greenWorldPill} hover="chip" accessibilityRole="button">
              <Text style={styles.greenWorldText}>Try again</Text>
            </Tap>
          </View>
        ) : null}
        {(rec.data?.topPicks ?? []).slice(0, wide ? deskPicks : undefined).map((p, idx) => (
          <Rise key={p.slug} index={idx}>
            <Tap
              onPressIn={() => prefetch(`/flowers/${p.slug}`)}
              onPress={() => router.push(`/flower/${p.slug}`)}
              style={[styles.flowerPickCard, { width: pickWidth }]}
              scaleTo={0.97}
              accessibilityRole="button"
              accessibilityLabel={`${p.name}, ${p.match}% match${petWarning(p) ? ', toxic to pets' : ''}`}
            >
              <View style={[styles.flowerPickImgWrap, idx % 2 === 1 && styles.flowerPickArch]}>
                <Img src={p.image} style={StyleSheet.absoluteFill} transition={250} />
                <View style={[styles.flowerPickBadge, idx % 2 === 1 && styles.belowArch]}>
                  <Text style={styles.flowerPickBadgeText}>
                    {p.status === 'sow' || p.status === 'soon' ? PICK_BADGE[p.status] : 'Seasonal favourite'}
                  </Text>
                </View>
                <View style={[styles.matchScoreBadge, idx % 2 === 1 && styles.belowArch]}>
                  <MatchRing value={p.match} size={46} stroke={3} light />
                </View>
                {petWarning(p) && <Pill label="Toxic to pets" icon="paw" bg={colors.dangerSoft} fg={colors.danger} style={styles.flowerPickPets} />}
              </View>
              <View style={{ paddingTop: 10, paddingHorizontal: 4 }}>
                <Text style={styles.flowerPickName} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.flowerPickCategory} numberOfLines={1}>{p.category} · {SUN_META[p.sunlight]?.label ?? 'Sunlight'}</Text>
              </View>
            </Tap>
          </Rise>
        ))}
      </CardRail>

      {/* Lifestyle Feature: "Make room for beautiful moments." */}
      <Rise delay={150}>
        <Gutter style={{ marginTop: 36 }}>
          <View style={styles.lifestyleCard}>
            <Img source={diningImg} style={StyleSheet.absoluteFill} transition={300} />
            <LinearGradient
              colors={['rgba(10,22,14,0.5)', 'rgba(10,22,14,0.62)', 'rgba(10,22,14,0.94)']}
              locations={[0, 0.4, 1]}
              style={StyleSheet.absoluteFill}
            />
            <Text style={styles.lifestyleEyebrow}>THE ART OF EVERYDAY LIVING</Text>
            <Text style={styles.lifestyleTitle}>
              Make room for{'\n'}
              <Text style={{ fontFamily: fonts.serifItalic }}>beautiful</Text> moments.
            </Text>
            <Text style={styles.lifestyleSub}>
              A table to gather around. Flowers that say something. A little beauty, just because.
            </Text>
            <Tap
              onPress={() => router.push('/customer/explore')}
              style={styles.lifestyleBtn}
              scaleTo={0.95}
            >
              <Text style={styles.lifestyleBtnText}>Set the scene</Text>
              <Ionicons name="arrow-forward" size={14} color={colors.forest} style={{ transform: [{ rotate: '-45deg' }] }} />
            </Tap>
          </View>
        </Gutter>
      </Rise>

      {/* Editorial: "A little help. A whole lot of heart." */}
      <Rise delay={200}>
        <Gutter style={{ marginTop: 32 }}>
          <View style={styles.gardenerCard}>
            <Img source={gardenerImg} style={StyleSheet.absoluteFill} transition={300} />
            <LinearGradient
              colors={['rgba(10,22,14,0.5)', 'rgba(10,22,14,0.62)', 'rgba(10,22,14,0.94)']}
              locations={[0, 0.4, 1]}
              style={StyleSheet.absoluteFill}
            />
            <Text style={styles.lifestyleEyebrow}>GOOD PEOPLE. GROWING THINGS.</Text>
            <Text style={styles.lifestyleTitle}>
              A little help.{'\n'}A whole lot of heart.
            </Text>
            <Text style={styles.lifestyleSub}>
              Some people just have a way with growing things. Meet the thoughtful hands behind healthier plants, beautiful gardens, and a little more time for you.
            </Text>
            <Tap
              onPress={() => router.push('/services')}
              style={styles.gardenerBtn}
              scaleTo={0.95}
            >
              <Text style={styles.gardenerBtnText}>Meet your garden people</Text>
              <Ionicons name="arrow-forward" size={15} color={colors.white} />
            </Tap>
          </View>
        </Gutter>
      </Rise>

      {/* Garden Profile Card */}
      <Gutter style={{ marginTop: 32, marginBottom: 20 }}>
        {garden ? (
          <Card style={styles.gardenProfileCard} onPress={() => router.push('/settings/garden')}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <T variant="eyebrow">Your personal garden</T>
                <T variant="heading" style={{ marginTop: 4, fontSize: 21 }}>
                  {SPACE_META[garden.spaceType].label} in {cityName(garden.city)}
                </T>
              </View>
              <View style={styles.editCircle}>
                <Ionicons name="create-outline" size={16} color={colors.forest} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
              <Pill icon={SUN_META[garden.sunlight].icon} label={SUN_META[garden.sunlight].label} />
              <Pill icon="resize-outline" label={`${garden.size[0]!.toUpperCase()}${garden.size.slice(1)} space`} />
              <Pill icon="ribbon-outline" label={garden.experience[0]!.toUpperCase() + garden.experience.slice(1)} />
              {garden.hasPets && <Pill icon="paw-outline" label="Pets at home" bg={colors.blush} />}
            </View>
          </Card>
        ) : (
          <Tap onPress={() => router.push('/settings/garden')} style={styles.setupCard} scaleTo={0.98}>
            <View style={{ flex: 1 }}>
              <T variant="eyebrow" color={colors.sage}>Personalise</T>
              <T variant="heading" color={colors.white} style={{ marginTop: 6 }}>Tell us about your space</T>
              <T variant="caption" color={colors.onDarkMuted} style={{ marginTop: 4 }}>
                Balcony, rooftop or lawn? We’ll match flowers to your sun, space and city.
              </T>
            </View>
            <View style={styles.setupArrowCircle}>
              <Ionicons name="arrow-forward" size={18} color={colors.forest} />
            </View>
          </Tap>
        )}
      </Gutter>
    </Page>
  );
}

// A soft shadow keeps white text crisp where the photo behind it is bright.
const photoTextShadow = { textShadowColor: 'rgba(0,0,0,0.35)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 };

const styles = StyleSheet.create({
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    marginBottom: 8,
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' },
  brandLogo: { fontFamily: fonts.serif, fontSize: 18, color: colors.ink, letterSpacing: -0.3, lineHeight: 22 },
  brandLogoSub: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 15, letterSpacing: 1.1, color: colors.forestSoft, textTransform: 'uppercase' },
  avatarBorder: { borderWidth: 1.5, borderColor: colors.forest, borderRadius: 24, padding: 2 },
  mainHeading: {
    fontFamily: fonts.serif,
    fontSize: 34,
    lineHeight: 40,
    color: colors.ink,
    letterSpacing: -0.4,
    marginTop: 4,
  },
  subHeading: {
    fontFamily: fonts.regular,
    fontSize: 15.5,
    lineHeight: 23,
    color: colors.muted,
    marginTop: 6,
  },
  inspoCard: {
    height: 340,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: colors.forest,
  },
  inspoBadge: {
    position: 'absolute',
    top: 14,
    left: 14,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  inspoBadgeText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.forest },
  inspoBottom: { position: 'absolute', left: 18, right: 18, bottom: 18 },
  inspoEyebrow: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 1.6,
    color: colors.onDarkMuted,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  inspoTitle: { fontFamily: fonts.serif, fontSize: 23, lineHeight: 28, color: colors.white, flex: 1 },
  inspoArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  inspoSub: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.onDarkMuted, marginTop: 4 },
  weatherCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
  },
  weatherTempBox: {
    width: 58,
    height: 58,
    borderRadius: 16,
    backgroundColor: colors.sageSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weatherDegText: { fontFamily: fonts.serif, fontSize: 19, color: colors.forest, marginTop: -2, fontVariant: ['tabular-nums'] },
  weatherCity: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.ink },
  weatherDot: { color: colors.muted, fontSize: 13 },
  weatherCondition: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.muted },
  weatherTip: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.text, marginTop: 3 },
  weatherTipTitle: { fontFamily: fonts.semibold, color: colors.forest },
  picksError: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  weatherArrow: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 29, color: colors.ink },
  serviceRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  serviceCard: { flex: 1, padding: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  serviceIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  serviceTitle: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, color: colors.ink, marginTop: 12 },
  serviceText: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: colors.muted, marginTop: 4 },
  sectionSub: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 4 },
  greenWorldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.sageSoft,
  },
  greenWorldText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.forest },
  flowerPickCard: { borderRadius: 20 },
  flowerPickImgWrap: { height: 210, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
  flowerPickArch: { borderTopLeftRadius: 65, borderTopRightRadius: 65 },
  flowerPickBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(255,255,255,0.96)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  // Clear of the arch's curve, which would cut the corners off.
  belowArch: { top: 36 },
  flowerPickPets: { position: 'absolute', left: 10, bottom: 10 },
  flowerPickBadgeText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.forest },
  matchScoreBadge: { position: 'absolute', top: 8, right: 8 },
  flowerPickName: { fontFamily: fonts.serif, fontSize: 18, lineHeight: 23, color: colors.ink },
  flowerPickCategory: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted, marginTop: 2 },
  lifestyleCard: {
    borderRadius: 24,
    overflow: 'hidden',
    padding: 22,
    minHeight: 280,
    justifyContent: 'flex-end',
    backgroundColor: colors.forest,
  },
  lifestyleEyebrow: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 1.6,
    color: colors.onDarkMuted,
    textTransform: 'uppercase',
    marginBottom: 8,
    ...photoTextShadow,
  },
  lifestyleTitle: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.white, ...photoTextShadow },
  lifestyleSub: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.onDarkMuted, marginTop: 8, ...photoTextShadow },
  lifestyleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: colors.white,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    marginTop: 16,
  },
  lifestyleBtnText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.forest },
  gardenerCard: {
    borderRadius: 24,
    overflow: 'hidden',
    padding: 22,
    minHeight: 290,
    justifyContent: 'flex-end',
    backgroundColor: colors.forest,
  },
  gardenerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: colors.forest,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
    marginTop: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  gardenerBtnText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.white },
  gardenProfileCard: { backgroundColor: colors.surface, borderRadius: 20 },
  editCircle: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  setupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.forest,
    borderRadius: 22,
    padding: 20,
    ...shadow,
  },
  setupArrowCircle: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
});