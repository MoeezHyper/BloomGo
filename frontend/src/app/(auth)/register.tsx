import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { AuthShell } from '@/components/AuthShell';
import { AuthPrompt, EMAIL_RE, FieldHint, FormError, OrDivider, PASSWORD_RULE, passwordOk, StepIndicator, TextLink } from '@/components/auth/parts';
import { RolePicker, SIGN_UP_ROLES } from '@/components/auth/RoleCard';
import { GoogleButton } from '@/components/GoogleButton';
import { Animated, Crossfade, EASE_OUT, useReducedMotion } from '@/components/motion';
import { CityField } from '@/components/pickers';
import { Button, Input } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { PHONE_ERROR, phoneOk, ROLE_META } from '@/lib/constants';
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

// Server limits (backend/src/routes/auth.js), so a long entry is never cut off silently.
const MAX = { name: 80, email: 120, phone: 30 };

// What was typed on the details step, kept when stepping back to change the role and
// coming forward again (each step is its own screen). Never holds the password.
const EMPTY_DRAFT = { name: '', email: '', phone: '', city: 'islamabad' };
let draft = { ...EMPTY_DRAFT };

// Two steps, each its own screen (/register, then /register?step=2&role=…), so the browser's
// Back button and Android's back gesture both step back through the wizard.
export default function Register() {
  const router = useRouter();
  const navigation = useNavigation();
  const { register } = useAuth();
  const params = useLocalSearchParams<{ step?: string; role?: string }>();
  const step: 1 | 2 = params.step === '2' ? 2 : 1;
  const [role, setRole] = useState<Role>(SIGN_UP_ROLES.includes(params.role as Role) ? (params.role as Role) : 'customer');
  const [form, setForm] = useState({ ...draft, password: '' });
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(false);
  // The email already has an account: offer to sign in with it instead.
  const [taken, setTaken] = useState(false);
  const emailRef = useRef<Field>(null);
  const phoneRef = useRef<Field>(null);
  const passwordRef = useRef<Field>(null);
  const set = (k: keyof typeof form) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (k !== 'password') draft = { ...draft, [k]: v };
    if (errors[k]) setErrors((e) => ({ ...e, [k]: null }));
  };
  const pw = strength(form.password);

  const toDetails = () => router.push({ pathname: '/register', params: { step: '2', role } });
  // Back to the role choice: the screen underneath when there is one, otherwise (the details
  // step opened directly, e.g. after a reload) a fresh role step with this role selected.
  const toRoleStep = () => {
    const state = navigation.getState();
    const prev = state?.routes[(state?.index ?? 0) - 1];
    if (prev?.name === 'register') router.back();
    else router.replace({ pathname: '/register', params: { role } });
  };

  // Android back on the details step returns to the role choice.
  useEffect(() => {
    if (step !== 2) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      toRoleStep();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, role]);

  async function submit() {
    if (loading) return;
    const e: Record<string, string> = {};
    if (form.name.trim().length < 2) e.name = 'Please enter your full name.';
    if (!EMAIL_RE.test(form.email.trim())) e.email = 'Enter a valid email address.';
    if (!phoneOk(form.phone)) e.phone = PHONE_ERROR;
    if (!passwordOk(form.password)) e.password = 'Password must be at least 6 characters with letters and numbers.';
    setErrors(e);
    setTaken(false);
    if (Object.keys(e).length) return;
    Keyboard.dismiss();
    setLoading(true);
    try {
      const user = await register({ ...form, name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), role });
      draft = { ...EMPTY_DRAFT };
      // No toast: the setup screen that opens next welcomes them, and a toast would sit on its heading.
      goHomeAfterSignUp(router, user);
    } catch (err: any) {
      setErrors({ form: err.message });
      setTaken(err instanceof ApiError && err.status === 409);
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
        <Button title="Continue" iconRight="arrow-forward" onPress={toDetails} style={{ marginTop: space.xxxl }} />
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
      onBack={toRoleStep}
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
          maxLength={MAX.name}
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
          maxLength={MAX.email}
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
          error={errors.phone}
          maxLength={MAX.phone}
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
      {taken && (
        <View style={styles.taken}>
          <TextLink label="Sign in with this email instead" onPress={() => router.replace({ pathname: '/login', params: { email: form.email.trim() } })} />
        </View>
      )}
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
  taken: { alignItems: 'center', marginTop: space.md },
  terms: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted, textAlign: 'center' },
});
