import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { FlowerCard } from '@/components/flowers';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, presets, Rise } from '@/components/motion';
import { EmptyState, ErrorState, Loading, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import type { FlowerSummary } from '@/lib/types';
import { colors, space } from '@/theme';

export default function Favorites() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const { data, loading, error, reload, revalidate } = useFetch<{ flowers: FlowerSummary[] }>('/flowers/favorites/list');
  useFocusEffect(
    useCallback(() => {
      revalidate();
    }, [revalidate])
  );
  const cardW = (width - space.gutter * 2 - 14) / 2;
  // Hide hearts removed on this screen straight away.
  const flowers = (data?.flowers ?? []).filter((f) => user?.favorites.includes(f.slug));
  const explore = user?.role === 'customer' ? '/customer/explore' : user?.role === 'admin' ? '/admin/explore' : '/pro/explore';

  return (
    <Page>
      <TopBar title="Favourites" />
      <Gutter>
        <T variant="eyebrow">Your collection</T>
        <T variant="title" style={{ marginTop: 6, marginBottom: 6 }}>Flowers you love.</T>
        <T variant="body" color={colors.muted} style={{ marginBottom: 20 }}>
          <T variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{flowers.length}</T> saved
        </T>
        {loading && !data ? (
          <Loading variant="grid" count={4} />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : flowers.length === 0 ? (
          <EmptyState icon="heart-outline" title="No favourites yet" text="Tap the heart on any flower to save it here." action="Browse the library" onAction={() => router.push(explore as any)} />
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 22 }}>
            {/* Un-hearted cards fade out and the rest slide into place. */}
            {flowers.map((f, i) => (
              <Animated.View key={f.slug} exiting={presets.exit} layout={presets.layout}>
                <Rise index={i}>
                  <FlowerCard flower={f} width={cardW} />
                </Rise>
              </Animated.View>
            ))}
          </View>
        )}
      </Gutter>
    </Page>
  );
}
