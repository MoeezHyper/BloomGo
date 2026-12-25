// Return address for Google sign-in. The link only carries the sign-in state;
// googleSignIn.ts collects the outcome from the API. If the router opens it, step back.
// On the web this page loads in the Google sign-in window: it hands the address back to
// the window that opened it, which closes this one and finishes signing in.
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { T } from '@/components/ui';
import { colors } from '@/theme';

// Once per page load, as early as possible (the opener is waiting for this message).
let completion: { type: string } | null = null;
function completeWebSignIn() {
  if (!completion) completion = WebBrowser.maybeCompleteAuthSession();
  return completion;
}
if (Platform.OS === 'web') completeWebSignIn();

export default function GoogleAuthReturn() {
  const router = useRouter();
  const handedBack = Platform.OS === 'web' && completeWebSignIn().type === 'success';
  useEffect(() => {
    // In the sign-in window the opener closes this page; anywhere else, carry on in the app.
    if (handedBack) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router, handedBack]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
      {handedBack && (
        <>
          <ActivityIndicator color={colors.forest} />
          <T variant="body" color={colors.muted}>Signing you in…</T>
        </>
      )}
    </View>
  );
}
