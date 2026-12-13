import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Rise } from '@/components/motion';
import { Button, Input, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { colors } from '@/theme';

export default function ChangePassword() {
  const router = useRouter();
  const toast = useToast();
  const { user, changePassword } = useAuth();
  // Accounts created with Google have no password yet, so there is no current one to ask for.
  const hasPassword = user?.hasPassword !== false;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (next.length < 6 || !/\d/.test(next) || !/[A-Za-z]/.test(next)) {
      return setError('Password must be at least 6 characters with letters and numbers.');
    }
    if (next !== confirm) return setError('New passwords do not match.');
    setSaving(true);
    setError(null);
    try {
      await changePassword(current, next);
      toast(hasPassword ? 'Password changed. Other devices were signed out.' : 'Password set. You can now also sign in with your email.');
      router.back();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page keyboard>
      <TopBar title={hasPassword ? 'Change password' : 'Set a password'} />
      <Gutter>
        <T variant="body" color={colors.muted}>
          {hasPassword
            ? 'Use at least 6 characters with a mix of letters and numbers.'
            : 'You sign in with Google. Add a password to also sign in with your email. Use at least 6 characters with a mix of letters and numbers.'}
        </T>
        <View style={{ gap: 16, marginTop: 20 }}>
          {hasPassword && <Input label="Current password" icon="lock-closed-outline" value={current} onChangeText={setCurrent} secure />}
          <Input label="New password" icon="key-outline" value={next} onChangeText={setNext} secure />
          <Input label="Confirm new password" icon="key-outline" value={confirm} onChangeText={setConfirm} secure onSubmitEditing={save} />
        </View>
        {error && (
          <Rise key={error} distance={6}>
            <T variant="label" color={colors.danger} style={{ marginTop: 12 }}>{error}</T>
          </Rise>
        )}
        <Button title={hasPassword ? 'Update password' : 'Set password'} onPress={save} loading={saving} style={{ marginTop: 24 }} />
      </Gutter>
    </Page>
  );
}
