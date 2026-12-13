// First Google sign-in: Google has confirmed who the person is; the app still needs their role and city.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, StyleSheet, TextInput, View } from 'react-native';
import { AuthShell } from '@/components/AuthShell';
import { FormError } from '@/components/auth/parts';
import { RolePicker, SIGN_UP_ROLES } from '@/components/auth/RoleCard';
import { CityField } from '@/components/pickers';
import { Button, Input, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { goHomeAfterSignUp } from '@/lib/navigation';
import type { Role } from '@/lib/types';
import { space } from '@/theme';

export default function CompleteProfile() {
  const router = useRouter();
  const toast = useToast();
  const { completeProfile, signOut } = useAuth();
  const params = useLocalSearchParams<{ email?: string; name?: string; role?: string }>();
  const phoneRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [role, setRole] = useState<Role>(
    SIGN_UP_ROLES.includes(params.role as Role) ? (params.role as Role) : 'customer'
  );
  const [name, setName] = useState(params.name ?? '');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('islamabad');
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (name.trim().length < 2) return setNameError('Please enter your full name.');
    setNameError(null);
    setError(null);
    Keyboard.dismiss();
    setSaving(true);
    try {
      const user = await completeProfile({ name: name.trim(), phone, role, city });
      toast(`Welcome, ${user.name.split(' ')[0]}! Your account is ready.`);
      goHomeAfterSignUp(router, user);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  // Leaving without finishing ends the half-done Google session.
  async function cancel() {
    await signOut().catch(() => {});
    router.canGoBack() ? router.back() : router.replace('/welcome');
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      cancel();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <AuthShell
      title="Finish setting up."
      subtitle={`Signed in with Google as ${params.email ?? ''}. A few details and you’re in.`}
      onBack={cancel}
    >
      <T variant="label" style={styles.sectionLabel}>I’m joining as</T>
      <RolePicker value={role} onChange={setRole} />

      <View style={{ gap: space.xl, marginTop: space.xxxl }}>
        <Input
          label="Full name"
          icon="person-outline"
          placeholder="e.g. Sara Ahmed"
          value={name}
          onChangeText={(v) => {
            setName(v);
            if (nameError) setNameError(null);
          }}
          error={nameError}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => phoneRef.current?.focus()}
        />
        <Input
          ref={phoneRef}
          label="Phone (optional)"
          icon="call-outline"
          placeholder="+92 300 0000000"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="done"
        />
        <CityField value={city} onChange={setCity} />
      </View>

      <FormError message={error} style={{ marginTop: space.xl }} />
      <Button title="Create my account" onPress={submit} loading={saving} style={{ marginTop: space.xxxl }} />
      <Button title="Cancel" kind="ghost" onPress={cancel} style={{ marginTop: space.sm }} />
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  sectionLabel: { marginBottom: space.md },
});
