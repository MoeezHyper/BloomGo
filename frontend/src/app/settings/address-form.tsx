import { useLocalSearchParams, useRouter } from 'expo-router';
import { ComponentRef, useRef, useState } from 'react';
import { Switch, TextInput, View } from 'react-native';
import { FormError } from '@/components/auth/parts';
import { Gutter, Page, TopBar } from '@/components/layout';
import { CityField } from '@/components/pickers';
import { CharCount, SettingsCard, useActionStyle } from '@/components/settings/SettingsCard';
import { Button, Chip, Input, NotFoundState, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useWide } from '@/hooks/useWide';
import { api } from '@/lib/api';
import type { Address } from '@/lib/types';
import { colors, space } from '@/theme';

// The web switch ignores thumbColor when on and uses its own teal; match the app's green.
const WEB_THUMB = { activeThumbColor: colors.forest } as object;

const LABELS = ['Home', 'Work', 'Event', 'Other'];
// Server limits (backend/src/routes/profile.js cleanAddress).
const MAX = { line1: 160, area: 80, notes: 200 };

export default function AddressForm() {
  const router = useRouter();
  const toast = useToast();
  const wide = useWide();
  const actionStyle = useActionStyle();
  const { user, setUser } = useAuth();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = user?.addresses.find((a) => a.id === id);
  const areaRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [form, setForm] = useState({
    label: existing?.label ?? 'Home',
    line1: existing?.line1 ?? '',
    area: existing?.area ?? '',
    city: existing?.city ?? user?.city ?? 'islamabad',
    notes: existing?.notes ?? '',
    isDefault: existing?.isDefault ?? (user?.addresses.length ?? 0) === 0,
  });
  const [saving, setSaving] = useState(false);
  const [lineError, setLineError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const backToList = () => (router.canGoBack() ? router.back() : router.replace('/settings/addresses'));

  async function save() {
    if (saving) return;
    if (form.line1.trim().length < 3) return setLineError('Please enter the street address.');
    setSaving(true);
    setError(null);
    try {
      const body = { ...form, line1: form.line1.trim(), area: form.area.trim(), notes: form.notes.trim() };
      const r = await api<{ addresses: Address[] }>(existing ? `/profile/addresses/${existing.id}` : '/profile/addresses', { method: existing ? 'PUT' : 'POST', body });
      if (user) setUser({ ...user, addresses: r.addresses });
      toast(existing ? 'Address updated' : 'Address added');
      // Opened directly (reload or deep link on web) there is no screen to go back to.
      backToList();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  // An edit link for an address that was deleted (or a mistyped link): don't quietly turn it
  // into a new-address form.
  if (id && !existing) {
    return (
      <Page>
        <TopBar title="Edit address" />
        <NotFoundState title="This address doesn’t exist" text="It may have been deleted. Your saved addresses are still in Settings." action="View saved addresses" onAction={backToList} />
      </Page>
    );
  }

  return (
    <Page keyboard>
      <TopBar title={existing ? 'Edit address' : 'New address'} />
      <Gutter>
        <SettingsCard
          footer={
            <>
              <FormError message={error} style={wide ? { flex: 1 } : { marginBottom: space.lg }} />
              <Button title={existing ? 'Save address' : 'Add address'} onPress={save} loading={saving} style={actionStyle} />
            </>
          }
        >
          <T variant="label" style={{ marginBottom: 10 }}>Label</T>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }} accessibilityRole="radiogroup" accessibilityLabel="Address label">
            {LABELS.map((l) => (
              <Chip key={l} label={l} active={form.label === l} onPress={() => set('label', l)} />
            ))}
          </View>
          <View style={{ gap: 16, marginTop: 20 }}>
            <Input
              label="Street address"
              icon="home-outline"
              placeholder="House 12, Street 4"
              value={form.line1}
              onChangeText={(v) => {
                set('line1', v);
                if (lineError) setLineError(null);
              }}
              error={lineError}
              maxLength={MAX.line1}
              autoComplete="street-address"
              textContentType="fullStreetAddress"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => areaRef.current?.focus()}
            />
            <View style={wide ? { flexDirection: 'row', gap: 16 } : { gap: 16 }}>
              <Input
                ref={areaRef}
                label="Area / sector"
                icon="map-outline"
                placeholder="e.g. Gulberg III"
                value={form.area}
                onChangeText={(v) => set('area', v)}
                maxLength={MAX.area}
                returnKeyType="done"
                onSubmitEditing={save}
                style={wide ? { flex: 1 } : undefined}
              />
              <View style={wide ? { flex: 1 } : undefined}>
                <CityField value={form.city} onChange={(v) => set('city', v)} />
              </View>
            </View>
            <View>
              <Input
                label="Notes for visitors (optional)"
                icon="chatbox-outline"
                placeholder="Gate code, landmark, parking…"
                value={form.notes}
                onChangeText={(v) => set('notes', v)}
                maxLength={MAX.notes}
                multiline
              />
              {form.notes.length > 0 && <CharCount value={form.notes} max={MAX.notes} />}
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 20, padding: 16, backgroundColor: wide ? colors.bg : colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.line }}>
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">Use as default</T>
              <T variant="caption">
                {existing?.isDefault ? 'This is your default. Make another address the default to change it.' : 'Pre-selected for bookings and deliveries'}
              </T>
            </View>
            {/* The default can only move to another address (there is always one), not be switched off. */}
            <Switch value={form.isDefault} disabled={!!existing?.isDefault} onValueChange={(v) => set('isDefault', v)} trackColor={{ true: colors.forestSoft, false: colors.lineStrong }} thumbColor={form.isDefault ? colors.forest : colors.white} {...WEB_THUMB} accessibilityLabel="Use as default address" />
          </View>
        </SettingsCard>
      </Gutter>
    </Page>
  );
}
