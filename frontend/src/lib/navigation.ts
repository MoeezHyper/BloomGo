import type { useRouter } from 'expo-router';
import { Platform } from 'react-native';
import { homeFor } from './constants';
import type { User } from './types';

// Web: the page a signed-out visitor opened (for example a shared /services/<id> link).
// The router shows the welcome page first; after signing in they continue to that page.
const AUTH_PATHS = ['/', '/welcome', '/login', '/register', '/forgot-password', '/reset-password', '/complete-profile', '/google-auth'];
let returnTo: string | null = null;
let entryRead = false;

// Kept for the browser tab's session too, so reloading the sign-in page (or opening /login
// in the same tab) still continues to the page that was asked for.
const RETURN_KEY = 'shg.returnTo';
function store(path: string | null) {
  returnTo = path;
  try {
    if (path) globalThis.sessionStorage?.setItem(RETURN_KEY, path);
    else globalThis.sessionStorage?.removeItem(RETURN_KEY);
  } catch {}
}
function stored(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(RETURN_KEY) ?? null;
  } catch {
    return null;
  }
}

// Reads the address the app was opened at, once. AuthContext calls it as it loads with the root
// layout: the built web app loads this file later, with the sign-in screens, by which time the
// router has already moved a signed-out visitor to the welcome page.
export function rememberEntryPage() {
  if (entryRead || Platform.OS !== 'web' || typeof window === 'undefined') return;
  entryRead = true;
  if (!AUTH_PATHS.includes(window.location.pathname)) store(window.location.pathname + window.location.search);
  else returnTo = stored();
}
rememberEntryPage();

// Web: the session ended while a page was open (signed out by the server); signing in
// again continues on that page.
export function rememberCurrentPage() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const here = window.location.pathname + window.location.search;
  if (!AUTH_PATHS.includes(window.location.pathname)) store(here);
}

// Forget the remembered page (after signing up or signing out it no longer applies).
export function clearEntryPage() {
  if (Platform.OS === 'web') store(null);
  else returnTo = null;
}

const ROLE_ONLY: [RegExp, User['role'][]][] = [
  [/^\/settings\/garden(\/|\?|$)/, ['customer']],
  [/^\/settings\/professional(\/|\?|$)/, ['gardener', 'decorator']],
  [/^\/user\//, ['admin']],
];

// Where to go after signing in: the remembered page if this role can open it, else home.
export function afterSignIn(user: User): string {
  const to = returnTo;
  if (Platform.OS === 'web') store(null);
  else returnTo = null;
  if (!to) return homeFor(user.role);
  const area = to.match(/^\/(customer|pro|admin)(\/|$)/)?.[1];
  if (area && `/${area}` !== homeFor(user.role)) return homeFor(user.role);
  // Single screens only some roles can open (see the guards in app/_layout.tsx).
  const only = ROLE_ONLY.find(([re]) => re.test(to));
  if (only && !only[1].includes(user.role)) return homeFor(user.role);
  return to;
}

// After creating an account: go home, then open the role's setup screen (skippable).
export function goHomeAfterSignUp(router: ReturnType<typeof useRouter>, user: User) {
  clearEntryPage();
  router.replace(homeFor(user.role));
  if (user.role === 'customer') setTimeout(() => router.push({ pathname: '/settings/garden', params: { onboarding: '1' } }), 350);
  else if (user.role !== 'admin') setTimeout(() => router.push({ pathname: '/settings/professional', params: { onboarding: '1' } }), 350);
}
