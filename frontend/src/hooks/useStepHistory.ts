import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

// Browsers only. The wizard's steps live in this screen's state, so the browser's Back button
// would leave the whole wizard. While past the first step one extra history entry (same URL) sits
// on top of the screen's own. Browser Back lands on the screen's entry: that `popstate` is kept
// from the router (capture listeners on window run before its own) and goes one step back
// instead, and the extra entry is put back while there are still steps to go back to.
// The mark that tells the two apart is on the screen's entry, not the extra one: the router rewrites
// the extra entry (dropping anything it didn't write) when a screen opened on top closes.
// release() removes the extra entry before the screen leaves by other means (saving, confirming,
// a sidebar link), so the router's history bookkeeping matches the browser's again.
export function useStepHistory(step: number, focused: boolean, onBack: () => void) {
  const web = Platform.OS === 'web' && typeof window !== 'undefined';
  const token = useRef<string | null>(null); // set while the extra entry exists; marks the entry below it
  const swallow = useRef(0); // popstates caused by our own history.back()
  const settled = useRef<(() => void) | null>(null);
  const done = useRef(false);
  const live = useRef({ focused, onBack });
  live.current = { focused, onBack };

  const drop = () =>
    new Promise<void>((resolve) => {
      if (!web || !token.current) return resolve();
      token.current = null;
      swallow.current += 1;
      const timer = setTimeout(() => {
        settled.current = null;
        resolve();
      }, 400);
      settled.current = () => {
        clearTimeout(timer);
        settled.current = null;
        resolve();
      };
      window.history.back();
    });

  useEffect(() => {
    if (!web) return;
    const onPop = (e: PopStateEvent) => {
      if (swallow.current > 0) {
        swallow.current -= 1;
        e.stopImmediatePropagation();
        settled.current?.();
        return;
      }
      // Back onto the extra entry from a screen opened on top (e.g. the address form): the router's.
      if (!token.current || window.history.state?.wizardStep !== token.current) return;
      if (!live.current.focused || done.current) return;
      token.current = null;
      e.stopImmediatePropagation();
      live.current.onBack();
    };
    window.addEventListener('popstate', onPop, true);
    return () => window.removeEventListener('popstate', onPop, true);
  }, [web]);

  useEffect(() => {
    if (!web || done.current || !focused) return;
    if (step > 0 && !token.current) {
      token.current = `step-${Date.now()}`;
      const state = window.history.state ?? {};
      window.history.replaceState({ ...state, wizardStep: token.current }, '', window.location.href);
      window.history.pushState(state, '', window.location.href);
    } else if (step === 0 && token.current) {
      drop();
    }
    // drop only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [web, step, focused]);

  return {
    release: () => {
      done.current = true;
      return drop();
    },
  };
}
