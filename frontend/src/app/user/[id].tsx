import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, Crossfade, Pop, presets, Rise } from '@/components/motion';
import { Avatar, Button, Card, Chip, ErrorState, Loading, Pill, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { api } from '@/lib/api';
import { cityName, ROLE_META, SPACE_META, SUN_META } from '@/lib/constants';
import type { Role, User } from '@/lib/types';
import { colors, fonts } from '@/theme';

const ROLES: Role[] = ['customer', 'gardener', 'decorator', 'admin'];

function Row({ label, value, last }: { label: string; value?: string; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <T variant="label" color={colors.muted}>{label}</T>
      <T variant="bodyStrong" style={styles.rowValue}>{value || '—'}</T>
    </View>
  );
}

export default function UserDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user: me } = useAuth();
  const toast = useToast();
  const { data, loading, error, refresh, setData } = useFetch<{ user: User }>(`/admin/users/${id}`);
  const [busy, setBusy] = useState<'role' | 'status' | null>(null);
  const u = data?.user;
  const isMe = u?.id === me?.id;

  // PATCH goes through api(), which also marks /admin/* stale so the users list and stats refresh.
  async function patch(body: Partial<Pick<User, 'role' | 'status'>>, msg: string) {
    setBusy(body.status ? 'status' : 'role');
    try {
      const r = await api<{ user: User }>(`/admin/users/${id}`, { method: 'PATCH', body });
      setData(r);
      toast(msg, body.status === 'suspended' ? 'info' : 'success');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  }

  const rows: { label: string; value?: string }[] = u
    ? [
        { label: 'Phone', value: u.phone },
        { label: 'City', value: cityName(u.city) },
        { label: 'Joined', value: new Date(u.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) },
        { label: 'Last sign-in', value: u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never' },
        { label: 'Addresses', value: String(u.addresses.length) },
        { label: 'Favourites', value: String(u.favorites.length) },
        ...(u.garden ? [{ label: 'Garden', value: `${SPACE_META[u.garden.spaceType].label} · ${SUN_META[u.garden.sunlight].label}` }] : []),
        ...(u.professional
          ? [
              { label: 'Skills', value: u.professional.skills.join(', ') },
              { label: 'Service areas', value: u.professional.serviceAreas.map(cityName).join(', ') },
            ]
          : []),
      ]
    : [];

  const suspended = u?.status === 'suspended';

  return (
    <Page>
      <TopBar title="User details" />
      {loading && !u ? (
        <Gutter>
          <Loading variant="detail" />
        </Gutter>
      ) : !u ? (
        <ErrorState message={error ?? 'Not found'} onRetry={refresh} />
      ) : (
        <Gutter>
          <Rise style={{ alignItems: 'center', marginTop: 6 }}>
            <Avatar name={u.name} color={u.avatarColor} size={80} />
            <T variant="title" style={{ marginTop: 12 }} center>{u.name}</T>
            <T variant="label" color={colors.muted} center>{u.email}</T>
            <Crossfade contentKey={`${u.role}|${u.status}`} style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <Pop trigger={u.role}>
                <Pill label={ROLE_META[u.role].label} icon={ROLE_META[u.role].icon} bg={ROLE_META[u.role].tint} />
              </Pop>
              <Pop trigger={u.status}>
                <Pill
                  label={suspended ? 'Suspended' : 'Active'}
                  icon={suspended ? 'ban' : 'checkmark-circle'}
                  bg={suspended ? colors.dangerSoft : colors.sageSoft}
                  fg={suspended ? colors.danger : colors.forest}
                />
              </Pop>
            </Crossfade>
          </Rise>

          {suspended && (
            <Animated.View entering={presets.enterUp} exiting={presets.exit} layout={presets.layout} style={styles.banner}>
              <Ionicons name="ban" size={20} color={colors.danger} style={{ marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong" color={colors.danger}>Account suspended</T>
                <T variant="caption" color={colors.text}>{isMe ? 'You can’t change your own status.' : `${u.name.split(' ')[0]} can’t sign in until you reactivate the account.`}</T>
              </View>
            </Animated.View>
          )}

          <Animated.View layout={presets.layout}>
            <Rise delay={60}>
              <Card style={{ marginTop: 20, paddingVertical: 6 }}>
                {rows.map((r, i) => (
                  <Row key={r.label} label={r.label} value={r.value} last={i === rows.length - 1} />
                ))}
              </Card>
            </Rise>

            {!isMe && (
              <Rise delay={120}>
                <T variant="eyebrow" style={{ marginTop: 28 }}>Admin actions</T>
                <T variant="subheading" style={{ marginTop: 6, marginBottom: 12 }}>Change role</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {ROLES.map((r) => (
                    <Chip
                      key={r}
                      label={ROLE_META[r].label}
                      icon={ROLE_META[r].icon}
                      active={u.role === r}
                      onPress={() =>
                        u.role !== r &&
                        !busy &&
                        Alert.alert('Change role?', `${u.name} will become ${ROLE_META[r].label.toLowerCase()}.`, [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Change', onPress: () => patch({ role: r }, `${u.name.split(' ')[0]} is now ${ROLE_META[r].label.toLowerCase()}`) },
                        ])
                      }
                    />
                  ))}
                </View>
                {busy === 'role' && <T variant="caption" style={{ marginTop: 8 }}>Updating role…</T>}
                <Button
                  title={suspended ? 'Reactivate account' : 'Suspend account'}
                  kind={suspended ? 'primary' : 'danger'}
                  icon={suspended ? 'checkmark-circle-outline' : 'ban-outline'}
                  loading={busy === 'status'}
                  disabled={busy === 'role'}
                  style={{ marginTop: 26 }}
                  onPress={() =>
                    suspended
                      ? patch({ status: 'active' }, 'Account reactivated')
                      : Alert.alert('Suspend account?', `${u.name} will not be able to sign in.`, [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Suspend', style: 'destructive', onPress: () => patch({ status: 'suspended' }, 'Account suspended') },
                        ])
                  }
                />
              </Rise>
            )}
          </Animated.View>
        </Gutter>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 12, gap: 16 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
  rowValue: { fontSize: 14.5, lineHeight: 21, flexShrink: 1, textAlign: 'right', fontFamily: fonts.semibold },
  banner: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(166,62,50,0.25)',
  },
});
