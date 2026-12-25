import { type ComponentRef, type RefObject, useLayoutEffect } from 'react';
import { Platform, type TextInput, useWindowDimensions } from 'react-native';

// Browsers don't grow a textarea with its content as phones do. Sizes it to its text on every
// change, between `min` and `max` px; past that it scrolls. Nothing on native.
export function useAutoGrow(ref: RefObject<ComponentRef<typeof TextInput> | null>, value: string | undefined, { enabled = true, min, max }: { enabled?: boolean; min: number; max: number }) {
  // A narrower window wraps the text onto more lines.
  const { width } = useWindowDimensions();
  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || !enabled) return;
    const el = ref.current as unknown as HTMLTextAreaElement | null;
    if (!el?.style) return;
    // Measured from zero, so it also shrinks when text is deleted.
    el.style.minHeight = '0px';
    el.style.height = '0px';
    const h = Math.min(max, Math.max(min, el.scrollHeight));
    el.style.height = `${h}px`;
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
  }, [ref, value, enabled, min, max, width]);
}
