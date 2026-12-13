import * as SecureStore from 'expo-secure-store';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { clearCache, fetchCached, getCacheScope, prefetch, prefetchImages, setCacheScope } from '@/lib/cache';
import { googleSignIn } from '@/lib/googleSignIn';
import { loadToken, setSessionExpiredHandler, setToken } from '@/lib/session';
import type { Role, User } from '@/lib/types';

// Last known profile, so a signed-in user stays signed in when the API is unreachable.
const USER_KEY = 'shgds.user';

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
    if (getCacheScope() !== u.id) return;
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
      prefetch('/admin/users');
    }
  }, 700);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  // Cached API data is scoped to the signed-in user: switching user empties the cache
  // before any screen of the new user renders.
  const setUser = useCallback((next: User | null | ((u: User | null) => User | null)) => {
    if (typeof next !== 'function') setCacheScope(next?.id ?? null);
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

  useEffect(() => {
    setSessionExpiredHandler(() => {
      endSession();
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
          const cached = await SecureStore.getItemAsync(USER_KEY).catch(() => null);
          if (cached) setUser(JSON.parse(cached));
        }
      } finally {
        setReady(true);
      }
    })();
    return () => setSessionExpiredHandler(null);
  }, [endSession, setUser]);

  useEffect(() => {
    if (!ready) return;
    (user ? SecureStore.setItemAsync(USER_KEY, JSON.stringify(user)) : SecureStore.deleteItemAsync(USER_KEY)).catch(() => {});
  }, [user, ready]);

  const startSession = useCallback(async ({ token, user }: Session) => {
    googleTicket.current = null;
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

  const signOut = useCallback(() => endSession(), [endSession]);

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
