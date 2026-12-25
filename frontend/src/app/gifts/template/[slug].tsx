import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { BouquetPreview } from '@/components/gifts/BouquetPreview';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Button, Card, ErrorState, FadeIn, Loading, NotFoundState, Pill, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { COLOR_SWATCH } from '@/lib/constants';
import { capitalise, formatPKR, lineLabel, setGiftDraft, Template, useGiftCatalog } from '@/lib/gifts';
import { colors, fonts, radius } from '@/theme';

export default function TemplateDetail() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const wide = useWide();
  const { catalog } = useGiftCatalog();
  // Usually opens instantly: the list seeds this entry (seedTemplate) before navigating.
  const { data, loading, error, errorStatus, refresh, fromCache } = useFetch<{ template: Template }>(`/gifts/templates/${slug}`);
  const t = data?.template;
  const opt = (list: { key: string; name: string }[] | undefined, key: string) => list?.find((o) => o.key === key)?.name ?? capitalise(key);

  function orderAsIs() {
    if (!t) return;
    setGiftDraft({ design: t.design, template: t.slug, title: t.name });
    router.push('/gifts/checkout');
  }

  const notFound = errorStatus === 404 || (!loading && !t && !error);

  const art = t && (
    <FadeIn skip={fromCache}>
      <View style={[styles.art, wide && styles.artWide]}>
        <BouquetPreview design={t.design} width={wide ? 300 : Math.min(width - 80, 320)} />
      </View>
    </FadeIn>
  );

  const intro = t && (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: wide ? 0 : 18 }}>
        {t.occasions.map((o) => (
          <Pill key={o} label={o} />
        ))}
      </View>
      <T variant={wide ? 'display' : 'title'} style={{ marginTop: 12 }}>{t.name}</T>
      <T variant="body" color={colors.muted} style={{ marginTop: 6 }}>{t.description}</T>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 14 }}>
        <T style={{ fontFamily: fonts.serif, fontSize: 28, lineHeight: 36, color: colors.forest, fontVariant: ['tabular-nums'] }}>{formatPKR(t.price)}</T>
        <T variant="caption" color={colors.text}>+ delivery · {t.stems} stems</T>
      </View>
    </View>
  );

  const actions = t && (user?.role === 'customer' ? (
    <View style={[{ gap: 12, marginTop: 24 }, wide && { flexDirection: 'row', flexWrap: 'wrap' }]}>
      <Button title="Order as is" icon="bag-handle-outline" onPress={orderAsIs} style={wide && { paddingHorizontal: 26 }} />
      <Button title="Customise in the builder" icon="color-palette-outline" kind="outline" onPress={() => router.push({ pathname: '/gifts/builder', params: { template: t.slug } })} style={wide && { paddingHorizontal: 22 }} />
    </View>
  ) : (
    <T variant="caption" center={!wide} style={{ marginTop: 20 }}>Home owners can order this bouquet from their account.</T>
  ));

  const inside = t && (
    <Card style={{ marginTop: 22 }}>
      <T variant="eyebrow" style={{ marginBottom: 12 }}>What’s inside</T>
      {t.design.lines.map((l) => (
        <View key={`${l.flower}${l.color}`} style={styles.row}>
          <View style={[styles.swatch, { backgroundColor: COLOR_SWATCH[l.color] ?? colors.blush }]} />
          <T variant="body" style={{ flex: 1 }}>{capitalise(lineLabel(l, catalog))}</T>
        </View>
      ))}
      {t.design.greenery.map((g) => (
        <View key={g} style={styles.row}>
          <Ionicons name="leaf-outline" size={15} color={colors.forestSoft} style={{ width: 16 }} />
          <T variant="body" style={{ flex: 1 }}>{opt(catalog?.greenery, g)}</T>
        </View>
      ))}
      <View style={styles.specs}>
        <Spec icon="gift-outline" label="Wrapping" value={opt(catalog?.wrappings, t.design.wrapping)} />
        <Spec icon="ribbon-outline" label="Ribbon" value={opt(catalog?.ribbons, t.design.ribbon)} />
        <Spec icon="resize-outline" label="Size" value={opt(catalog?.sizes, t.design.size)} />
      </View>
    </Card>
  );

  return (
    <Page>
      <TopBar title={t?.name ?? 'Bouquet'} />
      {loading ? (
        <Gutter>
          <Loading variant="detail" />
        </Gutter>
      ) : !t ? (
        notFound ? (
          <NotFoundState title="This bouquet isn’t available" text="It may have been retired. Have a look at the other ready-made bouquets, or design your own." action="Browse bouquets" onAction={() => router.replace('/gifts')} />
        ) : (
          <ErrorState message={error ?? 'Couldn’t load this bouquet.'} status={errorStatus} onRetry={refresh} />
        )
      ) : wide ? (
        // Desktop: the bouquet beside its details instead of a tall single column.
        <Gutter style={{ flexDirection: 'row', gap: 32, alignItems: 'flex-start', marginTop: 8 }}>
          <View style={{ width: 340 }}>{art}</View>
          <View style={{ flex: 1, minWidth: 0 }}>
            {intro}
            {actions}
            {inside}
          </View>
        </Gutter>
      ) : (
        <Gutter>
          {art}
          {intro}
          {inside}
          {actions}
        </Gutter>
      )}
    </Page>
  );
}

function Spec({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Ionicons name={icon} size={17} color={colors.forest} />
      <T variant="caption">{label}</T>
      <T variant="label" color={colors.ink} numberOfLines={1}>{value}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  art: { backgroundColor: '#F4ECE4', borderRadius: radius.xl, alignItems: 'center', paddingVertical: 16 },
  artWide: { paddingVertical: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  swatch: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)' },
  specs: { flexDirection: 'row', gap: 10, marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
});
