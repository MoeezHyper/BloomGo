import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PickCard } from '@/components/flowers';
import { Gutter, Page } from '@/components/layout';
import { Crossfade, Fade, Rise } from '@/components/motion';
import { ChipRow, CitySheet, Segmented } from '@/components/pickers';
import { Button, Chip, EmptyState, ErrorState, Img, Loading, SectionHeader, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useContentWidth, useWide } from '@/hooks/useWide';
import { heroImage } from '@/lib/api';
import { prefetchImages } from '@/lib/cache';
import { CITIES, cityName, MONTHS, SPACE_META } from '@/lib/constants';
import type { Recommendations, SpaceType, Weather } from '@/lib/types';
import { weatherIcon } from '@/lib/weather';
import { colors, fonts, radius, space } from '@/theme';

const SEASON_IMG = { winter: 'keukenhof', spring: 'flowergarden', summer: 'butchart', monsoon: 'greenhouse', autumn: 'cottage' } as const;
const TONE = {
  alert: { bg: '#FBE7E2', fg: colors.danger },
  warm: { bg: colors.goldSoft, fg: colors.goldText },
  cool: { bg: '#E3EEF2', fg: '#2F5D6E' },
  neutral: { bg: colors.sageSoft, fg: colors.forest },
};
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// Forecast dates are plain "YYYY-MM-DD" (read as UTC midnight), so take the UTC weekday:
// the local one slips back a day in browsers west of UTC.
const dayName = (date: string) => DAY[new Date(date).getUTCDay()];

// Planning ahead: the next twelve months, starting with this one.
const NOW_MONTH = new Date().getMonth() + 1;
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => ((NOW_MONTH - 1 + i) % 12) + 1);
const monthLabel = (m: number) => (m === NOW_MONTH ? `${MONTHS[m - 1]} · Now` : MONTHS[m - 1]!);
const MONTH_LABELS = MONTH_OPTIONS.map(monthLabel);

const GRID_GAP = 12;

