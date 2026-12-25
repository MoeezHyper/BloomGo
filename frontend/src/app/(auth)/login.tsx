import { useLocalSearchParams, useRouter } from 'expo-router';
import { ComponentRef, useRef, useState } from 'react';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';
import { AuthShell } from '@/components/AuthShell';
import { DemoAccount, DemoAccountsSheet } from '@/components/auth/DemoAccountsSheet';
import { AuthPrompt, EMAIL_RE, FormError, OrDivider, TextLink } from '@/components/auth/parts';
import { GoogleButton } from '@/components/GoogleButton';
import { Button, Input } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { afterSignIn } from '@/lib/navigation';
import { space } from '@/theme';

type Errors = { email?: string; password?: string; form?: string | null };

export default function Login() {
  const router = useRouter();
  const { signIn } = useAuth();
  const toast = useToast();
  const params = useLocalSearchParams<{ email?: string }>();
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [demoOpen, setDemoOpen] = useState(false);

  async function submit(e = email, p = password) {
    if (loading) return;
    const next: Errors = {};
    if (!e.trim()) next.email = 'Enter your email address.';
    else if (!EMAIL_RE.test(e.trim())) next.email = 'Enter a valid email address.';
    if (!p) next.password = 'Enter your password.';
    setErrors(next);
    if (next.email || next.password) return;
    Keyboard.dismiss();
    setLoading(true);
    try {
      const user = await signIn(e.trim(), p);
      toast(`Welcome back, ${user.name.split(' ')[0]}!`);
      router.replace(afterSignIn(user) as any);
    } catch (err: any) {
      setErrors({ form: err.message });
    } finally {
      setLoading(false);
    }
  }

  function pickDemo(a: DemoAccount) {
    setDemoOpen(false);
    setEmail(a.email);
    setPassword(a.password);
    submit(a.email, a.password);
  }

  return (
    <AuthShell
      title="Welcome back."
      subtitle="Sign in to look after your garden, bookings and orders."
      footer={<AuthPrompt prompt="New here?" action="Create an account" onPress={() => router.replace('/register')} />}
    >
      <View style={{ gap: space.xl }}>
        <Input
          label="Email"
          icon="mail-outline"
          placeholder="you@example.com"
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            if (errors.email) setErrors((x) => ({ ...x, email: undefined }));
          }}
          error={errors.email}
          maxLength={120}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <View>
          <Input
            ref={passwordRef}
            label="Password"
            icon="lock-closed-outline"
            placeholder="Your password"
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              if (errors.password) setErrors((x) => ({ ...x, password: undefined }));
            }}
            error={errors.password}
            secure
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={() => submit()}
          />
          <View style={styles.forgot}>
            <TextLink label="Forgot password?" onPress={() => router.push({ pathname: '/forgot-password', params: { email: email.trim() } })} />
          </View>
        </View>
      </View>

      <FormError message={errors.form} style={{ marginTop: space.xl }} />

      <Button title="Sign in" onPress={() => submit()} loading={loading} style={{ marginTop: space.xl }} />
      <OrDivider />
      <GoogleButton onError={(m) => setErrors(m ? { form: m } : {})} />

      <View style={styles.demo}>
        <TextLink label="Use a demo account" muted onPress={() => setDemoOpen(true)} disabled={loading} />
      </View>

      <DemoAccountsSheet visible={demoOpen} onClose={() => setDemoOpen(false)} onPick={pickDemo} />
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  forgot: { alignSelf: 'flex-end', marginTop: space.md },
  demo: { alignItems: 'center', marginTop: space.xl },
});
