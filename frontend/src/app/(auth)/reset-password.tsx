// Step two of account recovery: the 6-digit code from the email plus a new password.
// Without an email server (development) the API returns the code, shown in a labelled note.
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { AuthShell } from '@/components/AuthShell';
import { CodeInput } from '@/components/auth/CodeInput';
import { FieldHint, FormError, PASSWORD_RULE, passwordOk, TextLink } from '@/components/auth/parts';
import { Crossfade, Pop, Rise } from '@/components/motion';
import { Button, Input } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { afterSignIn } from '@/lib/navigation';
import { colors, fonts, motion, radius, space } from '@/theme';

const RESEND_SECONDS = 60;

type Field = ComponentRef<typeof TextInput>;
type Errors = { code?: string; password?: string; confirm?: string; form?: string };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function ResetPassword() {
  const router = useRouter();
  const toast = useToast();
  const { requestPasswordReset, resetPassword } = useAuth();
  const params = useLocalSearchParams<{ email: string; devCode?: string }>();
  const email = params.email ?? '';
  const passwordRef = useRef<Field>(null);
  const confirmRef = useRef<Field>(null);
  const [devCode, setDevCode] = useState(params.devCode);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [wait, setWait] = useState(RESEND_SECONDS);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const clear = (k: keyof Errors) => errors[k] && setErrors((e) => ({ ...e, [k]: undefined }));

  async function save() {
    if (saving) return;
    const e: Errors = {};
    if (!/^\d{6}$/.test(code)) e.code = 'Enter the 6-digit code from the email.';
    if (!passwordOk(password)) e.password = 'Password must be at least 6 characters with letters and numbers.';
    else if (password !== confirm) e.confirm = 'Passwords do not match.';
    setErrors(e);
    if (Object.keys(e).length) return;
    Keyboard.dismiss();
    setSaving(true);
    try {
      const user = await resetPassword(email, code, password);
      toast('Password updated. You’re signed in.');
      router.replace(afterSignIn(user) as any);
    } catch (err: any) {
      setErrors({ form: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function resend() {
    setSending(true);
    try {
      const r = await requestPasswordReset(email);
      setDevCode(r.devCode);
      setCode('');
      setErrors({});
      toast('A new code is on its way.');
      setWait(RESEND_SECONDS);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setSending(false);
    }
  }

  // Opened without an email (typed or bookmarked address): start from the email step.
  if (!email) return <Redirect href="/forgot-password" />;

  return (
    <AuthShell title="Check your email." subtitle={`If an account exists for ${email}, we’ve sent it a 6\u2060-\u2060digit code. It expires in 15 minutes.`}>
      {!!devCode && (
        <Rise delay={200} distance={8} style={styles.dev}>
          <View style={{ flex: 1 }}>
            <Text style={styles.devLabel}>Development only</Text>
            <Text style={styles.devText}>No email server is set up, so the code is shown here.</Text>
          </View>
          <View style={styles.devCodeCol}>
            {/* Pops when a resend brings a new code. */}
            <Pop trigger={devCode} scale={1.12}>
              <Text style={styles.devCode} selectable>{devCode}</Text>
            </Pop>
            <TextLink
              label="Use code"
              onPress={() => {
                setCode(devCode);
                clear('code');
                passwordRef.current?.focus();
              }}
            />
          </View>
        </Rise>
      )}

      <View style={{ gap: space.xl }}>
        <CodeInput
          value={code}
          onChange={(v) => {
            setCode(v);
            clear('code');
          }}
          error={errors.code}
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <View>
          <Input
            ref={passwordRef}
            label="New password"
            icon="lock-closed-outline"
            placeholder="Create a password"
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              clear('password');
            }}
            error={errors.password}
            secure
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => confirmRef.current?.focus()}
          />
          {!errors.password && <FieldHint>{PASSWORD_RULE}</FieldHint>}
        </View>
        <Input
          ref={confirmRef}
          label="Confirm new password"
          icon="lock-closed-outline"
          placeholder="Type it again"
          value={confirm}
          onChangeText={(v) => {
            setConfirm(v);
            clear('confirm');
          }}
          error={errors.confirm}
          secure
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={save}
        />
      </View>

      <FormError message={errors.form} style={{ marginTop: space.xl }} />
      <Button title="Update password" onPress={save} loading={saving} style={{ marginTop: space.xxxl }} />

      <View style={styles.resend}>
        <Text style={styles.resendText}>Didn’t get it?</Text>
        <Crossfade contentKey={sending ? 'sending' : wait > 0 ? 'wait' : 'ready'} duration={motion.fast}>
          {sending ? (
            <ActivityIndicator size="small" color={colors.forest} accessibilityLabel="Sending a new code" />
          ) : wait > 0 ? (
            <Text style={styles.resendWait} accessibilityLabel={`You can resend the code in ${wait} seconds`}>
              Resend in {clock(wait)}
            </Text>
          ) : (
            <TextLink label="Resend code" onPress={resend} />
          )}
        </Crossfade>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  dev: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
    marginBottom: space.xxl,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.line,
  },
  devLabel: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.forest },
  devText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.muted, marginTop: 2 },
  devCodeCol: { alignItems: 'flex-end', gap: 2 },
  devCode: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 28, letterSpacing: 3, color: colors.ink, fontVariant: ['tabular-nums'] },
  resend: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, minHeight: 48, marginTop: space.md },
  resendText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.muted },
  resendWait: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22, color: colors.muted, fontVariant: ['tabular-nums'] },
});