export default function Seasonal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  // Web: a city picked here rides in ?city=, so reloading or sharing the page keeps it.
  const params = useLocalSearchParams<{ city?: string; month?: string }>();
  const urlCity = Platform.OS === 'web' && CITIES.some((c) => c.id === params.city) ? params.city : undefined;
  const urlMonth = Platform.OS === 'web' && MONTH_OPTIONS.includes(Number(params.month)) ? Number(params.month) : undefined;
  const [month, setMonth] = useState(urlMonth ?? NOW_MONTH);
  const urlCityRef = useRef(urlCity);
  urlCityRef.current = urlCity;
  const [city, setCity] = useState(urlCity ?? user?.garden?.city ?? user?.city ?? 'islamabad');
  const [spaceType, setSpaceType] = useState<SpaceType | undefined>(user?.garden?.spaceType);
  const [tab, setTab] = useState<'blooming' | 'sowNow' | 'comingSoon'>('blooming');
  // Long lists open at twelve cards; "Show all" reveals the rest.
  const [showAll, setShowAll] = useState(false);
  const [pickCity, setPickCity] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const focused = useIsFocused();
  const wide = useWide();
  // Desktop grids: cards share the column exactly, so the last one ends where the headings and tabs do.
  // Rounded down so sub-pixel widths never push a card onto the next row.
  const inner = useContentWidth() - space.gutter * 2;
  const cellW = (cols: number) => Math.floor((inner - GRID_GAP * (cols - 1)) / cols);

  // Follow the garden profile when it really changes. Keyed on its values, not the object:
  // re-fetching the user (/auth/me on load, saving the profile) makes a new garden object,
  // which would otherwise throw away a city or space the user just picked here.
  // A city from the address bar wins on load; a later garden change still takes over.
  const gardenCity = user?.garden?.city;
  const gardenSpace = user?.garden?.spaceType;
  const seenGarden = useRef(urlCity ? `${gardenCity}|${gardenSpace}` : '');
  useEffect(() => {
    const k = `${gardenCity}|${gardenSpace}`;
    if (k === seenGarden.current) return;
    seenGarden.current = k;
    if (gardenCity) {
      setCity(gardenCity);
      setSpaceType(gardenSpace);
      if (urlCityRef.current) router.setParams({ city: gardenCity });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gardenCity, gardenSpace]);

  // This month keeps the same query as Home and the sign-in warm-up, so they share one cache entry.
  useEffect(() => setShowAll(false), [tab, city, month, spaceType]);
  const rec = useFetch<Recommendations>('/seasonal/recommendations', { city, space: spaceType, month: month === NOW_MONTH ? undefined : String(month) });
  const ahead = month !== NOW_MONTH;
  const weather = useFetch<Weather>('/seasonal/weather', { city });
  const r = rec.data;
  // A failed load for a new city must not leave the old city's weather under the new name.
  const w = weather.error && weather.data?.city.id !== city ? null : weather.data;
  const list = r ? r[tab] : [];
  // While a new city or space loads, the previous reply stays on screen but dimmed (and the
  // weather card covered), so the hero never pairs one city's name with another's weather.
  const recStale = !!r && rec.loading;
  const weatherStale = !!w && weather.loading;
  const recFailed = !!rec.error && !rec.loading && (!r || r.city.id !== city);
  // The hero's season and climate lines and the tab counts come from the recommendations; drop them when those failed for this city.
  const hero = recFailed ? null : r;
  // Rooms stay warm, so the "too cold outdoors" note is only for the other spaces.
  const tooCold = !!hero && hero.avgTemp < 8 && (spaceType ?? gardenSpace) !== 'indoor';

  // Garden edits that keep the same city/space (sunlight, pets…) still change the matches.
  const reloadRec = useRef(rec.reload);
  reloadRec.current = rec.reload;
  const gardenStamp = user?.garden?.updatedAt;
  const lastStamp = useRef(gardenStamp);
  useEffect(() => {
    if (gardenStamp === lastStamp.current) return;
    lastStamp.current = gardenStamp;
    reloadRec.current();
  }, [gardenStamp]);

  // Warm the photos behind all three tabs so switching Blooming / Sow now / Next is instant.
  useEffect(() => {
    if (r) prefetchImages([...r.blooming.slice(0, 8), ...r.sowNow.slice(0, 8), ...r.comingSoon.slice(0, 8)].map((p) => p.image));
  }, [r]);

  return (
    <Page
      tabBar
      edgeTop={false}
      scrollEventThrottle={32}
      onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 60)}
      overlay={<StatusScrim visible={scrolled} />}
      refreshing={rec.refreshing} onRefresh={() => { rec.refresh(); weather.refresh(); }}>
      {focused && <StatusBar style={scrolled ? 'dark' : 'light'} />}
      {/* Season hero */}
      {/* Desktop: the hero sits in the content column, so it gets breathing room and four round corners. */}
      <View style={[styles.hero, wide && styles.heroWide]}>
        {/* The photo waits for the season (forest backdrop until then) so it never swaps mid-view. */}
        {hero && <Img large src={heroImage(SEASON_IMG[hero.season.id as keyof typeof SEASON_IMG] ?? 'cottage')} style={StyleSheet.absoluteFill} transition={350} />}
        {/* Scrim: darker at the top too, so the eyebrow and title read clearly on bright photos. */}
        <LinearGradient colors={['rgba(10,24,16,0.72)', 'rgba(10,24,16,0.5)', 'rgba(10,24,16,0.94)']} locations={[0, 0.42, 1]} style={StyleSheet.absoluteFill} />
        <Gutter style={{ paddingTop: insets.top + 14 }}>
          <Tap onPress={() => setPickCity(true)} style={styles.cityPill} scaleTo={0.95} accessibilityRole="button" accessibilityLabel={`City: ${cityName(city)}. Change city`}>
            <Ionicons name="location" size={14} color={colors.forest} />
            <Text style={styles.cityText}>{cityName(city)}</Text>
            <Ionicons name="chevron-down" size={14} color={colors.forest} />
          </Tap>
          <Rise distance={8}>
            <Text style={styles.eyebrow}>{hero ? `${hero.season.label} · ${hero.monthName}` : 'Seasonal guide'}</Text>
            <Text style={styles.title} accessibilityRole="header">What to grow{'\n'}{ahead ? `in ${hero?.monthName ?? MONTHS[month - 1]}.` : 'right now.'}</Text>
            {hero && <Text style={[styles.sub, recStale && styles.stale]}>{hero.city.zoneLabel} climate · avg {hero.avgTemp}°C {ahead ? `in ${hero.monthName}` : 'this month'}</Text>}
          </Rise>

          {w && (
            <Fade delay={100} style={styles.weatherCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Ionicons name={weatherIcon(w.current.icon)} size={34} color={colors.white} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.temp}>{w.current.temp}°</Text>
                  <Text style={styles.cond}>{w.source === 'climate' ? 'Seasonal average' : `${w.current.label} · feels ${w.current.feelsLike}°`}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 5 }}>
                  <View style={styles.metaRow} accessible accessibilityLabel={`Humidity ${w.current.humidity}%`}>
                    <Ionicons name="water-outline" size={14} color={colors.onDarkMuted} />
                    <Text style={styles.meta}>{w.current.humidity}%</Text>
                  </View>
                  <View style={styles.metaRow} accessible accessibilityLabel={`Wind ${w.current.wind} kilometres per hour`}>
                    <Ionicons name="flag-outline" size={14} color={colors.onDarkMuted} />
                    <Text style={styles.meta}>{w.current.wind} km/h</Text>
                  </View>
                </View>
              </View>
              <View style={styles.forecast}>
                {w.daily.slice(0, 7).map((d, i) => (
                  <View key={d.date} style={{ alignItems: 'center', flex: 1, gap: 4 }} accessible accessibilityLabel={`${i === 0 ? 'Today' : dayName(d.date)}: high ${d.max}, low ${d.min}`}>
                    <Text style={[styles.day, i === 0 && { color: colors.onDark, fontFamily: fonts.semibold }]}>{i === 0 ? 'Today' : dayName(d.date)}</Text>
                    <Ionicons name={weatherIcon(d.icon)} size={18} color={colors.white} />
                    <Text style={styles.dayTemp}>{d.max}°</Text>
                    <Text style={styles.dayMin}>{d.min}°</Text>
                  </View>
                ))}
              </View>
              {w.source === 'climate' && (
                <View style={[styles.metaRow, { marginTop: 12 }]}>
                  <Ionicons name="information-circle-outline" size={14} color={colors.onDarkMuted} />
                  <Text style={styles.day}>Live weather is unavailable right now · showing typical conditions for this month</Text>
                </View>
              )}
              {weatherStale && (
                <View style={styles.weatherLoading} accessibilityLiveRegion="polite">
                  <ActivityIndicator color={colors.white} />
                  <Text style={styles.cond}>Checking the weather in {cityName(city)}…</Text>
                </View>
              )}
            </Fade>
          )}
        </Gutter>
      </View>

      {/* Weather tips */}
      {w && (
        <View style={weatherStale && styles.stale} pointerEvents={weatherStale ? 'none' : 'auto'}>
          <Gutter style={{ marginTop: 26 }}>
            <SectionHeader eyebrow="Weather-wise care" title="This week’s garden tips" />
          </Gutter>
          {wide ? (
            // Desktop: a mouse can't swipe a sideways row, so the tips wrap into a grid instead.
            <Gutter style={styles.tipGrid}>
              {w.tips.map((t, i) => (
                <Rise key={t.title} index={i} style={{ width: cellW(w.tips.length % 3 === 0 ? 3 : 2) }}>
                  <TipCard tip={t} style={styles.tipFill} />
                </Rise>
              ))}
            </Gutter>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 12 }}>
              {w.tips.map((t, i) => (
                <Rise key={t.title} index={i}>
                  <TipCard tip={t} style={{ flexGrow: 1 }} />
                </Rise>
              ))}
            </ScrollView>
          )}
        </View>
      )}

      {/* Space suitability */}
      <Gutter style={{ marginTop: 30 }}>
        <SectionHeader eyebrow="Space suitability" title="Where are you growing?" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(Object.keys(SPACE_META) as SpaceType[]).map((k) => (
            <Chip key={k} label={SPACE_META[k].label} icon={SPACE_META[k].icon} active={spaceType === k} onPress={() => setSpaceType(spaceType === k ? undefined : k)} />
          ))}
        </View>
        {!user?.garden && (
          <Tap onPress={() => router.push('/settings/garden')} style={styles.personalise} haptic={false} accessibilityRole="button">
            <Ionicons name="sparkles-outline" size={16} color={colors.forest} />
            <T variant="caption" style={{ flex: 1, color: colors.forest, fontFamily: fonts.medium }}>Set up your garden profile for sunlight & pet-aware matches.</T>
            <Ionicons name="chevron-forward" size={16} color={colors.forest} />
          </Tap>
        )}
      </Gutter>

      {/* Recommendations */}
      <Gutter style={{ marginTop: 30 }}>
        <SectionHeader eyebrow={r?.personalised ? 'Matched to your garden' : 'In-season flowers'} title={ahead ? `Recommended for ${hero?.monthName ?? MONTHS[month - 1]}` : 'Recommended for you'} action="Calendar" onAction={() => router.push({ pathname: '/calendar', params: { city } })} />
      </Gutter>
      {/* Plan ahead: pick any of the next twelve months. */}
      <ChipRow
        options={MONTH_LABELS}
        value={monthLabel(month)}
        onChange={(label) => {
          const m = MONTH_OPTIONS[MONTH_LABELS.indexOf(label)]!;
          setMonth(m);
          if (Platform.OS === 'web') router.setParams({ month: m === NOW_MONTH ? undefined : String(m) });
        }}
        style={{ marginBottom: 14 }}
      />
      <Gutter>
        <Segmented
          options={[
            { key: 'blooming', label: `Blooming${hero ? ` · ${hero.blooming.length}` : ''}` },
            { key: 'sowNow', label: `${ahead ? 'Sow' : 'Sow now'}${hero ? ` · ${hero.sowNow.length}` : ''}` },
            { key: 'comingSoon', label: `Next${hero ? ` · ${hero.comingSoon.length}` : ''}` },
          ]}
          value={tab}
          onChange={setTab}
          style={{ marginBottom: 16 }}
        />
        {rec.loading && !r ? (
          <Loading variant="cards" />
        ) : recFailed ? (
          <ErrorState message={rec.error ?? ''} onRetry={() => { rec.refresh(); weather.refresh(); }} />
        ) : (
          // Tab switches cross-fade; cards are keyed by slug, so a flower that appears in both
          // lists stays put and only new cards rise in.
          <View style={recStale && styles.stale} pointerEvents={recStale ? 'none' : 'auto'}>
            <Crossfade contentKey={tab}>
              {list.length === 0 ? (
                <EmptyState
                  icon={tooCold ? 'snow-outline' : 'flower-outline'}
                  title={tab === 'sowNow' ? `Nothing to sow in ${hero?.monthName ?? 'this month'}` : tab === 'comingSoon' ? `No new blooms ${ahead ? `in ${MONTHS[month % 12]}` : 'next month'}` : `Nothing in flower in ${hero?.monthName ?? 'this month'}`}
                  text={
                    hero && tooCold
                      ? `${hero.city.name} averages ${hero.avgTemp}°C in ${hero.monthName}, too cold to sow outdoors. Pick a warmer month above to plan ahead.`
                      : 'Try another tab, or pick a different month above to plan ahead.'
                  }
                  action={`See ${MONTHS[(month % 12)]}`}
                  onAction={() => {
                    const next = (month % 12) + 1;
                    setMonth(next);
                    if (Platform.OS === 'web') router.setParams({ month: next === NOW_MONTH ? undefined : String(next) });
                  }}
                />
              ) : (
                // Desktop shows two cards per row so they don't stretch across the whole column.
                <View style={wide ? styles.pickGrid : { gap: 12 }}>
                  {(showAll ? list : list.slice(0, 12)).map((p, i) => (
                    <Rise key={p.slug} index={i} style={wide ? { width: cellW(2) } : undefined}>
                      <PickCard pick={p} city={r?.city.id} month={r?.month} space={spaceType} style={wide ? { flex: 1 } : undefined} />
                    </Rise>
                  ))}
                </View>
              )}
              {list.length > 12 && (
                <Button
                  title={showAll ? 'Show fewer' : `Show all ${list.length}`}
                  kind="secondary"
                  small
                  iconRight={showAll ? 'chevron-up' : 'chevron-down'}
                  onPress={() => setShowAll((v) => !v)}
                  style={{ alignSelf: 'center', marginTop: 16 }}
                />
              )}
            </Crossfade>
          </View>
        )}
      </Gutter>

      <CitySheet
        visible={pickCity}
        value={city}
        onClose={() => setPickCity(false)}
        onSelect={(id) => {
          setCity(id);
          setPickCity(false);
          if (Platform.OS === 'web') router.setParams({ city: id });
        }}
      />
    </Page>
  );
}

