import { Dispatch, SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import { cacheKey, fetchCached, getCacheUser, isFresh, type Query, readCache, subscribe, writeCache } from '@/lib/cache';

// Loads `path` (re-fetching when path/query change) with refresh support.
//
// Stale-while-revalidate: if this path+query was loaded before (this session, same user), the
// cached data is returned immediately with loading=false and refreshed in the background.
// Background refreshes never flip `loading`, never clear `data`, and don't surface an error
// while there is data to show, so lists don't flicker or re-animate.
//
// Changing the query (a filter, a city) with nothing cached keeps the previous rows on screen
// while the new ones load, with loading=true and stale=true: dim them or show a spinner. If that
// load fails they are dropped and `error` is set, so one query's rows never stay under another's
// heading. A new path (another record) drops the old data straight away.
//
// Return shape: { data, stale, error, errorStatus, notFound, loading, refreshing, setData, refresh, reload, revalidate, fromCache }
//   stale         - `data` still belongs to the previous query; the one asked for is loading.
//   errorStatus   - HTTP status of the failed load (404, 403, 500...; 0 = no connection), else null.
//   notFound      - errorStatus === 404. Pass to <ErrorState notFound /> to show "doesn't exist"
//                   instead of a "Try again" button that can never succeed.
//   refresh()     - pull-to-refresh: sets `refreshing`, reports errors.
//   reload()      - silent refetch (e.g. after an action). Always hits the network.
//   revalidate()  - silent refetch only if the cached copy is stale or older than FRESH_MS.
//                   Use this in useFocusEffect so returning to a screen is instant.
//   setData()     - local/optimistic update; also written to the cache.
//   fromCache     - true when the data on screen came from the cache at mount (skip entrance animations if you like).
//
// Replies are applied in order: a reply to a request that was overtaken by a newer request or
// by setData() is ignored, so a slow pre-mutation response can't overwrite newer data.
//
// A hook mounted while a user was signed in stops fetching once that user signs out or
// another user signs in (its screen is on its way out); it keeps showing what it had.
// If the same user's role changes, it loads again for the new role.
export function useFetch<T>(path: string | null, query?: Query) {
  const mountUser = useRef(getCacheUser()).current;
  const sessionEnded = () => mountUser !== 'anon' && getCacheUser() !== mountUser;
  const ended = sessionEnded();
  const liveKey = path && !ended ? cacheKey(path, query) : null;
  const frozenKey = useRef(liveKey);
  if (!ended) frozenKey.current = liveKey;
  const key = ended ? frozenKey.current : liveKey;

  const initial = useRef<{ data: T; fresh: boolean } | null | undefined>(undefined);
  const initialKey = useRef(key);
  if (initial.current === undefined) initial.current = key ? readCache<T>(key) : null;

  // The data on screen and the path + key it belongs to. heldKey mirrors the key for callbacks.
  const [held, setHeldState] = useState<{ data: T | null; path: string | null; key: string | null }>({ data: initial.current?.data ?? null, path, key });
  const heldKey = useRef(initial.current ? key : null);
  const hold = (next: T | null, p: string | null, k: string | null) => {
    heldKey.current = next == null ? null : k;
    setHeldState((prev) => (prev.data === next && prev.key === k ? prev : { data: next, path: p, key: k }));
  };
  const [error, setError] = useState<string | null>(null);
  // HTTP status of the failed request (404 = the record doesn't exist; 0 = network error).
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [loading, setLoading] = useState(!!path && !initial.current);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache, setFromCache] = useState(!!initial.current);
  const latest = useRef(key);
  latest.current = key;
  const queryRef = useRef(query);
  queryRef.current = query;
  // Bumped by every load start and every setData; a load only applies its reply if it is
  // still the newest operation.
  const op = useRef(0);

  // The query changed: settle the state in the same render, so no frame shows the old rows, error
  // or pull-to-refresh spinner as if they belonged to the new one.
  const [seenKey, setSeenKey] = useState(key);
  if (key !== seenKey) {
    setSeenKey(key);
    setRefreshing(false);
    setError(null);
    setErrorStatus(null);
    const hit = key ? readCache<T>(key) : null;
    if (key) setFromCache(!!hit);
    if (hit) hold(hit.data, path, key);
    else if (key && held.path !== path) hold(null, path, key);
    setLoading(!!key && !hit && (held.data == null || held.key !== key));
  }

  const load = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent' | 'background' = 'initial') => {
      if (!path || !key || sessionEnded()) return;
      const k = key;
      const mine = ++op.current;
      if (mode === 'initial') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      try {
        const d = await fetchCached<T>(path, queryRef.current, k);
        if (latest.current === k && op.current === mine && d !== undefined) {
          hold(d, path, k);
          setError(null);
          setErrorStatus(null);
        }
      } catch (e: any) {
        // Keep showing data we already have for this query when a background check fails (offline etc.).
        const mineShown = heldKey.current === k;
        if (latest.current === k && op.current === mine && (mode === 'initial' || mode === 'refresh' || !mineShown)) {
          // Rows of the previous query must not stay under the new filter or city.
          if (!mineShown) hold(null, path, k);
          setError(e.message);
          setErrorStatus(typeof e?.status === 'number' ? e.status : null);
        }
      } finally {
        if (latest.current === k) {
          // A newer load still running will clear `loading` itself; don't flash an empty state.
          if (op.current === mine || heldKey.current === k) setLoading(false);
          if (mode === 'refresh') setRefreshing(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]
  );

  // Mount / key change: serve from cache, then revalidate unless the entry is fresh.
  const firstRun = useRef(true);
  useEffect(() => {
    if (!key || sessionEnded()) return;
    const useInitial = firstRun.current && key === initialKey.current;
    // A cached copy is already on screen (see seenKey above).
    const hit = useInitial ? initial.current : readCache<T>(key);
    firstRun.current = false;
    if (!hit) load('initial');
    else if (!hit.fresh) load('background');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, load]);

  // Revalidate when a mutation touches this area (see invalidate() in lib/cache.ts).
  useEffect(() => (key ? subscribe(key, () => load('background')) : undefined), [key, load]);

  const refresh = useCallback(() => load('refresh'), [load]);
  const reload = useCallback(() => load('silent'), [load]);
  const revalidate = useCallback(() => {
    const shown = !!key && heldKey.current === key;
    if (shown && isFresh(key)) return Promise.resolve();
    return load(shown ? 'silent' : 'initial');
  }, [key, load]);

  // Write-through setter: same signature as React's setState.
  const at = useRef({ key, path });
  at.current = { key, path };
  const setData: Dispatch<SetStateAction<T | null>> = useCallback((v) => {
    op.current++;
    setHeldState((prev) => {
      const next = typeof v === 'function' ? (v as (p: T | null) => T | null)(prev.data) : v;
      const { key: k, path: p } = at.current;
      if (k && next != null) writeCache(k, next, null, { local: true });
      heldKey.current = next == null ? null : k;
      return { data: next, path: p, key: k };
    });
  }, []);

  // The render in which the path changes still holds the old record: don't hand it out as the new one.
  const data = !ended && key && held.path !== path ? null : held.data;
  const stale = data != null && !!key && held.key !== key;
  return { data, stale, error, errorStatus, notFound: errorStatus === 404, loading, refreshing, setData, refresh, reload, revalidate, fromCache };
}
