// Home owner view of /gifts: build your own, ready templates, saved designs, upcoming deliveries.
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ReactNode, useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, Crossfade, presets, Rise } from '@/components/motion';
import { Button, Card, Chip, EmptyState, ErrorState, FadeIn, IconButton, Loading, SectionHeader, T } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { useContentWidth, useWide } from '@/hooks/useWide';
import { api } from '@/lib/api';
import { prefetch } from '@/lib/cache';
import { DEFAULT_DESIGN, GiftOrder, SavedDesign, seedTemplate, Template, useGiftCatalog } from '@/lib/gifts';
import { colors, radius, space } from '@/theme';
import { showAlert } from '@/lib/alert';
import { BouquetPreview } from './BouquetPreview';
import { BouquetTile, OrderRow } from './parts';

export function CustomerHome() {
  const router = useRouter();
  const toast = useToast();
  const [occasion, setOccasion] = useState<string | null>(null);
  const { catalog } = useGiftCatalog();
  const templates = useFetch<{ items: Template[] }>('/gifts/templates', { occasion });
  const designs = useFetch<{ items: SavedDesign[] }>('/gifts/designs');
  const upcoming = useFetch<{ items: GiftOrder[] }>('/gifts/orders', { scope: 'upcoming' });
  // On a wide browser window the page sits in the centred column beside the sidebar, so the
  // template grid is sized to that column (three across) rather than the whole window.
  const wide = useWide();
  const columnW = useContentWidth();
  const perRow = wide ? 3 : 2;
  const tileW = Math.floor((columnW - space.gutter * 2 - 14 * (perRow - 1)) / perRow);
  // Which occasion the templates on screen belong to. While a new occasion loads, the previous
  // grid stays up (no skeleton flash) and the cross-fade runs only once the new list arrives.
  const [shownTemplates, setShownTemplates] = useState({ data: templates.data, occasion });
  if (shownTemplates.data !== templates.data) setShownTemplates({ data: templates.data, occasion });
  const templatesFailed = !!templates.error && (!templates.data || shownTemplates.occasion !== occasion);

  // Refresh saved designs and deliveries when coming back from the builder or an order.
  const first = useRef(true);
  const reloadDesigns = designs.revalidate;
  const reloadUpcoming = upcoming.revalidate;
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      reloadDesigns();
      reloadUpcoming();
    }, [reloadDesigns, reloadUpcoming])
  );

  const refreshing = templates.refreshing || designs.refreshing || upcoming.refreshing;
  function refreshAll() {
    templates.refresh();
    designs.refresh();
    upcoming.refresh();
  }

  function removeDesign(d: SavedDesign) {
    showAlert('Delete this design?', `“${d.name}” will be removed from your saved designs.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/gifts/designs/${d.id}`, { method: 'DELETE' });
            designs.setData((cur) => (cur ? { items: cur.items.filter((x) => x.id !== d.id) } : cur));
            toast('Design deleted');
          } catch (e: any) {
            toast(e.message, 'error');
          }
        },
      },
    ]);
  }

  const upcomingItems = upcoming.data?.items ?? [];

  return (
    <Page refreshing={refreshing} onRefresh={refreshAll}>
      {/* Desktop: the page's own order links are enough; a lone icon only pushes the heading down. */}
      <TopBar right={wide ? undefined : <IconButton icon="receipt-outline" onPress={() => router.push('/gifts/orders')} accessibilityLabel="My bouquet orders" />} />
      <Gutter>
        <T variant="eyebrow">Bouquets & gifts</T>
        <T variant="display" style={{ marginTop: 6 }}>Send something lovely.</T>
        <T variant="body" color={colors.muted} style={{ marginTop: 8 }}>
          Design a bouquet stem by stem or pick a ready-made one, add a card and choose when it arrives.
        </T>

        <FadeIn delay={60}>
          <View style={styles.hero}>
            <View style={{ flex: 1, paddingVertical: 6 }}>
              <T variant="eyebrow" color={colors.onDarkMuted}>Bouquet builder</T>
              <T variant="heading" color={colors.onDark} style={{ marginTop: 8 }}>Design your own bouquet</T>
              <T variant="caption" color={colors.onDarkMuted} style={{ marginTop: 6, fontSize: 13.5, lineHeight: 20 }}>
                Pick flowers, colours and wrapping, and watch it come together live.
              </T>
              <Button title="Start designing" kind="light" small iconRight="arrow-forward" onPress={() => router.push('/gifts/builder')} style={{ alignSelf: 'flex-start', marginTop: 16 }} />
            </View>
            <View style={styles.heroArt}>
              <BouquetPreview design={DEFAULT_DESIGN} width={128} lite />
            </View>
          </View>
        </FadeIn>

        {upcomingItems.length > 0 && (
          <View style={{ marginTop: 30 }}>
            <SectionHeader eyebrow="On the way" title="Upcoming deliveries" action="All orders" onAction={() => router.push('/gifts/orders')} />
            <View style={{ gap: 12 }}>
              {upcomingItems.slice(0, 2).map((o) => (
                <OrderRow key={o.id} order={o} today={catalog?.schedule.today} onPress={() => router.push(`/gifts/order/${o.id}`)} />
              ))}
            </View>
          </View>
        )}

        <SectionHeader eyebrow="Ready templates" title="Ready-made bouquets" style={{ marginTop: 30 }} />
      </Gutter>
      <Shelf wrap={wide} gap={8}>
        <Chip label="All" active={!occasion} onPress={() => setOccasion(null)} />
        {(catalog?.occasions ?? []).map((o) => (
          <Chip key={o} label={o} active={occasion === o} onPress={() => setOccasion(occasion === o ? null : o)} />
        ))}
      </Shelf>
      <Gutter style={{ marginTop: 16 }}>
        {templates.loading && !templates.data ? (
          <Loading variant="grid" count={4} />
        ) : templatesFailed ? (
          <ErrorState message={templates.error!} onRetry={templates.refresh} />
        ) : !templates.data?.items.length ? (
          <EmptyState icon="flower-outline" title="Nothing for this occasion" text="Try another occasion or design your own." />
        ) : (
          // Switching occasion cross-fades the grid (keyed on the occasion the data belongs to);
          // bouquets new to the list rise in.
          <Crossfade contentKey={shownTemplates.occasion ?? 'all'} style={[styles.grid, wide && styles.gridWide]}>
            {templates.data.items.map((t, i) => (
              <Rise key={t.slug} index={i}>
                <BouquetTile
                  title={t.name}
                  subtitle={t.occasions.slice(0, 2).join(' · ')}
                  price={t.price}
                  design={t.design}
                  width={tileW}
                  index={i}
                  onPressIn={() => seedTemplate(t)}
                  onPress={() => {
                    seedTemplate(t);
                    router.push(`/gifts/template/${t.slug}`);
                  }}
                />
              </Rise>
            ))}
          </Crossfade>
        )}

        <SectionHeader eyebrow="Favourites" title="Your saved designs" style={{ marginTop: 30 }} />
      </Gutter>
      {designs.loading ? (
        <Gutter>
          <Loading variant="grid" count={2} />
        </Gutter>
      ) : designs.error && !designs.data ? (
        <ErrorState message={designs.error} onRetry={designs.refresh} />
      ) : !designs.data?.items.length ? (
        <Gutter>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={styles.emptyIcon}>
              <Ionicons name="bookmark-outline" size={20} color={colors.forest} />
            </View>
            <T variant="body" color={colors.muted} style={{ flex: 1 }}>
              Save a bouquet from the builder and it will wait for you here.
            </T>
          </Card>
        </Gutter>
      ) : (
        <Shelf wrap={wide}>
          {designs.data.items.map((d, i) => (
            <Animated.View key={d.id} entering={presets.enter} exiting={presets.exit} layout={presets.layout}>
              <BouquetTile
                title={d.name}
                subtitle={`${d.stems} stems`}
                price={d.price}
                design={d.design}
                width={156}
                index={i + 2}
                onPressIn={() => prefetch(`/gifts/designs/${d.id}`)}
                onPress={() => router.push({ pathname: '/gifts/builder', params: { design: d.id } })}
                right={<IconButton icon="trash-outline" size={34} color={colors.danger} bg={colors.surface} bordered={false} onPress={() => removeDesign(d)} accessibilityLabel={`Delete ${d.name}`} />}
              />
            </Animated.View>
          ))}
        </Shelf>
      )}
      <Gutter style={{ marginTop: 28 }}>
        <Card onPress={() => router.push('/gifts/orders')} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={[styles.emptyIcon, { backgroundColor: colors.goldSoft }]}>
            <Ionicons name="receipt-outline" size={20} color={colors.forest} />
          </View>
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong">My orders</T>
            <T variant="caption">Track deliveries, change a date or reorder</T>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Card>
      </Gutter>
    </Page>
  );
}

// Occasion chips and saved designs: a sideways row on phones. A mouse can't easily scroll
// sideways, so wide browser windows wrap them onto as many rows as they need.
function Shelf({ wrap, gap = 14, children }: { wrap: boolean; gap?: number; children: ReactNode }) {
  if (wrap) return <View style={[styles.shelfWrap, { columnGap: gap, rowGap: gap === 14 ? 22 : gap }]}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap }}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hero: { marginTop: 22, backgroundColor: colors.forest, borderRadius: radius.xl, padding: 20, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 12, overflow: 'hidden' },
  heroArt: { width: 128, height: 150, alignItems: 'center', justifyContent: 'center', borderRadius: 64, backgroundColor: 'rgba(255,255,255,0.08)' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 22 },
  // Three across: a short last row stays left-aligned instead of spreading out.
  gridWide: { justifyContent: 'flex-start', columnGap: 14 },
  shelfWrap: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.gutter },
  emptyIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
});
