import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PickCard } from '@/components/flowers';
import { Gutter, Page } from '@/components/layout';
import { Crossfade, Fade, Rise } from '@/components/motion';
import { CitySheet, Segmented } from '@/components/pickers';
import { Chip, EmptyState, ErrorState, Img, Loading, SectionHeader, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { heroImage } from '@/lib/api';
import { prefetchImages } from '@/lib/cache';
import { SPACE_META } from '@/lib/constants';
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

export default function Seasonal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [city, setCity] = useState(user?.garden?.city ?? user?.city ?? 'islamabad');
  const [spaceType, setSpaceType] = useState<SpaceType | undefined>(user?.garden?.spaceType);
  const [tab, setTab] = useState<'blooming' | 'sowNow' | 'comingSoon'>('blooming');
  const [pickCity, setPickCity] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const focused = useIsFocused();

  useEffect(() => {
    if (user?.garden) {
      setCity(user.garden.city);
      setSpaceType(user.garden.spaceType);
    }
  }, [user?.garden]);

  const rec = useFetch<Recommendations>('/seasonal/recommendations', { city, space: spaceType });
  const weather = useFetch<Weather>('/seasonal/weather', { city });
  const r = rec.data;
  const w = weather.data;
  const list = r ? r[tab] : [];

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
      <View style={styles.hero}>
        {/* The photo waits for the season (forest backdrop until then) so it never swaps mid-view. */}
        {r && <Img src={heroImage(SEASON_IMG[r.season.id as keyof typeof SEASON_IMG] ?? 'cottage')} style={StyleSheet.absoluteFill} transition={350} />}
        {/* Scrim: darker at the top too, so the eyebrow and title read clearly on bright photos. */}
        <LinearGradient colors={['rgba(10,24,16,0.72)', 'rgba(10,24,16,0.5)', 'rgba(10,24,16,0.94)']} locations={[0, 0.42, 1]} style={StyleSheet.absoluteFill} />
        <Gutter style={{ paddingTop: insets.top + 14 }}>
          <Tap onPress={() => setPickCity(true)} style={styles.cityPill} scaleTo={0.95} accessibilityRole="button" accessibilityLabel={`City: ${r?.city.name ?? 'loading'}. Change city`}>
            <Ionicons name="location" size={14} color={colors.forest} />
            <Text style={styles.cityText}>{r?.city.name ?? '…'}</Text>
            <Ionicons name="chevron-down" size={14} color={colors.forest} />
          </Tap>
          <Rise distance={8}>
            <Text style={styles.eyebrow}>{r ? `${r.season.label} · ${r.monthName}` : 'Seasonal guide'}</Text>
            <Text style={styles.title} accessibilityRole="header">What to grow{'\n'}right now.</Text>
            {r && <Text style={styles.sub}>{r.city.zoneLabel} climate · avg {r.avgTemp}°C this month</Text>}
          </Rise>

          {w && (
            <Fade delay={100} style={styles.weatherCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Ionicons name={weatherIcon(w.current.icon)} size={34} color={colors.white} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.temp}>{w.current.temp}°</Text>
                  <Text style={styles.cond}>{w.current.label} · feels {w.current.feelsLike}°</Text>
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
                  <View key={d.date} style={{ alignItems: 'center', flex: 1, gap: 4 }} accessible accessibilityLabel={`${i === 0 ? 'Today' : DAY[new Date(d.date).getDay()]}: high ${d.max}, low ${d.min}`}>
                    <Text style={[styles.day, i === 0 && { color: colors.onDark, fontFamily: fonts.semibold }]}>{i === 0 ? 'Today' : DAY[new Date(d.date).getDay()]}</Text>
                    <Ionicons name={weatherIcon(d.icon)} size={18} color={colors.white} />
                    <Text style={styles.dayTemp}>{d.max}°</Text>
                    <Text style={styles.dayMin}>{d.min}°</Text>
                  </View>
                ))}
              </View>
              {w.source === 'climate' && <Text style={[styles.day, { marginTop: 10 }]}>Offline · showing climate averages</Text>}
            </Fade>
          )}
        </Gutter>
      </View>

      {/* Weather tips */}
      {w && (
        <>
          <Gutter style={{ marginTop: 26 }}>
            <SectionHeader eyebrow="Weather-wise care" title="This week’s garden tips" />
          </Gutter>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 12 }}>
            {w.tips.map((t, i) => (
              <Rise key={t.title} index={i}>
                <View style={[styles.tip, { backgroundColor: TONE[t.tone].bg }]}>
                  <View style={styles.tipIcon}>
                    <Ionicons name={(t.icon + '-outline') in Ionicons.glyphMap ? ((t.icon + '-outline') as any) : (t.icon as any)} size={19} color={TONE[t.tone].fg} />
                  </View>
                  <T variant="subheading" style={{ marginTop: 12 }} color={TONE[t.tone].fg}>{t.title}</T>
                  <T variant="caption" style={{ marginTop: 4, color: colors.text, fontSize: 13.5, lineHeight: 20 }}>{t.text}</T>
                </View>
              </Rise>
            ))}
          </ScrollView>
        </>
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
        <SectionHeader eyebrow={r?.personalised ? 'Matched to your garden' : 'In-season flowers'} title="Recommended for you" action="Calendar" onAction={() => router.push({ pathname: '/calendar', params: { city } })} />
        <Segmented
          options={[
            { key: 'blooming', label: `Blooming${r ? ` · ${r.blooming.length}` : ''}` },
            { key: 'sowNow', label: `Sow now${r ? ` · ${r.sowNow.length}` : ''}` },
            { key: 'comingSoon', label: `Next${r ? ` · ${r.comingSoon.length}` : ''}` },
          ]}
          value={tab}
          onChange={setTab}
          style={{ marginBottom: 16 }}
        />
        {rec.loading && !r ? (
          <Loading variant="cards" />
        ) : rec.error && !r ? (
          <ErrorState message={rec.error} onRetry={rec.refresh} />
        ) : (
          // Tab switches cross-fade; cards are keyed by slug, so a flower that appears in both
          // lists stays put and only new cards rise in.
          <Crossfade contentKey={tab}>
            {list.length === 0 ? (
              <EmptyState icon="flower-outline" title="Nothing here this month" text="Try another tab or check the seasonal calendar." />
            ) : (
              <View style={{ gap: 12 }}>
                {list.slice(0, 12).map((p, i) => (
                  <Rise key={p.slug} index={i}>
                    <PickCard pick={p} />
                  </Rise>
                ))}
              </View>
            )}
          </Crossfade>
        )}
      </Gutter>

      <CitySheet visible={pickCity} value={city} onClose={() => setPickCity(false)} onSelect={(id) => { setCity(id); setPickCity(false); }} />
    </Page>
  );
}

function StatusScrim({ visible }: { visible: boolean }) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: colors.bg, opacity: 0.96 }} />;
}

const styles = StyleSheet.create({
  hero: { paddingBottom: 22, backgroundColor: colors.forest, borderBottomLeftRadius: radius.xl + 4, borderBottomRightRadius: radius.xl + 4, overflow: 'hidden' },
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
  personalise: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: colors.sageSoft },
});
