import { Dispatch, SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import { cacheKey, fetchCached, getCacheScope, isFresh, type Query, readCache, subscribe, writeCache } from '@/lib/cache';

// Loads `path` (re-fetching when path/query change) with refresh support.
//
// Stale-while-revalidate: if this path+query was loaded before (this session, same user), the
// cached data is returned immediately with loading=false and refreshed in the background.
// Background refreshes never flip `loading`, never clear `data`, and don't surface an error
// while there is data to show, so lists don't flicker or re-animate.
//
// Return shape: { data, error, loading, refreshing, setData, refresh, reload, revalidate, fromCache }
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
export function useFetch<T>(path: string | null, query?: Query) {
  const mountScope = useRef(getCacheScope()).current;
  const sessionEnded = () => mountScope !== 'anon' && getCacheScope() !== mountScope;
  const ended = sessionEnded();
  const liveKey = path && !ended ? cacheKey(path, query) : null;
  const frozenKey = useRef(liveKey);
  if (!ended) frozenKey.current = liveKey;
  const key = ended ? frozenKey.current : liveKey;

  const initial = useRef<{ data: T; fresh: boolean } | null | undefined>(undefined);
  const initialKey = useRef(key);
  if (initial.current === undefined) initial.current = key ? readCache<T>(key) : null;

  const [data, setDataState] = useState<T | null>(initial.current?.data ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path && !initial.current);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache, setFromCache] = useState(!!initial.current);
  const latest = useRef(key);
  latest.current = key;
  const hasData = useRef(!!initial.current);
  const queryRef = useRef(query);
  queryRef.current = query;
  // Bumped by every load start and every setData; a load only applies its reply if it is
  // still the newest operation.
  const op = useRef(0);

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
          setDataState((prev) => (prev === d ? prev : d));
          hasData.current = true;
          setError(null);
        }
      } catch (e: any) {
        // Keep showing data we already have when a background check fails (offline etc.).
        if (latest.current === k && op.current === mine && (mode === 'initial' || mode === 'refresh' || !hasData.current)) setError(e.message);
      } finally {
        if (latest.current === k) {
          // A newer load still running will clear `loading` itself; don't flash an empty state.
          if (op.current === mine || hasData.current) setLoading(false);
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
    const hit = useInitial ? initial.current : readCache<T>(key);
    if (!useInitial) {
      if (hit) {
        setDataState(hit.data);
        hasData.current = true;
        setError(null);
        setLoading(false);
      }
      setFromCache(!!hit);
    }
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
    if (key && hasData.current && isFresh(key)) return Promise.resolve();
    return load(hasData.current ? 'silent' : 'initial');
  }, [key, load]);

  // Write-through setter: same signature as React's setState.
  const keyRef = useRef(key);
  keyRef.current = key;
  const setData: Dispatch<SetStateAction<T | null>> = useCallback((v) => {
    op.current++;
    setDataState((prev) => {
      const next = typeof v === 'function' ? (v as (p: T | null) => T | null)(prev) : v;
      if (keyRef.current && next != null) writeCache(keyRef.current, next, null, { local: true });
      if (next != null) hasData.current = true;
      return next;
    });
  }, []);

  return { data, error, loading, refreshing, setData, refresh, reload, revalidate, fromCache };
}
