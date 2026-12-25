import { useCallback, useEffect, useState } from 'react';
import { Dimensions, Keyboard, type KeyboardEvent, type LayoutChangeEvent, Platform } from 'react-native';

// Room to leave at the bottom of a full-screen view (one that starts at the top of the screen) so
// the on-screen keyboard doesn't cover it. Put `onLayout` on that view and pad its bottom by `lift`.
// It compares the view's real bottom edge with the keyboard's top edge, so it is right whether or
// not Android shrinks the window for the keyboard. Safe-area insets can't be used for this: while
// the keyboard is open, insets.bottom may already include it.
// Browsers resize the page themselves, so `lift` is always 0 there.
export function useKeyboardLift(enabled = true) {
  const [kb, setKb] = useState<{ top: number; height: number } | null>(null);
  const [viewH, setViewH] = useState(0);
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e: KeyboardEvent) =>
      setKb({ top: e.endCoordinates.screenY, height: e.endCoordinates.height })
    );
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(null));
    return () => {
      show.remove();
      hide.remove();
      setKb(null);
    };
  }, [enabled]);
  const onLayout = useCallback((e: LayoutChangeEvent) => setViewH(e.nativeEvent.layout.height), []);
  const lift = kb ? Math.max(0, viewH - Math.min(kb.top, Dimensions.get('screen').height - kb.height)) : 0;
  return { open: !!kb, lift, viewH, onLayout };
}
