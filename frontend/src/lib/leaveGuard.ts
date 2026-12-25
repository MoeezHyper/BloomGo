import { useEffect, useRef } from 'react';

// The web sidebar can switch screens without unmounting the one you are on, so the router's
// "prevent remove" check never runs for it. A screen with unsaved work registers a guard here
// and the sidebar goes through leaveScreen(), which lets that screen ask first.
type Guard = (leave: () => void) => void;

let current: Guard | null = null;

// While `active`, onLeave is called instead of navigating. Call leave() to carry on.
export function useLeaveGuard(active: boolean, onLeave: Guard) {
  const latest = useRef(onLeave);
  latest.current = onLeave;
  useEffect(() => {
    if (!active) return;
    const guard: Guard = (leave) => latest.current(leave);
    current = guard;
    return () => {
      if (current === guard) current = null;
    };
  }, [active]);
}

export function leaveScreen(go: () => void) {
  if (current) current(go);
  else go();
}
