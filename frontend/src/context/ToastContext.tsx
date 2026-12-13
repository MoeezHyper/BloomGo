import { Ionicons } from '@expo/vector-icons';
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Animated, EASE_OUT, Pop, useReducedMotion } from '@/components/motion';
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

export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  // The toast view stays mounted after the first show (hidden with opacity), so the icon <Pop>
  // sees every `seq` change, including a repeated identical message. `visible` only controls
  // whether screen readers can reach it.
  const [toast, setToast] = useState<{ message: string; tone: Tone; seq: number }>({ message: '', tone: 'success', seq: 0 });
  const [visible, setVisible] = useState(false);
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

  const show = useCallback<ToastFn>(
    (message, tone = 'success') => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (unmountTimer.current) clearTimeout(unmountTimer.current);
      seq.current += 1;
      setToast({ message, tone, seq: seq.current });
      setVisible(true);
      // A freshly shown (or repeated) toast isn't a content change TalkBack/VoiceOver reliably
      // picks up from a live region, so announce it explicitly.
      AccessibilityInfo.announceForAccessibility(message);
      // Slide down + fade in (ease-out, no bounce).
      p.value = withTiming(1, { duration: reduced ? 0 : ENTER_MS, easing: EASE_OUT });
      hideTimer.current = setTimeout(() => {
        p.value = withTiming(0, { duration: reduced ? 0 : EXIT_MS, easing: EASE_OUT });
        unmountTimer.current = setTimeout(() => setVisible(false), EXIT_MS + 20);
      }, Math.min(6000, 2200 + message.length * 35));
    },
    [p, reduced]
  );

  const anim = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * -24 }, { scale: 0.96 + p.value * 0.04 }],
  }));

  const t = TONES[toast.tone];
  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* Always mounted (opacity 0 until the first show) so even the first toast's icon pops. */}
      <Animated.View
        pointerEvents="none"
        style={[styles.wrap, { top: insets.top + 10 }, anim]}
        accessibilityElementsHidden={!visible}
        importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      >
        <View style={[styles.toast, { backgroundColor: t.bg }]} accessibilityRole="alert">
          <Pop trigger={toast.seq} scale={1.18}>
            <Ionicons name={t.icon} size={21} color={t.fg} />
          </Pop>
          <Text style={[styles.text, { color: t.fg }]}>{toast.message}</Text>
        </View>
      </Animated.View>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 1000 },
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
