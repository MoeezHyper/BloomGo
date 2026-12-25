import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Keyboard } from 'react-native';
import { AuthShell } from '@/components/AuthShell';
import { AuthPrompt, EMAIL_RE, FormError } from '@/components/auth/parts';
import { Button, Input } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { space } from '@/theme';

export default function ForgotPassword() {
  const router = useRouter();
  const { requestPasswordReset } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    if (loading) return;
    if (!email.trim()) return setError('Enter your email address.');
    if (!EMAIL_RE.test(email.trim())) return setError('Enter a valid email address.');
    setError(null);
    setFormError(null);
    Keyboard.dismiss();
    setLoading(true);
    try {
      const { devCode } = await requestPasswordReset(email);
      router.push({ pathname: '/reset-password', params: { email: email.trim(), ...(devCode && { devCode }) } });
    } catch (e: any) {
      setFormError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Reset your password."
      subtitle={"Enter the email you signed up with and we’ll send you a 6\u2060-\u2060digit code."}
      footer={<AuthPrompt prompt="Remembered it?" action="Sign in" onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))} />}
    >
      <Input
        label="Email"
        icon="mail-outline"
        placeholder="you@example.com"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          if (error) setError(null);
        }}
        error={error}
        maxLength={120}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={submit}
      />
      <FormError message={formError} style={{ marginTop: space.xl }} />
      <Button title="Send code" onPress={submit} loading={loading} style={{ marginTop: space.xxxl }} />
    </AuthShell>
  );
}
