// In-memory stale-while-revalidate cache for GET requests made through useFetch / prefetch.
//
// - Entries are keyed by the signed-in user's id + path + normalised query, and the whole
//   cache is wiped when the user changes or signs out, so one account never sees another's data.
// - Identical in-flight requests are shared (deduped).
// - Revalidation sends the last ETag; a 304 keeps the cached object (no JSON parse, no re-render).
// - Any non-GET api() call marks every entry stale and revalidates mounted fetches whose path
//   shares the first segment (POST /bookings/1/cancel -> live /bookings* screens refetch).
//   GETs already in flight when a mutation lands are detached (the revalidation sends a new
//   request) and their late replies are stored as stale, so pre-mutation data is never treated
//   as fresh. Every write carries a sequence number, so an older reply never replaces newer data.
// Nothing here is written to disk.
import { Image } from 'expo-image';
import { apiGet, imageUrl, setMutationListener } from './api';

export type Query = Record<string, string | number | boolean | undefined | null>;

type Entry = { data: unknown; etag: string | null; at: number; stale: boolean; seq: number };

// Cached data younger than this is shown without a background refetch on mount.
export const FRESH_MS = 15_000;
const MAX_ENTRIES = 200;

const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
// key -> revalidate callbacks of mounted useFetch hooks.
const listeners = new Map<string, Set<() => void>>();
let scope = 'anon';
// Bumped on clear: responses from an older generation are dropped, never cached.
let generation = 0;
// Bumped by invalidate(): replies to requests sent before a mutation are stored as stale.
let epoch = 0;
// Monotonic write order. A reply only replaces an entry written before its request started.
let seqCounter = 0;
const nextSeq = () => ++seqCounter;

const segment = (path: string) => path.split(/[/?]/).filter(Boolean)[0] ?? '';

