// Shown for any address that doesn't match a page (a mistyped or out-of-date link),
// instead of the router's default screen.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandMark } from '@/components/BrandMark';
import { Rise } from '@/components/motion';
import { Button, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useWide } from '@/hooks/useWide';
import { homeFor } from '@/lib/constants';
import { colors, fonts } from '@/theme';

export default function NotFound() {
  const router = useRouter();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const home = user ? homeFor(user.role) : '/welcome';
  const canGoBack = router.canGoBack();
  return (
    <View style={[styles.root, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <Rise style={styles.inner}>
        {/* Signed out there is no sidebar, so the page carries the brand itself. */}
        {!user && (
          <View style={styles.brand}>
            <View style={styles.brandMark}>
              <BrandMark size={34} />
            </View>
            <T style={styles.brandName}>Smart Home Gardening</T>
          </View>
        )}
        <View style={styles.halo}>
          <Ionicons name="leaf-outline" size={38} color={colors.forest} />
        </View>
        <T variant="eyebrow" center style={{ marginBottom: 8 }}>Error 404</T>
        <T variant={wide ? 'display' : 'title'} center>Page not found</T>
        <T variant="body" center color={colors.muted} style={styles.text}>
          This page doesn’t exist or has moved. Check the address, or head back home.
        </T>
        <View style={[styles.actions, !wide && styles.actionsStacked]}>
          <Button
            title={user ? 'Go to home' : 'Go to the start'}
            icon="home-outline"
            onPress={() => router.replace(home as any)}
            style={wide ? { minWidth: 180 } : undefined}
          />
          {canGoBack && <Button title="Go back" kind="outline" icon="arrow-back" onPress={() => router.back()} style={wide ? { minWidth: 150 } : undefined} />}
        </View>
      </Rise>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, backgroundColor: colors.bg },
  inner: { width: '100%', maxWidth: 520, alignItems: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 40 },
  brandMark: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontFamily: fonts.serif, fontSize: 19, color: colors.ink },
  halo: { width: 104, height: 104, borderRadius: 52, backgroundColor: colors.sage, borderWidth: 10, borderColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 22 },
  text: { marginTop: 10, maxWidth: 400 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 28 },
  actionsStacked: { alignSelf: 'stretch', flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch' },
});
