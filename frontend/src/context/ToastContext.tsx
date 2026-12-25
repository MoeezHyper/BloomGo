import { Ionicons } from '@expo/vector-icons';
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Animated, EASE_OUT, Pop, useReducedMotion } from '@/components/motion';
import { useAuth } from '@/context/AuthContext';
import { SIDEBAR_WIDTH, useWide } from '@/hooks/useWide';
import { colors, fonts, radius, shadow } from '@/theme';

type Tone = 'success' | 'error' | 'info';
type ToastFn = (message: string, tone?: Tone) => void;

const ToastContext = createContext<ToastFn>(() => {});

// White text on each tone: forest 12.4:1, danger 6.3:1, ink 16:1.
const TONES: Record<Tone, { bg: string; fg: string; icon: keyof typeof Ionicons.glyphMap }> = {
  success: { bg: colors.forest, fg: colors.onDark, icon: 'checkmark-circle' },
  error: { bg: colors.danger, fg: colors.onDark, icon: 'alert-circle' },
  info: { bg: colors.ink, fg: colors.onDark, icon: 'information-circle' },
};

const ENTER_MS = 280;
const EXIT_MS = 200;
// Phones: the header row (8 + 44) plus a small gap. Desktop: above the tallest wizard footer.
const HEADER_ROW = 60;
const ABOVE_FOOTER = 112;

export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  // Desktop browsers, signed in: centred near the bottom of the content area, beside the sidebar,
  // rising from below and clear of the wizard footers (Back, Continue, the total). At the top it
  // would sit on the page's title and back button, and the top-right corner holds the page's own
  // buttons (favourite, save design, plan options).
  // Sign-in screens have no sidebar: top-right, above the form.
  // Phones: just under the header row, so Back, Skip and the page's buttons stay in reach.
  const wide = useWide();
  const { user } = useAuth();
  const fromBelow = wide && !!user;
  // The pill is only rendered while a toast is showing, so an old message (or an empty pill) can
  // never appear first. `popped` follows `seq` once the pill is on screen, which pops the icon for
  // every toast, including the first and a repeated identical message.
  const [toast, setToast] = useState<{ message: string; tone: Tone; seq: number }>({ message: '', tone: 'success', seq: 0 });
  const [visible, setVisible] = useState(false);
  const [popped, setPopped] = useState(0);
  const p = useSharedValue(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (unmountTimer.current) clearTimeout(unmountTimer.current);
    },
    []
  );

  const show = useCallback<ToastFn>((message, tone = 'success') => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (unmountTimer.current) clearTimeout(unmountTimer.current);
    seq.current += 1;
    setToast({ message, tone, seq: seq.current });
    setVisible(true);
    // A freshly shown (or repeated) toast isn't a content change TalkBack/VoiceOver reliably
    // picks up from a live region, so announce it explicitly.
    AccessibilityInfo.announceForAccessibility(message);
  }, []);

  // Runs once the new message is in place: animating from show() could start a frame earlier and
  // reveal the previous one. Slide + fade in (ease-out, no bounce).
  useEffect(() => {
    if (!toast.seq) return;
    setPopped(toast.seq);
    p.value = withTiming(1, { duration: reduced ? 0 : ENTER_MS, easing: EASE_OUT });
    hideTimer.current = setTimeout(() => {
      p.value = withTiming(0, { duration: reduced ? 0 : EXIT_MS, easing: EASE_OUT });
      unmountTimer.current = setTimeout(() => setVisible(false), EXIT_MS + 20);
    }, Math.min(6000, 2200 + toast.message.length * 35));
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast.seq]);

  const anim = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * (fromBelow ? 24 : -24) }, { scale: 0.96 + p.value * 0.04 }],
  }));

  const t = TONES[toast.tone];
  return (
    <ToastContext.Provider value={show}>
      {children}
      <Animated.View
        pointerEvents="none"
        style={[styles.wrap, fromBelow ? styles.wrapBeside : { top: insets.top + HEADER_ROW }, wide && !user && styles.wrapWide, anim]}
        accessibilityElementsHidden={!visible}
        importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      >
        {visible && (
          <View style={[styles.toast, { backgroundColor: t.bg }]} accessibilityRole="alert">
            <Pop trigger={popped} scale={1.18}>
              <Ionicons name={t.icon} size={21} color={t.fg} />
            </Pop>
            <Text style={[styles.text, { color: t.fg }]}>{toast.message}</Text>
          </View>
        )}
      </Animated.View>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 1000 },
  wrapWide: { top: 20, left: undefined, right: 24, alignItems: 'flex-end' },
  wrapBeside: { bottom: ABOVE_FOOTER, left: SIDEBAR_WIDTH + 16, right: 16 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: radius.lg,
    maxWidth: 480,
    ...shadow,
  },
  text: { fontFamily: fonts.semibold, fontSize: 14.5, flexShrink: 1, lineHeight: 20, letterSpacing: 0.1 },
});
