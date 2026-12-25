import * as SecureStore from 'expo-secure-store';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { showAlert } from '@/lib/alert';
import { api, ApiError } from '@/lib/api';
import { clearCache, fetchCached, getCacheScope, prefetch, prefetchImages, setCacheScope } from '@/lib/cache';
import { googleSignIn } from '@/lib/googleSignIn';
import { clearEntryPage, rememberCurrentPage, rememberEntryPage } from '@/lib/navigation';
import { getToken, loadToken, type SessionEndReason, setAccessDeniedHandler, setSessionExpiredHandler, setToken } from '@/lib/session';
import type { Role, User } from '@/lib/types';

// Web: note the page the app was opened at before the router redirects a signed-out visitor,
// so signing in can continue there (lib/navigation.ts).
rememberEntryPage();

// Last known profile, so a signed-in user stays signed in when the API is unreachable.
const USER_KEY = 'shgds.user';
// SecureStore has no web implementation; the browser keeps it beside the token in localStorage.
const profileStore = Platform.OS === 'web'
  ? {
      getItemAsync: async (k: string) => globalThis.localStorage?.getItem(k) ?? null,
      setItemAsync: async (k: string, v: string) => globalThis.localStorage?.setItem(k, v),
      deleteItemAsync: async (k: string) => globalThis.localStorage?.removeItem(k),
    }
  : SecureStore;

type RegisterInput = { name: string; email: string; phone: string; password: string; role: Role; city: string };
type GoogleResult = { user: User } | { needsProfile: true; email: string; name: string };
type ProfileInput = { name: string; phone: string; role: Role; city: string };
type Session = { token: string; user: User };

