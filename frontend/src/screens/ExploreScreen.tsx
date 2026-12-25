import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { FlowerCard, useFlowerGrid } from '@/components/flowers';
import { Gutter, Page, Sheet } from '@/components/layout';
import { Animated, Pop, presets, Rise } from '@/components/motion';
import { ChipRow } from '@/components/pickers';
import { Button, Chip, EmptyState, ErrorState, Input, Loading, Pill, T, Tap } from '@/components/ui';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { prefetchImages } from '@/lib/cache';
import { COLOR_SWATCH, DIFFICULTY_LABEL, SPACE_META, SUN_META } from '@/lib/constants';
import type { FlowerSummary } from '@/lib/types';
import { colors, fonts } from '@/theme';

const CATEGORIES = ['All', 'Garden flowers', 'Indoor plants', 'Fresh bouquets', 'Bulb', 'Climber'] as const;
type Category = (typeof CATEGORIES)[number];
const isCategory = (c?: string): c is Category => !!c && (CATEGORIES as readonly string[]).includes(c);

type Filters = { sunlight?: string; difficulty?: string; space?: string; color?: string; petSafe?: boolean; fragrant?: boolean; inSeason?: boolean };

// '' = best match when searching, otherwise the library's own order.
// `note` is the hint shown beside the result count while that order is on.
const SORTS = [
  { key: '', label: 'Recommended', icon: 'sparkles-outline', note: '' },
  { key: 'season', label: 'In season', icon: 'sunny-outline', note: 'in season first' },
  { key: 'easy', label: 'Easiest', icon: 'happy-outline', note: 'easiest first' },
  { key: 'name', label: 'A–Z', icon: 'text-outline', note: 'A–Z' },
] as const;
type Sort = (typeof SORTS)[number]['key'];