export function normaliseQuery(query?: Query) {
  if (!query) return '';
  return Object.keys(query)
    .filter((k) => query[k] !== undefined && query[k] !== null && query[k] !== '')
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(query[k]))}`)
    .join('&');
}

export const cacheKey = (path: string, query?: Query) => `${scope}|${path}?${normaliseQuery(query)}`;
const pathOfKey = (key: string) => key.slice(key.indexOf('|') + 1);

export function readCache<T>(key: string): { data: T; fresh: boolean } | null {
  const e = store.get(key);
  if (!e) return null;
  // Touch for LRU order.
  store.delete(key);
  store.set(key, e);
  return { data: e.data as T, fresh: !e.stale && Date.now() - e.at < FRESH_MS };
}

// opts.local: an on-screen update (useFetch setData) - newer than any reply still in flight.
// Without it the write is a seed (e.g. a detail entry built from list data): it never
// replaces data that is already stored, and any server reply replaces it.
export function writeCache(key: string, data: unknown, etag: string | null = null, opts?: { seq?: number; stale?: boolean; local?: boolean }) {
  if (!key.startsWith(scope + '|')) return;
  const seq = opts?.seq ?? (opts?.local ? nextSeq() : 0);
  const existing = store.get(key);
  if (existing && existing.seq > seq) return; // a newer reply or local update is already stored
  store.delete(key);
  store.set(key, { data, etag, at: Date.now(), stale: !!opts?.stale, seq });
  while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value!);
}

export function isFresh(key: string) {
  const e = store.get(key);
  return !!e && !e.stale && Date.now() - e.at < FRESH_MS;
}

// Shared GET: dedupes identical in-flight requests and fills the cache.
export function fetchCached<T>(path: string, query?: Query, key = cacheKey(path, query)): Promise<T> {
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const gen = generation;
  const ep = epoch;
  const seq = nextSeq();
  const prev = store.get(key);
  // Only revalidate against an entry we can fall back to: a 304 means "same as prev".
  const etag = prev?.etag ?? null;
  const p = apiGet<T>(path, query, etag)
    .then((r) => {
      // 304: the server copy is unchanged; keep the same object so screens don't re-render.
      // `prev` was captured when the request started, so this is never undefined even if the
      // entry was evicted or cleared meanwhile (304 only happens when an etag was sent).
      const data = r.notModified ? (prev!.data as T) : (r.data as T);
      // A mutation landed while this was in flight: keep the data but don't call it fresh.
      if (gen === generation) writeCache(key, data, r.etag, { seq, stale: ep !== epoch });
      return data;
    })
    .finally(() => {
      if (inflight.get(key) === p) inflight.delete(key);
    });
  inflight.set(key, p);
  return p;
}

// Warm the cache (e.g. before navigating). Errors are ignored.
export function prefetch(path: string, query?: Query) {
  const hit = readCache(cacheKey(path, query));
  if (hit?.fresh) return;
  fetchCached(path, query).catch(() => {});
}

// Warm expo-image's memory+disk cache for remote images (relative /images/... paths are fine).
export function prefetchImages(paths: (string | null | undefined)[]) {
  const urls = paths.map((p) => imageUrl(p)).filter((u): u is string => !!u);
  if (urls.length) Image.prefetch([...new Set(urls)], 'memory-disk').catch(() => {});
}

export function subscribe(key: string, revalidate: () => void) {
  let set = listeners.get(key);
  if (!set) listeners.set(key, (set = new Set()));
  set.add(revalidate);
  return () => {
    set!.delete(revalidate);
    if (!set!.size) listeners.delete(key);
  };
}

// Marks everything stale (next mount refetches in the background) and revalidates mounted
// fetches under `path`'s first segment. Pass no path to revalidate every mounted fetch.
// `skip`: a resource that no longer exists (just deleted). Its own screen is still mounted while
// it navigates away, and refetching it would only produce a 404.
export function invalidate(path?: string, skip?: string) {
  epoch++;
  for (const e of store.values()) e.stale = true;
  // Detach pre-mutation requests so the revalidations below send fresh ones instead of joining them.
  inflight.clear();
  const seg = path ? segment(path) : null;
  for (const [key, set] of listeners) {
    const p = pathOfKey(key).split('?')[0];
    if (skip && (p === skip || p.startsWith(skip + '/'))) continue;
    if (seg === null || segment(p) === seg) set.forEach((fn) => fn());
  }
}

// Drops all cached data and pending results. Called on sign-in, sign-out and user change.
export function clearCache() {
  generation++;
  store.clear();
  inflight.clear();
}

export function setCacheScope(userId: string | null) {
  const next = userId ?? 'anon';
  if (next === scope) return;
  clearCache();
  scope = next;
}

export const getCacheScope = () => scope;
// The user part of the scope ("userId:role").
export const getCacheUser = () => scope.split(':')[0];

// Marks matching entries stale and revalidates their mounted fetches, without touching the rest.
function invalidateWhere(match: (path: string) => boolean) {
  for (const [key, e] of store) if (match(pathOfKey(key))) e.stale = true;
  for (const key of [...inflight.keys()]) if (match(pathOfKey(key))) inflight.delete(key);
  for (const [key, set] of listeners) if (match(pathOfKey(key))) set.forEach((fn) => fn());
}

// Mutations that don't change server data the app reads back.
const NO_INVALIDATE = ['/chat', '/decor/themes', '/auth/forgot-password', '/auth/google', '/bookings/estimate', '/decor/estimate', '/gifts/quote', '/bookings/photos'];
// Hearting a flower: AuthContext already updates user.favorites optimistically and the cards
// read from it, so only the favourites list needs refreshing, not the whole catalogue.
const FAVORITE_TOGGLE = /^\/flowers\/[^/]+\/favorite$/;
setMutationListener((path, method) => {
  if (NO_INVALIDATE.some((p) => path.startsWith(p))) return;
  if (FAVORITE_TOGGLE.test(path)) return invalidateWhere((p) => p.startsWith('/flowers/favorites'));
  invalidate(path, method.toUpperCase() === 'DELETE' ? path.split('?')[0] : undefined);
});
