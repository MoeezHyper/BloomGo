import { useRouter } from 'expo-router';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { AuthShell } from '@/components/AuthShell';
import { AuthPrompt, EMAIL_RE, FieldHint, FormError, OrDivider, PASSWORD_RULE, passwordOk, StepIndicator } from '@/components/auth/parts';
import { RolePicker } from '@/components/auth/RoleCard';
import { GoogleButton } from '@/components/GoogleButton';
import { Animated, Crossfade, EASE_OUT, useReducedMotion } from '@/components/motion';
import { CityField } from '@/components/pickers';
import { Button, Input } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { ROLE_META } from '@/lib/constants';
import { goHomeAfterSignUp } from '@/lib/navigation';
import type { Role } from '@/lib/types';
import { colors, fonts, motion, space } from '@/theme';

type Field = ComponentRef<typeof TextInput>;

// Never rates a password the form would reject: 0 until it meets the rule.
function strength(pw: string) {
  if (!passwordOk(pw)) return 0;
  let s = 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  if (pw.length >= 10) s++;
  return Math.min(s, 4);
}
// What a rejected password still needs, shown in place of a strength rating.
function missing(pw: string) {
  if (pw.length < 6) return 'Too short';
  if (!/[A-Za-z]/.test(pw)) return 'Add a letter';
  return 'Add a number';
}
// `color` fills the meter bars; `text` colours the label (gold is a fill only, so 'Fair' uses goldText).
const STRENGTH = [
  { label: 'Too short', color: colors.danger, text: colors.danger },
  { label: 'Weak', color: colors.terracotta, text: colors.terracotta },
  { label: 'Fair', color: colors.gold, text: colors.goldText },
  { label: 'Good', color: colors.forestSoft, text: colors.forestSoft },
  { label: 'Strong', color: colors.forest, text: colors.forest },
];

// One segment of the strength meter: its fill slides in or out as the rating changes.
function MeterBar({ on, color }: { on: boolean; color: string }) {
  const reduced = useReducedMotion();
  const fill = useAnimatedStyle(() => ({
    width: reduced ? (on ? '100%' : '0%') : withTiming(on ? '100%' : '0%', { duration: motion.base, easing: EASE_OUT }),
  }));
  return (
    <View style={styles.bar}>
      <Animated.View style={[styles.barFill, { backgroundColor: color }, fill]} />
    </View>
  );
}

export default function Register() {
  const router = useRouter();
  const { register } = useAuth();
  const toast = useToast();
  const [step, setStep] = useState<1 | 2>(1);
  const [role, setRole] = useState<Role>('customer');
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', city: 'islamabad' });
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(false);
  const emailRef = useRef<Field>(null);
  const phoneRef = useRef<Field>(null);
  const passwordRef = useRef<Field>(null);
  const set = (k: keyof typeof form) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: null }));
  };
  const pw = strength(form.password);

  // Android back on the details step returns to the role choice.
  useEffect(() => {
    if (step !== 2) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep(1);
      return true;
    });
    return () => sub.remove();
  }, [step]);

  async function submit() {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 2) e.name = 'Please enter your full name.';
    if (!EMAIL_RE.test(form.email.trim())) e.email = 'Enter a valid email address.';
    if (!passwordOk(form.password)) e.password = 'Password must be at least 6 characters with letters and numbers.';
    setErrors(e);
    if (Object.keys(e).length) return;
    Keyboard.dismiss();
    setLoading(true);
    try {
      const user = await register({ ...form, email: form.email.trim(), role });
      toast(`Welcome, ${user.name.split(' ')[0]}! Your account is ready.`);
      goHomeAfterSignUp(router, user);
    } catch (err: any) {
      setErrors({ form: err.message });
    } finally {
      setLoading(false);
    }
  }

  if (step === 1) {
    return (
      <AuthShell
        key="role"
        title="Create your account."
        subtitle="First, how will you use Smart Home Gardening?"
        aside={<StepIndicator step={1} total={2} />}
        footer={<AuthPrompt prompt="Already have an account?" action="Sign in" onPress={() => router.replace('/login')} />}
      >
        <RolePicker value={role} onChange={setRole} />
        <Button title="Continue" iconRight="arrow-forward" onPress={() => setStep(2)} style={{ marginTop: space.xxxl }} />
        <OrDivider />
        <GoogleButton role={role} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      key="details"
      title="Your details."
      subtitle={`Signing up as a ${ROLE_META[role].label.toLowerCase()}. ${role === 'customer' ? 'Your city helps us suggest flowers that suit your climate.' : 'Your city helps home owners nearby find you.'}`}
      aside={<StepIndicator step={2} total={2} />}
      onBack={() => setStep(1)}
      footer={<Text style={styles.terms}>By creating an account you agree to our terms and privacy policy.</Text>}
    >
      <View style={{ gap: space.xl }}>
        <Input
          label="Full name"
          icon="person-outline"
          placeholder="e.g. Sara Ahmed"
          value={form.name}
          onChangeText={set('name')}
          error={errors.name}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => emailRef.current?.focus()}
        />
        <Input
          ref={emailRef}
          label="Email"
          icon="mail-outline"
          placeholder="you@example.com"
          value={form.email}
          onChangeText={set('email')}
          error={errors.email}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => phoneRef.current?.focus()}
        />
        <Input
          ref={phoneRef}
          label="Phone (optional)"
          icon="call-outline"
          placeholder="+92 300 0000000"
          value={form.phone}
          onChangeText={set('phone')}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <CityField value={form.city} onChange={set('city')} />
        <View>
          <Input
            ref={passwordRef}
            label="Password"
            icon="lock-closed-outline"
            placeholder="Create a password"
            value={form.password}
            onChangeText={set('password')}
            error={errors.password}
            secure
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={submit}
          />
          {!errors.password && (
            <Crossfade contentKey={form.password.length > 0 ? 'meter' : 'hint'} duration={motion.fast}>
              {form.password.length > 0 ? (
                <View style={styles.meter} accessibilityLiveRegion="polite">
                  <View style={styles.bars}>
                    {[0, 1, 2, 3].map((i) => (
                      <MeterBar key={i} on={i < pw} color={STRENGTH[pw]!.color} />
                    ))}
                  </View>
                  <Text style={[styles.meterLabel, { color: STRENGTH[pw]!.text }]}>{pw ? STRENGTH[pw]!.label : missing(form.password)}</Text>
                </View>
              ) : (
                <FieldHint>{PASSWORD_RULE}</FieldHint>
              )}
            </Crossfade>
          )}
        </View>
      </View>

      <FormError message={errors.form} style={{ marginTop: space.xl }} />
      <Button title="Create account" onPress={submit} loading={loading} style={{ marginTop: space.xxxl }} />
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  meter: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: 10 },
  bars: { flex: 1, flexDirection: 'row', gap: space.xs },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.line, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 2 },
  meterLabel: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, minWidth: 74, textAlign: 'right' },
  terms: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted, textAlign: 'center' },
});
