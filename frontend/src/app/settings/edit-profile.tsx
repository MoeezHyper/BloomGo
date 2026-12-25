import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ComponentRef, useRef, useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import { FormError } from '@/components/auth/parts';
import { Gutter, Page, TopBar } from '@/components/layout';
import { CityField } from '@/components/pickers';
import { Pop } from '@/components/motion';
import { SettingsCard, useActionStyle } from '@/components/settings/SettingsCard';
import { Avatar, Button, Input, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useWide } from '@/hooks/useWide';
import { api } from '@/lib/api';
import { PHONE_ERROR, phoneOk } from '@/lib/constants';
import type { User } from '@/lib/types';
import { colors, space } from '@/theme';

const AVATAR_COLORS = ['#F8DCD6', '#DDE8DA', '#F3E6C8', '#E4DDF0', '#D8E7EE', '#F1D9C6'];
// Server limits (backend/src/routes/profile.js).
const MAX = { name: 80, phone: 30 };

export default function EditProfile() {
  const router = useRouter();
  const toast = useToast();
  const wide = useWide();
  const actionStyle = useActionStyle();
  const { user, setUser } = useAuth();
  const phoneRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [city, setCity] = useState(user?.city ?? 'islamabad');
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor ?? AVATAR_COLORS[0]!);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (saving) return;
    const badName = name.trim().length < 2;
    // An older number that hasn't been touched never blocks saving the rest.
    const badPhone = phone.trim() !== (user?.phone ?? '') && !phoneOk(phone);
    setNameError(badName ? 'Please enter your full name.' : null);
    setPhoneError(badPhone ? PHONE_ERROR : null);
    if (badName || badPhone) return;
    setSaving(true);
    setError(null);
    try {
      const r = await api<{ user: User }>('/profile', { method: 'PATCH', body: { name: name.trim(), phone: phone.trim(), city, avatarColor } });
      setUser(r.user);
      toast('Profile updated');
      // Opened directly (reload or deep link on web) there is no screen to go back to, so go home.
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  const avatar = (
    <View style={[styles.avatarBlock, wide && styles.avatarBlockWide]}>
      <Pop trigger={avatarColor} scale={1.08}>
        <Avatar name={name.trim() || user?.name || 'U'} color={avatarColor} size={wide ? 104 : 88} />
      </Pop>
      <T variant="caption" style={{ marginTop: 12 }}>Avatar colour</T>
      <View style={[styles.swatches, wide && styles.swatchesWide]} accessibilityRole="radiogroup" accessibilityLabel="Avatar colour">
        {AVATAR_COLORS.map((c, i) => {
          const on = avatarColor === c;
          return (
            <Tap
              key={c}
              onPress={() => setAvatarColor(c)}
              scaleTo={0.88}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              aria-checked={Platform.OS === 'web' ? on : undefined}
              accessibilityLabel={`Avatar colour ${i + 1}`}
              style={[styles.swatch, { backgroundColor: c, borderWidth: on ? 2.5 : 1, borderColor: on ? colors.forest : colors.lineStrong }]}
            >
              {on && <Ionicons name="checkmark" size={17} color={colors.forest} />}
            </Tap>
          );
        })}
      </View>
    </View>
  );

  const fields = (
    <View style={{ gap: 16, flex: wide ? 1 : undefined }}>
      <Input
        label="Full name"
        icon="person-outline"
        value={name}
        onChangeText={(v) => {
          setName(v);
          if (nameError) setNameError(null);
        }}
        error={nameError}
        maxLength={MAX.name}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => phoneRef.current?.focus()}
      />
      <View>
        <Input
          label="Email"
          icon="mail-outline"
          value={user?.email}
          editable={false}
          inputStyle={{ backgroundColor: colors.surfaceAlt, borderColor: colors.line }}
          right={<Ionicons name="lock-closed-outline" size={17} color={colors.muted} />}
          accessibilityHint="Your sign-in email can't be changed"
        />
        <T variant="caption" style={{ marginTop: 6 }}>Your sign-in email can’t be changed.</T>
      </View>
      <Input
        ref={phoneRef}
        label="Phone"
        icon="call-outline"
        value={phone}
        onChangeText={(v) => {
          setPhone(v);
          if (phoneError) setPhoneError(null);
        }}
        error={phoneError}
        maxLength={MAX.phone}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        placeholder="+92 300 0000000"
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <CityField value={city} onChange={setCity} />
    </View>
  );

  return (
    <Page keyboard>
      <TopBar title="Personal details" />
      <Gutter>
        <SettingsCard
          style={{ marginTop: wide ? space.sm : 0 }}
          footer={
            <>
              <FormError message={error} style={wide ? { flex: 1 } : { marginBottom: space.lg }} />
              <Button title="Save changes" onPress={save} loading={saving} style={actionStyle} />
            </>
          }
        >
          <View style={wide ? styles.rowWide : undefined}>
            {avatar}
            {fields}
          </View>
        </SettingsCard>
      </Gutter>
    </Page>
  );
}

const styles = StyleSheet.create({
  avatarBlock: { alignItems: 'center', marginTop: 10, marginBottom: 28 },
  avatarBlockWide: { width: 200, marginTop: 28, marginBottom: 0 },
  rowWide: { flexDirection: 'row', gap: space.xxxl, alignItems: 'flex-start' },
  swatches: { flexDirection: 'row', gap: 10, marginTop: 8 },
  swatchesWide: { flexWrap: 'wrap', justifyContent: 'center', width: 140 },
  swatch: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