function TipCard({ tip: t, style }: { tip: Weather['tips'][number]; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.tip, { backgroundColor: TONE[t.tone].bg }, style]}>
      <View style={styles.tipIcon}>
        <Ionicons name={(t.icon + '-outline') in Ionicons.glyphMap ? ((t.icon + '-outline') as any) : (t.icon as any)} size={19} color={TONE[t.tone].fg} />
      </View>
      <T variant="subheading" style={{ marginTop: 12 }} color={TONE[t.tone].fg}>{t.title}</T>
      <T variant="caption" style={{ marginTop: 4, color: colors.text, fontSize: 13.5, lineHeight: 20 }}>{t.text}</T>
    </View>
  );
}

function StatusScrim({ visible }: { visible: boolean }) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: colors.bg, opacity: 1 }} />;
}

const styles = StyleSheet.create({
  hero: { paddingBottom: 22, backgroundColor: colors.forest, borderBottomLeftRadius: radius.xl + 4, borderBottomRightRadius: radius.xl + 4, overflow: 'hidden' },
  heroWide: { marginTop: 24, marginHorizontal: space.gutter, borderRadius: radius.xl + 4, paddingTop: 10 },
  cityPill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.bg, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  cityText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.forest },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 16, letterSpacing: 1.8, color: colors.onDark, textTransform: 'uppercase', marginTop: 22 },
  title: { fontFamily: fonts.serif, fontSize: 40, lineHeight: 45, color: colors.white, marginTop: 8 },
  sub: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 20, color: colors.onDarkMuted, marginTop: 6 },
  // Dark glass (not white glass) so the small forecast text keeps its contrast over the photo.
  weatherCard: { marginTop: 22, padding: 16, borderRadius: radius.lg, backgroundColor: 'rgba(8,20,13,0.42)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  temp: { fontFamily: fonts.serif, fontSize: 34, lineHeight: 38, color: colors.white, fontVariant: ['tabular-nums'] },
  cond: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 19, color: colors.onDarkMuted },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  meta: { fontFamily: fonts.semibold, fontSize: 13, color: colors.onDarkMuted, fontVariant: ['tabular-nums'] },
  forecast: { flexDirection: 'row', marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.2)' },
  day: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.onDarkMuted },
  dayTemp: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, color: colors.white, fontVariant: ['tabular-nums'] },
  dayMin: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 16, color: colors.onDarkMuted, fontVariant: ['tabular-nums'] },
  tip: { width: 230, minHeight: 170, padding: 16, borderRadius: radius.lg },
  tipIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.8)', alignItems: 'center', justifyContent: 'center' },
  // Three tips per row in the 880px desktop column; cells in a row share the tallest height.
  tipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  tipFill: { width: '100%', flex: 1 },
  pickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  stale: { opacity: 0.45 },
  weatherLoading: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.lg, backgroundColor: 'rgba(8,20,13,0.92)', alignItems: 'center', justifyContent: 'center', gap: 10 },
  personalise: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: colors.sageSoft },
});
