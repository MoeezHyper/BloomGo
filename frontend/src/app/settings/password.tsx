import { useRouter } from 'expo-router';
import { ComponentRef, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { FieldHint, FormError, PASSWORD_RULE, passwordOk } from '@/components/auth/parts';
import { Gutter, Page, TopBar } from '@/components/layout';
import { SettingsCard, useActionStyle } from '@/components/settings/SettingsCard';
import { Button, Input, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useWide } from '@/hooks/useWide';
import { colors, space } from '@/theme';

type Field = ComponentRef<typeof TextInput>;
type Errors = { current?: string; next?: string; confirm?: string; form?: string };

export default function ChangePassword() {
  const router = useRouter();
  const toast = useToast();
  const wide = useWide();
  const actionStyle = useActionStyle();
  const { user, changePassword } = useAuth();
  // Accounts created with Google have no password yet, so there is no current one to ask for.
  const hasPassword = user?.hasPassword !== false;
  const nextRef = useRef<Field>(null);
  const confirmRef = useRef<Field>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const clear = (k: keyof Errors) => (errors[k] || errors.form) && setErrors((e) => ({ ...e, [k]: undefined, form: undefined }));

  async function save() {
    if (saving) return;
    const e: Errors = {};
    if (hasPassword && !current) e.current = 'Enter your current password.';
    if (!passwordOk(next)) e.next = 'Password must be at least 6 characters with letters and numbers.';
    else if (hasPassword && next === current) e.next = 'Choose a password different from your current one.';
    else if (next !== confirm) e.confirm = 'New passwords do not match.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await changePassword(current, next);
      toast(hasPassword ? 'Password changed. Other devices were signed out.' : 'Password set. You can now also sign in with your email.');
      // Opened directly (reload or deep link on web) there is no screen to go back to, so go home.
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (err: any) {
      // The API's only field-specific reply is a wrong current password.
      if (/current password/i.test(err.message)) setErrors({ current: err.message });
      else setErrors({ form: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page keyboard>
      <TopBar title={hasPassword ? 'Change password' : 'Set a password'} />
      <Gutter>
        <T variant="body" color={colors.muted} style={{ marginBottom: wide ? space.xl : 0, maxWidth: 560 }}>
          {hasPassword
            ? 'Changing your password signs you out on your other devices.'
            : 'You sign in with Google. Add a password to also sign in with your email.'}
        </T>
        <SettingsCard
          footer={
            <>
              <FormError message={errors.form} style={wide ? { flex: 1 } : { marginBottom: space.lg }} />
              <Button title={hasPassword ? 'Update password' : 'Set password'} onPress={save} loading={saving} style={actionStyle} />
            </>
          }
        >
          <View style={{ gap: 16, marginTop: wide ? 0 : 20 }}>
            {hasPassword && (
              <Input
                label="Current password"
                icon="lock-closed-outline"
                value={current}
                onChangeText={(v) => {
                  setCurrent(v);
                  clear('current');
                }}
                error={errors.current}
                secure
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => nextRef.current?.focus()}
              />
            )}
            <View>
              <Input
                ref={nextRef}
                label="New password"
                icon="key-outline"
                value={next}
                onChangeText={(v) => {
                  setNext(v);
                  clear('next');
                }}
                error={errors.next}
                secure
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => confirmRef.current?.focus()}
              />
              {!errors.next && <FieldHint>{PASSWORD_RULE}</FieldHint>}
            </View>
            <Input
              ref={confirmRef}
              label="Confirm new password"
              icon="key-outline"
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
        </SettingsCard>
      </Gutter>
    </Page>
  );
}
