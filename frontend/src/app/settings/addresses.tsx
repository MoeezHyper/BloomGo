import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, presets, Rise } from '@/components/motion';
import { Button, Card, EmptyState, IconButton, Pill, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useWide } from '@/hooks/useWide';
import { useToast } from '@/context/ToastContext';
import { api } from '@/lib/api';
import { cityName } from '@/lib/constants';
import type { Address } from '@/lib/types';
import { colors, fonts } from '@/theme';
import { showAlert } from '@/lib/alert';

const LABEL_ICON: Record<string, keyof typeof Ionicons.glyphMap> = { Home: 'home-outline', Work: 'briefcase-outline', Event: 'sparkles-outline' };

export default function Addresses() {
  const router = useRouter();
  const toast = useToast();
  const { user, setUser } = useAuth();
  // Desktop: two cards per row, and a sized "Add" button instead of a bar across the column.
  const wide = useWide();
  const addresses = user?.addresses ?? [];
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const update = (list: Address[]) => user && setUser({ ...user, addresses: list });

  async function makeDefault(a: Address) {
    setBusyId(a.id);
    try {
      const r = await api<{ addresses: Address[] }>(`/profile/addresses/${a.id}`, { method: 'PUT', body: { ...a, isDefault: true } });
      update(r.addresses);
      toast(`${a.label} is now your default address`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  function remove(a: Address) {
    showAlert('Delete address?', `${a.label} — ${a.line1}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setDeletingId(a.id);
          try {
            const r = await api<{ addresses: Address[] }>(`/profile/addresses/${a.id}`, { method: 'DELETE' });
            update(r.addresses);
            toast('Address deleted');
          } catch (e: any) {
            toast(e.message, 'error');
          } finally {
            setDeletingId(null);
          }
        },
      },
    ]);
  }

  return (
    <Page>
      <TopBar title="Saved addresses" />
      <Gutter>
        <T variant="body" color={colors.muted} style={{ marginBottom: 18 }}>
          Where gardeners, decorators and deliveries should come. Your default is used automatically.
        </T>
        {addresses.length === 0 ? (
          <EmptyState
            icon="location-outline"
            title="No addresses yet"
            text="Add your home, office or an event venue so bookings and deliveries know where to go."
            action="Add an address"
            onAction={() => router.push('/settings/address-form')}
          />
        ) : (
          <View style={wide ? styles.grid : { gap: 12 }}>
            {addresses.map((a, i) => (
              // Outer view animates removal and lets the cards below glide up; Rise handles the entrance.
              <Animated.View key={a.id} exiting={presets.exit} layout={presets.layout} style={wide && styles.gridItem}>
                <Rise index={i} style={wide && { flex: 1 }}>
                  <Card style={[styles.card, wide && { flex: 1 }, a.isDefault && styles.cardDefault, deletingId === a.id && { opacity: 0.55 }]}>
                    <View style={styles.icon}>
                      <Ionicons name={LABEL_ICON[a.label] ?? 'location-outline'} size={20} color={colors.forest} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 }}>
                        <T variant="subheading">{a.label}</T>
                        {a.isDefault && (
                          <Animated.View entering={presets.enter}>
                            <Pill label="Default" icon="checkmark" bg={colors.sage} />
                          </Animated.View>
                        )}
                      </View>
                      <T variant="body" color={colors.ink} style={{ marginTop: 2 }}>{a.line1}</T>
                      <T variant="caption">{[a.area, cityName(a.city)].filter(Boolean).join(', ')}</T>
                      {!!a.notes && <T variant="caption" style={{ marginTop: 4, fontStyle: 'italic' }}>“{a.notes}”</T>}
                      {!a.isDefault && (
                        <Pressable
                          onPress={() => makeDefault(a)}
                          disabled={busyId !== null}
                          hitSlop={{ top: 8, bottom: 8, left: 4, right: 12 }}
                          style={({ pressed }) => [styles.defaultLink, pressed && { opacity: 0.85 }]}
                          accessibilityRole="button"
                          accessibilityLabel={`Set ${a.label} as default address`}
                        >
                          {busyId === a.id ? (
                            <ActivityIndicator size="small" color={colors.forest} />
                          ) : (
                            <Ionicons name="checkmark-circle-outline" size={17} color={colors.forest} />
                          )}
                          <T style={styles.defaultLinkText} color={colors.forest}>Set as default</T>
                        </Pressable>
                      )}
                    </View>
                    <View style={{ gap: 8 }}>
                      <IconButton
                        icon="create-outline"
                        size={36}
                        accessibilityLabel={`Edit ${a.label} address`}
                        onPress={() => router.push({ pathname: '/settings/address-form', params: { id: a.id } })}
                      />
                      <IconButton icon="trash-outline" size={36} color={colors.danger} accessibilityLabel={`Delete ${a.label} address`} onPress={() => deletingId === null && remove(a)} />
                    </View>
                  </Card>
                </Rise>
              </Animated.View>
            ))}
          </View>
        )}
        {addresses.length > 0 && (
          <Animated.View layout={presets.layout}>
            <Button
              title="Add new address"
              icon="add"
              kind="outline"
              onPress={() => router.push('/settings/address-form')}
              style={[{ marginTop: 20 }, wide && { alignSelf: 'flex-start', minWidth: 220 }]}
            />
          </Animated.View>
        )}
      </Gutter>
    </Page>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 14, paddingVertical: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  // Wide layout only exists in the browser, where CSS calc() is available.
  gridItem: { width: 'calc(50% - 8px)' as unknown as number },
  cardDefault: { borderColor: colors.forest, borderWidth: 1.5 },
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  // Inline text action: no fixed button height, so the card ends right after it.
  defaultLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 8, paddingVertical: 2 },
  defaultLinkText: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18 },
});
