import { useLocalSearchParams, useRouter } from 'expo-router';
import { ComponentRef, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Legend, MonthStrip } from '@/components/flowers';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Crossfade, Rise } from '@/components/motion';
import { CitySheet, Segmented } from '@/components/pickers';
import { Card, EmptyState, ErrorState, Img, Loading, Pill, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useContentWidth, useWide } from '@/hooks/useWide';
import { prefetch } from '@/lib/cache';
import { CITIES, cityName, MONTHS } from '@/lib/constants';
import { colors, fonts, radius, space } from '@/theme';

type CalFlower = { slug: string; name: string; localName: string; image: string; category: string; bloom: number[]; sow: number[]; notes: string[] };
type Calendar = { city: { id: string; name: string; zoneLabel: string }; temps: number[]; seasons: { id: string; label: string }[]; flowers: CalFlower[] };

const MONTH_W = 68;
const MONTH_GAP = 8;
const WIDE_GAP = 6;

export default function CalendarScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ city?: string }>();
  // A mistyped city in the address bar falls back to the person's own.
  const linkCity = CITIES.some((c) => c.id === params.city) ? params.city : undefined;
  const [city, setCity] = useState(linkCity ?? user?.garden?.city ?? user?.city ?? 'islamabad');
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [mode, setMode] = useState<'bloom' | 'sow'>('bloom');
  const [pick, setPick] = useState(false);
  // stale: a new city is loading and the previous one's calendar is still on screen, so it is dimmed.
  const { data, stale, loading, error, errorStatus, refresh } = useFetch<Calendar>('/seasonal/calendar', { city });
  const monthsRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const wide = useWide();
  const [rowW, setRowW] = useState(0);
  const contentW = useContentWidth();
  // Desktop: flower rows sit two to a line, so a busy month isn't one very long column.
  const rowCardW = wide ? Math.floor((contentW - space.gutter * 2 - 10) / 2) : undefined;

  const list = useMemo(() => (data ? data.flowers.filter((f) => (mode === 'bloom' ? f.bloom : f.sow).includes(month)) : []), [data, mode, month]);
  const maxT = data ? Math.max(...data.temps) : 40;
  const minT = data ? Math.min(...data.temps) : 0;
  const counts = useMemo(
    () => ({ bloom: data ? data.flowers.filter((f) => f.bloom.includes(month)).length : 0, sow: data ? data.flowers.filter((f) => f.sow.includes(month)).length : 0 }),
    [data, month]
  );

  // Desktop month grid: one row of twelve when each tile can fit "Monsoon" at 12px (about 60px),
  // otherwise two rows of six, so a narrow window never squeezes the labels.
  const cols = rowW && (rowW - space.gutter * 2 - 11 * WIDE_GAP) / 12 < 60 ? 6 : 12;
  // A hair under the exact share so sub-pixel rounding can't push the last tile onto a new line.
  const tileW = rowW ? (rowW - space.gutter * 2 - (cols - 1) * WIDE_GAP) / cols - 0.1 : undefined;

  // One month tile: average temperature bar, month and season. `fill` sizes it to the desktop grid.
  const renderMonth = (i: number, fill: boolean) => {
    if (!data) return null;
    const m = MONTHS[i]!;
    const active = month === i + 1;
    const t = data.temps[i]!;
    const h = 18 + ((t - minT) / Math.max(1, maxT - minT)) * 46;
    return (
      <Tap
        key={m}
        onPress={() => setMonth(i + 1)}
        style={[styles.month, fill && (tileW ? { width: tileW } : styles.monthFill), active && styles.monthActive]}
        scaleTo={0.93}
        accessibilityRole="button"
        accessibilityLabel={`${m}, ${data.seasons[i]!.label}, average ${t} degrees`}
        accessibilityState={{ selected: active }}
      >
        <Text style={[styles.temp, active && { color: colors.white }]}>{t}°</Text>
        <View style={{ height: 64, justifyContent: 'flex-end' }}>
          <View style={{ width: 8, height: h, borderRadius: 4, backgroundColor: active ? colors.sage : t >= 30 ? colors.terracotta : t <= 12 ? '#8DB3C2' : colors.gold }} />
        </View>
        <Text style={[styles.monthLabel, active && { color: colors.white }]}>{m}</Text>
        <Text style={[styles.season, active && { color: colors.onDarkMuted }]} numberOfLines={2}>{data.seasons[i]!.label}</Text>
      </Tap>
    );
  };

  return (
    <Page>
      <TopBar title="Planting calendar" />
      <Gutter>
        <T variant="eyebrow">Plan your year</T>
        <T variant="title" style={{ marginTop: 6 }}>A year of blooms in</T>
        <Tap onPress={() => setPick(true)} style={styles.cityRow} haptic={false} accessibilityRole="button" accessibilityLabel={`City: ${cityName(city)}. Change city`}>
          <T variant="title" color={colors.forest} style={{ fontFamily: fonts.serifItalic, textDecorationLine: 'underline' }}>{cityName(city)}</T>
          <T variant="title" color={colors.forest}> ▾</T>
        </Tap>
        {data && <T variant="caption" style={stale && styles.stale}>{data.city.zoneLabel} climate · outdoor months, from average temperatures</T>}
      </Gutter>

      {/* Temperature + month picker */}
      {data &&
        (wide ? (
          // Desktop: the months sit in a grid instead of a sideways scroller, which a mouse can't
          // swipe (and its scrollbar is hidden).
          <View style={[styles.monthRow, stale && styles.stale]} pointerEvents={stale ? 'none' : 'auto'} onLayout={(e) => setRowW(e.nativeEvent.layout.width)}>
            {MONTHS.map((_, i) => renderMonth(i, true))}
          </View>
        ) : (
          <ScrollView
            ref={monthsRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            style={stale && styles.stale}
            onLayout={() => monthsRef.current?.scrollTo({ x: Math.max(0, (month - 3) * (MONTH_W + MONTH_GAP)), animated: false })}
            contentContainerStyle={{ paddingHorizontal: space.gutter, gap: MONTH_GAP, paddingVertical: 18 }}
          >
            {MONTHS.map((_, i) => renderMonth(i, false))}
          </ScrollView>
        ))}

      <Gutter style={!data && { marginTop: 16 }}>
        <Segmented
          options={[
            { key: 'bloom', label: `In bloom${data && !stale ? ` · ${counts.bloom}` : ''}` },
            { key: 'sow', label: `Sow / plant${data && !stale ? ` · ${counts.sow}` : ''}` },
          ]}
          value={mode}
          onChange={setMode}
        />
        <View style={{ marginTop: 14, marginBottom: 16 }}>
          <Legend currentLabel={month === new Date().getMonth() + 1 ? 'This month' : `Selected: ${MONTHS[month - 1]}`} />
        </View>

        {loading && !data ? (
          <Loading variant="rows" count={5} />
        ) : error && !data ? (
          <ErrorState message={error} status={errorStatus} onRetry={refresh} />
        ) : list.length === 0 && !stale ? (
          <EmptyState
            icon="calendar-outline"
            title={`A quiet month for ${mode === 'bloom' ? 'blooms' : 'sowing'}`}
            text={`Nothing in the library ${mode === 'bloom' ? 'flowers' : 'is sown or planted'} in ${cityName(city)} in ${MONTHS[month - 1]}. Pick another month to plan ahead.`}
            action={`See ${MONTHS[month % 12]}`}
            actionIcon="arrow-forward"
            onAction={() => setMonth((month % 12) + 1)}
          />
        ) : (
          // Month / mode switches cross-fade the list; rows keep their key (slug) so shared ones don't replay.
          <View style={stale && styles.stale} pointerEvents={stale ? 'none' : 'auto'}>
          <Crossfade contentKey={`${mode}-${month}`} style={wide ? { flexDirection: 'row', flexWrap: 'wrap', gap: 10 } : { gap: 10 }}>
            {list.map((f, i) => (
              <Rise key={f.slug} index={i} style={rowCardW ? { width: rowCardW } : undefined}>
                {/* Touch-down warms the detail cache (deduped; skipped when already fresh). */}
                {/* Desktop pairs: both cards in a line take the taller one's height. */}
                <View onTouchStart={() => prefetch(`/flowers/${f.slug}`, { city })} style={wide ? { flex: 1 } : undefined}>
                  <Card padded={false} onPress={() => router.push({ pathname: '/flower/[slug]', params: { slug: f.slug, city } })} style={[styles.row, wide && { flex: 1 }]}>
                    <Img src={f.image} style={styles.thumb} />
                    <View style={{ flex: 1, gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <T variant="subheading" style={{ fontFamily: fonts.serif, fontSize: 18, flexShrink: 1 }} numberOfLines={1}>{f.name}</T>
                        <Pill label={f.category} />
                      </View>
                      <MonthStrip bloom={f.bloom} sow={f.sow} current={month} compact />
                      {f.notes[0] && <T variant="caption" numberOfLines={2} color={colors.terracotta}>{f.notes[0]}</T>}
                    </View>
                  </Card>
                </View>
              </Rise>
            ))}
          </Crossfade>
          </View>
        )}
      </Gutter>

      <CitySheet
        visible={pick}
        value={city}
        onClose={() => setPick(false)}
        onSelect={(id) => {
          setCity(id);
          setPick(false);
          // Web: keep ?city= in the address bar in step, so reloading or sharing the page keeps the chosen city.
          if (Platform.OS === 'web') router.setParams({ city: id });
        }}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  cityRow: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 6, alignSelf: 'flex-start' },
  month: { width: MONTH_W, paddingVertical: 12, paddingHorizontal: 4, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', gap: 6 },
  monthFill: { flex: 1, width: undefined, minWidth: 0 },
  monthRow: { flexDirection: 'row', flexWrap: 'wrap', gap: WIDE_GAP, paddingHorizontal: space.gutter, paddingVertical: 18 },
  monthActive: { backgroundColor: colors.forest, borderColor: colors.forest },
  temp: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink, fontVariant: ['tabular-nums'] },
  monthLabel: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.ink },
  // 12px minimum; two short lines fit labels like "Late summer". Fixed height keeps tiles aligned.
  season: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 14, height: 28, color: colors.muted, textAlign: 'center' },
  stale: { opacity: 0.45 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 },
  thumb: { width: 58, height: 58, borderRadius: 14, backgroundColor: colors.surfaceAlt },
});