export default function ExploreScreen() {
  const { cols, cardW, gridStyle } = useFlowerGrid();
  const wide = useWide();
  const { width } = useWindowDimensions();
  // Phones break the title onto two balanced lines; anything wider keeps it on one.
  const oneLine = wide || width >= 600;
  // Home's category shortcuts open this tab with ?category=…&t=… (t makes repeat taps count).
  const params = useLocalSearchParams<{ category?: string; t?: string }>();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<Category>(isCategory(params.category) ? params.category : 'All');

  useEffect(() => {
    if (isCategory(params.category)) setCategory(params.category);
  }, [params.category, params.t]);
  const [filters, setFilters] = useState<Filters>({});
  const [draft, setDraft] = useState<Filters>({});
  const [sheet, setSheet] = useState(false);
  const [sort, setSort] = useState<Sort>('');
  const [draftSort, setDraftSort] = useState<Sort>('');

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Friendly chips → API filters.
  const chipQuery = useMemo(() => {
    if (category === 'Garden flowers') return { outdoor: 'true' };
    if (category === 'Indoor plants') return { category: 'Indoor' };
    if (category === 'Fresh bouquets') return { use: 'bouquet' };
    return category === 'All' ? {} : { category };
  }, [category]);

  const query = useMemo(
    () => ({
      q,
      ...chipQuery,
      ...filters,
      petSafe: filters.petSafe ? 'true' : undefined,
      fragrant: filters.fragrant ? 'true' : undefined,
      inSeason: filters.inSeason ? 'true' : undefined,
      sort: sort || undefined,
    }),
    [q, chipQuery, filters, sort]
  );
  // stale: a new search or filter is loading and the previous flowers are still on screen, so they are dimmed.
  const { data, stale, loading, error, errorStatus, refresh, refreshing } = useFetch<{ total: number; city: { name: string }; flowers: FlowerSummary[] }>('/flowers', query as any);
  const activeCount = Object.values(filters).filter(Boolean).length;

  // Warm the photos of the first rows (expo-image memory + disk) as soon as a list arrives.
  useEffect(() => {
    if (data) prefetchImages(data.flowers.slice(0, 16).map((f) => f.image));
  }, [data]);

  const sortNote = SORTS.find((o) => o.key === sort)?.note;
  const clearAll = () => {
    setFilters({});
    setSearch('');
    setQ('');
    setCategory('All');
  };

  const toggle = <K extends keyof Filters>(k: K, v: Filters[K]) => setDraft((d) => ({ ...d, [k]: d[k] === v ? undefined : v }));

  return (
    <Page tabBar refreshing={refreshing} onRefresh={refresh} stickyHeaderIndices={[1]}>
      <Gutter>
        {/* Eyebrow and pill share the top line, so the title gets the full width below them. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <T variant="eyebrow">The flower library</T>
          <View style={styles.greenWorldPill}>
            <Ionicons name="leaf-outline" size={13} color={colors.forest} />
            <Text style={styles.greenWorldText}>Your green world</Text>
          </View>
        </View>
        <T variant="display" accessibilityRole="header" style={{ marginTop: 8, fontSize: wide ? 40 : 34, lineHeight: wide ? 46 : 40 }}>
          {oneLine ? 'Find your next favourite.' : 'Find your next\nfavourite.'}
        </T>
        <T variant="body" color={colors.muted} style={{ marginTop: 8 }}>
          Extraordinary blooms and beautiful greenery, thoughtfully selected.
        </T>
      </Gutter>

      <View style={{ backgroundColor: colors.bg, paddingTop: 18, paddingBottom: 10 }}>
        <Gutter style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Input
            style={{ flex: 1 }}
            pill
            icon="search-outline"
            placeholder="Find something lovely…"
            value={search}
            onChangeText={setSearch}
            // Enter searches straight away instead of waiting for the typing pause.
            onSubmitEditing={() => setQ(search.trim())}
            returnKeyType="search"
            right={search ? <Ionicons name="close-circle" size={19} color={colors.muted} onPress={() => setSearch('')} accessibilityLabel="Clear search" hitSlop={10} /> : undefined}
          />
          <Tap
            onPress={() => {
              setDraft(filters);
              setDraftSort(sort);
              setSheet(true);
            }}
            style={[styles.filterBtn, activeCount > 0 && { backgroundColor: colors.forest, borderColor: colors.forest }]}
            scaleTo={0.92}
            accessibilityRole="button"
            accessibilityLabel={activeCount ? `Filters, ${activeCount} active` : 'Filters'}
          >
            <Ionicons name="options-outline" size={20} color={activeCount ? colors.white : colors.forest} />
            {activeCount > 0 && (
              <Animated.View entering={presets.enter} exiting={presets.exit} style={styles.badge}>
                <Pop trigger={activeCount}>
                  <Text style={styles.badgeText}>{activeCount}</Text>
                </Pop>
              </Animated.View>
            )}
          </Tap>
        </Gutter>
        <ChipRow options={CATEGORIES} value={category} onChange={setCategory} style={{ marginTop: 10 }} />
      </View>

      <Gutter style={{ marginTop: 8 }}>
        {/* When nothing matched, the empty state says so and offers to clear the filters. */}
        {data && data.total > 0 && !error && (
          <View style={styles.countRow}>
            <Text style={[styles.count, stale && styles.stale]}>
              <Text style={styles.countNum}>{data.total}</Text> {data.total === 1 ? 'flower' : 'flowers'}
              {sortNote ? ` · ${sortNote}` : ''}
            </Text>
            {activeCount > 0 && (
              <Animated.View entering={presets.enter} exiting={presets.exit}>
                <Tap onPress={() => setFilters({})} haptic={false} accessibilityRole="button" accessibilityLabel="Clear filters">
                  <Pill label="Clear filters" icon="close" bg={colors.blush} fg={colors.forest} />
                </Tap>
              </Animated.View>
            )}
          </View>
        )}
        {loading && (!data || (stale && !data.flowers.length)) ? (
          <Loading variant="grid" count={4} />
        ) : error ? (
          <ErrorState message={error} status={errorStatus} onRetry={refresh} />
        ) : data && data.flowers.length === 0 ? (
          <EmptyState
            icon="search-outline"
            title={q ? `No flowers match “${q.length > 40 ? q.slice(0, 40) + '…' : q}”` : 'No flowers match these filters'}
            text={
              q && activeCount
                ? 'Your filters may be hiding it. Clear them, or try another name.'
                : q
                ? 'Check the spelling, or try a local name such as Gulab or Motia.'
                : 'Try removing a filter or two to see more of the library.'
            }
            // With filters on, clearing just those keeps the search; "Show all" starts over.
            action={q && activeCount ? 'Clear filters' : 'Show all flowers'}
            onAction={q && activeCount ? () => setFilters({}) : clearAll}
            secondary={q && activeCount ? 'Show all flowers' : undefined}
            onSecondary={clearAll}
          />
        ) : (
          <View style={[gridStyle, stale && styles.stale]} pointerEvents={stale ? 'none' : 'auto'}>
            {/* Keyed by slug: cards that stay in the results keep their place (no replay);
                new ones rise in (first 8 staggered). */}
            {data?.flowers.map((f, i) => (
              <Rise key={f.slug} index={i}>
                {/* Phones arch the right card every other row; wider grids step the arch diagonally. */}
                <FlowerCard flower={f} width={cardW} arch={cols === 2 ? i % 4 === 1 : i % (cols + 1) === 1} />
              </Rise>
            ))}
          </View>
        )}
      </Gutter>

      <Sheet
        visible={sheet}
        onClose={() => setSheet(false)}
        title="Refine"
        footer={
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Button
              title="Reset"
              kind="secondary"
              style={{ flex: 1 }}
              onPress={() => {
                setDraft({});
                setDraftSort('');
              }}
            />
            <Button
              title="Show results"
              style={{ flex: 2 }}
              onPress={() => {
                setFilters(draft);
                setSort(draftSort);
                setSheet(false);
              }}
            />
          </View>
        }
      >
        <FilterGroup title="Sort by">
          {SORTS.map((o) => (
            <Chip key={o.key || 'default'} label={o.label} icon={o.icon} active={draftSort === o.key} onPress={() => setDraftSort(o.key)} />
          ))}
        </FilterGroup>
        <FilterGroup title="Quick filters">
          <Chip label="In season now" icon="sunny-outline" active={!!draft.inSeason} onPress={() => toggle('inSeason', true)} />
          <Chip label="Pet safe" icon="paw-outline" active={!!draft.petSafe} onPress={() => toggle('petSafe', true)} />
          <Chip label="Fragrant" icon="flower-outline" active={!!draft.fragrant} onPress={() => toggle('fragrant', true)} />
        </FilterGroup>
        <FilterGroup title="Sunlight">
          {(Object.keys(SUN_META) as (keyof typeof SUN_META)[]).map((k) => (
            <Chip key={k} label={SUN_META[k].label} icon={SUN_META[k].icon} active={draft.sunlight === k} onPress={() => toggle('sunlight', k)} />
          ))}
        </FilterGroup>
        <FilterGroup title="Where it grows">
          {(Object.keys(SPACE_META) as (keyof typeof SPACE_META)[]).map((k) => (
            <Chip key={k} label={SPACE_META[k].label} icon={SPACE_META[k].icon} active={draft.space === k} onPress={() => toggle('space', k)} />
          ))}
        </FilterGroup>
        <FilterGroup title="Difficulty">
          {(Object.keys(DIFFICULTY_LABEL) as (keyof typeof DIFFICULTY_LABEL)[]).map((k) => (
            <Chip key={k} label={DIFFICULTY_LABEL[k]} active={draft.difficulty === k} onPress={() => toggle('difficulty', k)} />
          ))}
        </FilterGroup>
        <FilterGroup title="Colour">
          {Object.entries(COLOR_SWATCH).map(([k, c]) => (
            <Chip key={k} label={k[0]!.toUpperCase() + k.slice(1)} swatch={c} active={draft.color === k} onPress={() => toggle('color', k)} />
          ))}
        </FilterGroup>
      </Sheet>
    </Page>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <T variant="label" style={{ marginBottom: 10 }}>{title}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Same height as the search field beside it.
  filterBtn: { width: 48, height: 48, borderRadius: 16, borderWidth: 1.2, borderColor: colors.lineStrong, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 19,
    height: 19,
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: colors.sage,
    borderWidth: 1.5,
    borderColor: colors.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 14, color: colors.forest, includeFontPadding: false },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, minHeight: 28 },
  stale: { opacity: 0.45 },
  count: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted },
  countNum: { fontFamily: fonts.semibold, color: colors.ink, fontVariant: ['tabular-nums'] },
  greenWorldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.sageSoft,
    borderWidth: 1,
    borderColor: colors.sage,
  },
  greenWorldText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.forest },
});