interface AuthValue {
  user: User | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  signInWithGoogle: () => Promise<GoogleResult>;
  completeProfile: (input: ProfileInput) => Promise<User>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ devCode?: string }>;
  resetPassword: (email: string, code: string, password: string) => Promise<User>;
  changePassword: (current: string, next: string) => Promise<void>;
  setUser: (u: User) => void;
  refresh: () => Promise<void>;
  toggleFavorite: (slug: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthValue | null>(null);

// The API answers by role, so cached data belongs to one user in one role.
const scopeOf = (u: User | null) => (u ? `${u.id}:${u.role}` : null);
// Coming back to the app checks for a changed role at most this often.
const ROLE_CHECK_MS = 60_000;

// Warms the cache with the screens a role opens first, so tabs open instantly.
// Runs after a short delay so the first screen's own requests go first. Cancelled when the
// session ends or another one starts, and skipped if the cache now belongs to someone else.
let warmTimer: ReturnType<typeof setTimeout> | null = null;
function cancelWarmUp() {
  if (warmTimer) clearTimeout(warmTimer);
  warmTimer = null;
}
function warmUp(u: User) {
  cancelWarmUp();
  warmTimer = setTimeout(() => {
    warmTimer = null;
    if (getCacheScope() !== scopeOf(u)) return;
    fetchCached<{ flowers: { image?: string }[] }>('/flowers')
      .then((r) => prefetchImages(r.flowers.slice(0, 12).map((f) => f.image)))
      .catch(() => {});
    prefetch('/flowers/meta/filters');
    prefetch('/seasonal/cities');
    if (u.role === 'customer') {
      const city = u.garden?.city ?? u.city;
      prefetch('/seasonal/recommendations', { city, space: u.garden?.spaceType });
      prefetch('/seasonal/weather', { city });
      prefetch('/bookings');
      prefetch('/gifts/templates');
    } else if (u.role === 'gardener') {
      prefetch('/bookings');
    } else if (u.role === 'decorator') {
      prefetch('/decor/requests');
      prefetch('/gifts/orders');
    } else if (u.role === 'admin') {
      prefetch('/admin/stats');
      prefetch('/admin/users');
    }
  }, 700);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  // Cached API data is scoped to the signed-in user and role: switching either empties the
  // cache before any screen of the new user or role renders.
  const setUser = useCallback((next: User | null | ((u: User | null) => User | null)) => {
    if (typeof next !== 'function') setCacheScope(scopeOf(next));
    setUserState(next);
  }, []);
  const [ready, setReady] = useState(false);
  // Proof of a first-time Google sign-in, used by completeProfile. Never stored.
  const googleTicket = useRef<string | null>(null);

  const endSession = useCallback(async () => {
    googleTicket.current = null;
    cancelWarmUp();
    clearCache();
    await setToken(null);
    setUser(null);
    clearCache();
  }, [setUser]);

  // Why the server ended the session, told to the person once the app is ready to show it.
  const [ended, setEnded] = useState<SessionEndReason | null>(null);

  useEffect(() => {
    setSessionExpiredHandler((reason) => {
      // Signing in again continues on the page they were using (web), unless suspended.
      if (reason === 'ended') rememberCurrentPage();
      endSession();
      setEnded(reason);
    });
    (async () => {
      try {
        if (!(await loadToken())) return;
        const { user } = await api<{ user: User }>('/auth/me');
        setUser(user);
        warmUp(user);
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          // Session ended or account suspended.
          await endSession();
        } else {
          // Offline or the API is down: keep the last known profile.
          const cached = await profileStore.getItemAsync(USER_KEY).catch(() => null);
          if (cached) setUser(JSON.parse(cached));
        }
      } finally {
        setReady(true);
      }
    })();
    return () => setSessionExpiredHandler(null);
  }, [endSession, setUser]);

  // An admin can change the role while the app is open. Checked when the server refuses something
  // and when the person comes back to the app; the root layout then opens the new role's home.
  const current = useRef(user);
  current.current = user;
  useEffect(() => {
    let checking = false;
    let checkedAt = Date.now();
    const check = async () => {
      if (checking || !current.current || !getToken()) return;
      checking = true;
      checkedAt = Date.now();
      try {
        const { user: fresh } = await api<{ user: User }>('/auth/me');
        const now = current.current;
        if (!now || now.id !== fresh.id || now.role === fresh.role) return;
        setUser(fresh);
        warmUp(fresh);
      } catch {
        // Offline, or the session ended (handled by the session handler).
      } finally {
        checking = false;
      }
    };
    setAccessDeniedHandler(check);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && Date.now() - checkedAt > ROLE_CHECK_MS) check();
    });
    return () => {
      setAccessDeniedHandler(null);
      sub.remove();
    };
  }, [setUser]);

  // A dialog rather than a toast: it explains why they're suddenly on the sign-in screen
  // and stays until read. Shown after a short pause so the signed-out screen is in place.
  useEffect(() => {
    if (!ready || !ended) return;
    const t = setTimeout(() => {
      setEnded(null);
      if (ended === 'suspended') {
        showAlert('Your account has been suspended', 'You’ve been signed out. If you think this is a mistake, please contact support.');
      } else {
        showAlert('Your session has ended', 'For your security you’ve been signed out. Please sign in again.');
      }
    }, 450);
    return () => clearTimeout(t);
  }, [ready, ended]);

  useEffect(() => {
    if (!ready) return;
    (user ? profileStore.setItemAsync(USER_KEY, JSON.stringify(user)) : profileStore.deleteItemAsync(USER_KEY)).catch(() => {});
  }, [user, ready]);

  const startSession = useCallback(async ({ token, user }: Session) => {
    googleTicket.current = null;
    setEnded(null);
    cancelWarmUp();
    clearCache();
    await setToken(token);
    setUser(user);
    warmUp(user);
    return user;
  }, [setUser]);

  const signIn = useCallback(
    async (email: string, password: string) =>
      startSession(await api<Session>('/auth/login', { method: 'POST', body: { email: email.trim(), password } })),
    [startSession]
  );

  const register = useCallback(
    async (input: RegisterInput) =>
      startSession(await api<Session>('/auth/register', { method: 'POST', body: { ...input, email: input.email.trim() } })),
    [startSession]
  );

  // Browser-based Google sign-in. A first-time Google user has no account yet; the
  // caller then shows the complete-profile screen, which calls completeProfile.
  const signInWithGoogle = useCallback(async (): Promise<GoogleResult> => {
    const r = await googleSignIn();
    if ('needsProfile' in r) {
      googleTicket.current = r.ticket;
      return { needsProfile: true, email: r.email, name: r.name };
    }
    return { user: await startSession(r) };
  }, [startSession]);

  const completeProfile = useCallback(
    async (input: ProfileInput) => {
      if (!googleTicket.current) throw new Error('Your Google sign-in expired. Please continue with Google again.');
      return startSession(await api<Session>('/auth/complete-profile', { method: 'POST', body: { ...input, ticket: googleTicket.current } }));
    },
    [startSession]
  );

  // Signing out on purpose also forgets a page remembered from an earlier deep link.
  const signOut = useCallback(() => {
    clearEntryPage();
    return endSession();
  }, [endSession]);

  // Emails a 6-digit code. In development (no email server) the API returns it as devCode.
  const requestPasswordReset = useCallback(async (email: string) => {
    const r = await api<{ message: string; devCode?: string }>('/auth/forgot-password', { method: 'POST', body: { email: email.trim() } });
    return { devCode: r.devCode };
  }, []);

  const resetPassword = useCallback(
    async (email: string, code: string, password: string) =>
      startSession(await api<Session>('/auth/reset-password', { method: 'POST', body: { email: email.trim(), code, password } })),
    [startSession]
  );

  // Other devices are signed out; this one gets a fresh token.
  const changePassword = useCallback(async (current: string, next: string) => {
    const { token, user } = await api<Session>('/auth/change-password', { method: 'POST', body: { currentPassword: current, newPassword: next } });
    await setToken(token);
    setUser(user);
  }, [setUser]);

  const refresh = useCallback(async () => {
    const { user } = await api<{ user: User }>('/auth/me');
    setUser(user);
  }, [setUser]);

  const toggleFavorite = useCallback(async (slug: string) => {
    // Optimistic: flip locally first so the heart responds instantly.
    let next = false;
    setUser((u) => {
      if (!u) return u;
      next = !u.favorites.includes(slug);
      return { ...u, favorites: next ? [...u.favorites, slug] : u.favorites.filter((s) => s !== slug) };
    });
    try {
      const r = await api<{ isFavorite: boolean; favorites: string[] }>(`/flowers/${slug}/favorite`, { method: 'POST' });
      setUser((u) => (u ? { ...u, favorites: r.favorites } : u));
      return r.isFavorite;
    } catch (e) {
      setUser((u) => (u ? { ...u, favorites: next ? u.favorites.filter((s) => s !== slug) : [...u.favorites, slug] } : u));
      throw e;
    }
  }, [setUser]);

  const value = useMemo(
    () => ({
      user,
      ready,
      signIn,
      register,
      signInWithGoogle,
      completeProfile,
      signOut,
      requestPasswordReset,
      resetPassword,
      changePassword,
      setUser,
      refresh,
      toggleFavorite,
    }),
    [user, ready, signIn, register, signInWithGoogle, completeProfile, signOut, requestPasswordReset, resetPassword, changePassword, setUser, refresh, toggleFavorite]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
