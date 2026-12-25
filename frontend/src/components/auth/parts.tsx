// Small pieces shared by the sign-in, sign-up and recovery screens.
import { Ionicons } from '@expo/vector-icons';
import { ReactNode, useEffect, useState } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { BrandMark } from '@/components/BrandMark';
import { Animated, EASE_OUT, Rise, useReducedMotion, webLinkKeys } from '@/components/motion';
import { colors, fonts, motion, space } from '@/theme';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PASSWORD_RULE = 'Use at least 6 characters, with letters and numbers.';
export const passwordOk = (pw: string) => pw.length >= 6 && /\d/.test(pw) && /[A-Za-z]/.test(pw);

// Brand lockup: the arch-and-bloom mark and name on one line.
export function Wordmark({ light }: { light?: boolean }) {
  const c = light ? colors.white : colors.forest;
  return (
    <View style={styles.wordmark} accessibilityRole="header" accessibilityLabel="Smart Home Gardening">
      <BrandMark size={24} scale={1.3} color={c} />
      <Text style={[styles.wordmarkText, { color: c }]}>Smart Home Gardening</Text>
    </View>
  );
}

export function StepIndicator({ step, total }: { step: number; total: number }) {
  return (
    <View style={styles.step} accessibilityLabel={`Step ${step} of ${total}`}>
      <Text style={styles.stepText}>
        Step {step} of {total}
      </Text>
      <View style={styles.stepBars}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={styles.stepBar}>
            {i < step && <StepFill animate={i === step - 1} />}
          </View>
        ))}
      </View>
    </View>
  );
}

// The bar for the current step fills left to right when the step mounts.
function StepFill({ animate }: { animate: boolean }) {
  const reduced = useReducedMotion();
  const p = useSharedValue(animate && !reduced ? 0 : 1);
  useEffect(() => {
    if (animate && !reduced) p.value = withDelay(180, withTiming(1, { duration: motion.slow, easing: EASE_OUT }));
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const anim = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return <Animated.View style={[styles.stepFill, anim]} />;
}

// Rises in whenever a new message appears (keyed on the text, so a different error replays it).
export function FormError({ message, style }: { message?: string | null; style?: StyleProp<ViewStyle> }) {
  if (!message) return null;
  return (
    <Rise key={message} distance={6} duration={motion.base} style={style}>
      <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Ionicons name="alert-circle" size={18} color={colors.danger} style={{ marginTop: 1 }} />
        <Text style={styles.errorText}>{message}</Text>
      </View>
    </Rise>
  );
}

export function TextLink({ label, onPress, muted, disabled }: { label: string; onPress: () => void; muted?: boolean; disabled?: boolean }) {
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={12}
      accessibilityRole="link"
      accessibilityState={{ disabled: !!disabled }}
      {...webLinkKeys(onPress, disabled)}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Text
        style={[
          styles.link,
          muted && { color: colors.muted, fontFamily: fonts.medium },
          hovered && !disabled && { textDecorationLine: 'underline' },
          disabled && { color: colors.faint },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// "New here? Create an account" style line.
export function AuthPrompt({ prompt, action, onPress }: { prompt: string; action: string; onPress: () => void }) {
  return (
    <View style={styles.prompt}>
      <Text style={styles.promptText}>{prompt}</Text>
      <TextLink label={action} onPress={onPress} />
    </View>
  );
}

export function OrDivider({ label = 'or', style }: { label?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.divider, style]}>
      <View style={styles.rule} />
      <Text style={styles.dividerText}>{label}</Text>
      <View style={styles.rule} />
    </View>
  );
}

export function FieldHint({ children }: { children: ReactNode }) {
  return <Text style={styles.hint}>{children}</Text>;
}

const styles = StyleSheet.create({
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  wordmarkText: { fontFamily: fonts.semibold, fontSize: 14, letterSpacing: 0.3 },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepText: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.muted, fontVariant: ['tabular-nums'] },
  stepBars: { flexDirection: 'row', gap: space.xs },
  stepBar: { width: 22, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong, overflow: 'hidden' },
  stepFill: { height: '100%', borderRadius: 2, backgroundColor: colors.forest },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, padding: space.md, borderRadius: 12, backgroundColor: colors.dangerSoft },
  errorText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.danger },
  link: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22, color: colors.forest },
  prompt: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  promptText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.muted },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginVertical: space.xl },
  rule: { flex: 1, height: 1, backgroundColor: colors.line },
  dividerText: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.muted },
  hint: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 6 },
});
