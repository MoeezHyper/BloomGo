import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { FlowerCard, useFlowerGrid } from '@/components/flowers';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, presets, Rise } from '@/components/motion';
import { EmptyState, ErrorState, Loading, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import type { FlowerSummary } from '@/lib/types';
import { colors, fonts, radius } from '@/theme';

export default function Favorites() {
  const router = useRouter();
  const { cardW, gridStyle } = useFlowerGrid();
  const { user } = useAuth();
  const { data, loading, error, reload, revalidate } = useFetch<{ flowers: FlowerSummary[] }>('/flowers/favorites/list');
  useFocusEffect(
    useCallback(() => {
      revalidate();
    }, [revalidate])
  );
  // Hide hearts removed on this screen straight away.
  const flowers = (data?.flowers ?? []).filter((f) => user?.favorites.includes(f.slug));
  const explore = user?.role === 'customer' ? '/customer/explore' : user?.role === 'admin' ? '/admin/explore' : '/pro/explore';

  return (
    <Page>
      <TopBar title="Favourites" />
      <Gutter>
        <T variant="eyebrow">Your collection</T>
        <T variant="title" style={{ marginTop: 6, marginBottom: 6 }}>Flowers you love.</T>
        {/* No count until the list has loaded, so it never flashes "0 saved". */}
        <T variant="body" color={colors.muted} style={{ marginBottom: 20, minHeight: 24 }}>
          {data && flowers.length > 0 ? (
            <>
              <T variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{flowers.length}</T> {flowers.length === 1 ? 'flower' : 'flowers'} saved
            </>
          ) : data ? (
            'Nothing saved yet'
          ) : (
            'Your saved flowers'
          )}
        </T>
        {loading && !data ? (
          <Loading variant="grid" count={4} />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : flowers.length === 0 ? (
          <EmptyState icon="heart-outline" title="No favourites yet" text="Tap the heart on a flower to save it." action="Browse the library" onAction={() => router.push(explore as any)} />
        ) : (
          <View style={gridStyle}>
            {/* Un-hearted cards fade out and the rest slide into place. */}
            {flowers.map((f, i) => (
              <Animated.View key={f.slug} exiting={presets.exit} layout={presets.layout}>
                <Rise index={i}>
                  <FlowerCard flower={f} width={cardW} />
                </Rise>
              </Animated.View>
            ))}
            {/* Closing tile: a way back to the library, and a short collection doesn't leave the row bare. */}
            <Animated.View layout={presets.layout}>
              <Tap
                onPress={() => router.push(explore as any)}
                style={[styles.more, { width: cardW, height: cardW * 1.25 }]}
                scaleTo={0.97}
                hover="chip"
                accessibilityRole="link"
                accessibilityLabel="Find more flowers in the library"
              >
                <View style={styles.moreIcon}>
                  <Ionicons name="add" size={24} color={colors.forest} />
                </View>
                <T style={styles.moreText} color={colors.forest}>Find more flowers</T>
                <T variant="caption" center style={{ paddingHorizontal: 16 }}>Browse the library</T>
              </Tap>
            </Animated.View>
          </View>
        )}
      </Gutter>
    </Page>
  );
}

const styles = StyleSheet.create({
  more: {
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  moreIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  moreText: { fontFamily: fonts.serif, fontSize: 18, lineHeight: 23, textAlign: 'center' },
});
