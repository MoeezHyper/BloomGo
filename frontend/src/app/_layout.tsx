import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold } from '@expo-google-fonts/dm-sans';
import { DMSerifDisplay_400Regular, DMSerifDisplay_400Regular_Italic } from '@expo-google-fonts/dm-serif-display';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { screenTransitions } from '@/components/motion';
import { DialogHost } from '@/components/DialogHost';
import { StartupSplash } from '@/components/StartupSplash';
import { WebShell } from '@/components/WebShell';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ToastProvider } from '@/context/ToastContext';
import { showAlert } from '@/lib/alert';
import { homeFor, ROLE_META } from '@/lib/constants';
import { afterSignIn } from '@/lib/navigation';
import type { User } from '@/lib/types';
import { colors } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

// In the browser the animated intro plays once per tab: reloading or opening a link to a page
// shouldn't keep everyone waiting behind it.
const INTRO_KEY = 'shgds.introShown';
const introSeen = () => {
  try {
    return Platform.OS === 'web' && globalThis.sessionStorage?.getItem(INTRO_KEY) === '1';
  } catch {
    return false;
  }
};

export default function RootLayout() {
  // The icon font loads with the text fonts: icons then never pop in one by one, and a slow
  // connection can't leave them blank. If a font fails or times out (expo-font gives up after
  // 12 s on the web) the app still opens, with the system font standing in.
  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font,
    DMSerifDisplay_400Regular,
    DMSerifDisplay_400Regular_Italic,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
  });

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ToastProvider>
          <StatusBar style="dark" />
          <RootNavigator fontsLoaded={fontsLoaded || !!fontError} />
        </ToastProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function RootNavigator({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { ready, user } = useAuth();
  const [showIntro, setShowIntro] = useState(() => !introSeen());

  // Web: lib/navigation remembers the address the app was opened at, so signing in continues
  // there. A restored session is already on that page, so it's dropped: signing in later,
  // perhaps as someone else after signing out, goes home instead of to an old address.
  const restored = useRef(false);
  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    if (user) afterSignIn(user);
  }, [ready, user]);

  // The native splash only covers font loading; the animated startup screen
  // (same background and mark position) takes over from there until the session is restored.
  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {ready ? (
        <WebShell>
          <AppStack />
        </WebShell>
      ) : null}
      {Platform.OS !== 'ios' ? <DialogHost /> : null}
      {showIntro ? (
        <StartupSplash
          ready={ready}
          onDone={() => {
            setShowIntro(false);
            if (Platform.OS === 'web') {
              try {
                globalThis.sessionStorage?.setItem(INTRO_KEY, '1');
              } catch {}
            }
          }}
        />
      ) : null}
    </View>
  );
}

// An admin changed this person's role while the app was open (see AuthContext): the old role's
// screens are gone, so start again from the new role's home and say why.
function useRoleChange(user: User | null) {
  const router = useRouter();
  const last = useRef(user);
  useEffect(() => {
    const before = last.current;
    last.current = user;
    if (!user || !before || before.id !== user.id || before.role === user.role) return;
    const t = setTimeout(() => {
      if (router.canDismiss()) router.dismissAll();
      router.replace(homeFor(user.role));
      showAlert('Your account type has changed', `Your new account type is ${ROLE_META[user.role].label}. We’ve opened your new home page.`);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role]);
}

function AppStack() {
  const { user } = useAuth();
  useRoleChange(user);
  const role = user?.role;
  const isPro = role === 'gardener' || role === 'decorator';

  return (
    <Stack screenOptions={{ headerShown: false, ...screenTransitions.push, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="index" options={screenTransitions.fade} />

      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)" options={screenTransitions.fade} />
      </Stack.Protected>

      {/* Role-based areas */}
      <Stack.Protected guard={role === 'customer'}>
        <Stack.Screen name="customer" options={screenTransitions.fade} />
        <Stack.Screen name="settings/garden" />
      </Stack.Protected>
      <Stack.Protected guard={isPro}>
        <Stack.Screen name="pro" options={screenTransitions.fade} />
        <Stack.Screen name="settings/professional" />
      </Stack.Protected>
      <Stack.Protected guard={role === 'admin'}>
        <Stack.Screen name="admin" options={screenTransitions.fade} />
        <Stack.Screen name="user/[id]" />
      </Stack.Protected>

      {/* Shared signed-in screens */}
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="flower/[slug]" />
        <Stack.Screen name="favorites" />
        <Stack.Screen name="calendar" />
        <Stack.Screen name="settings/edit-profile" />
        <Stack.Screen name="settings/addresses" />
        <Stack.Screen name="settings/address-form" options={screenTransitions.modal} />
        <Stack.Screen name="settings/password" />

        {/* Modules: garden services, ceremony decor, bouquets & gifts */}
        <Stack.Screen name="services" />
        <Stack.Screen name="decor" />
        <Stack.Screen name="gifts" />
      </Stack.Protected>
    </Stack>
  );
}
