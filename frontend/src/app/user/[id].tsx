import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, Crossfade, Pop, presets, Rise } from '@/components/motion';
import { Avatar, Button, Card, Chip, ErrorState, Loading, Pill, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useWide } from '@/hooks/useWide';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { api } from '@/lib/api';
import { cityName, ROLE_META, SPACE_META, SUN_META } from '@/lib/constants';
import type { Role, User } from '@/lib/types';
import { colors, fonts, radius } from '@/theme';
import { showAlert } from '@/lib/alert';

const ROLES: Role[] = ['customer', 'gardener', 'decorator', 'admin'];

// Unfinished work on either side: assigned to a professional, or booked by a home owner (GET /admin/users/:id).
type OpenWork = { bookings: number; decorRequests: number; giftOrders: number };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
function describeWork(w?: OpenWork | null) {
  if (!w) return '';
  const parts = [
    w.bookings ? plural(w.bookings, 'garden visit', 'garden visits') : '',
    w.decorRequests ? plural(w.decorRequests, 'decor request', 'decor requests') : '',
    w.giftOrders ? plural(w.giftOrders, 'bouquet order', 'bouquet orders') : '',
  ].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? '');
}

// "a gardener", "an administrator"
const aRole = (r: Role) => {
  const label = ROLE_META[r].label.toLowerCase();
  return `${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}`;
};

function Row({ label, value, last }: { label: string; value?: string; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <T variant="label" color={colors.muted}>
        {label}
      </T>
      <T variant="bodyStrong" style={styles.rowValue}>
        {value || '—'}
      </T>
    </View>
  );
}

export default function UserDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user: me } = useAuth();
  // Desktop: the account action is a sized button, not a bar across the whole column.
  const wide = useWide();
  const toast = useToast();
  const { data, loading, error, errorStatus, refresh, setData } = useFetch<{
    user: User;
    openWork?: OpenWork;
  }>(`/admin/users/${id}`);
  const [busy, setBusy] = useState<'role' | 'status' | null>(null);
  const u = data?.user;
  const isMe = u?.id === me?.id;

  // PATCH goes through api(), which also marks /admin/* stale so the users list and stats refresh.
  async function patch(body: Partial<Pick<User, 'role' | 'status'>>, msg: string) {
    setBusy(body.status ? 'status' : 'role');
    try {
      const r = await api<{ user: User; openWork?: OpenWork }>(`/admin/users/${id}`, { method: 'PATCH', body });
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
        {
          label: 'Joined',
          value: new Date(u.createdAt).toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }),
        },
        {
          label: 'Last sign-in',
          value: u.lastLoginAt
            ? new Date(u.lastLoginAt).toLocaleString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })
            : 'Never',
        },
        { label: 'Addresses', value: String(u.addresses.length) },
        { label: 'Favourites', value: String(u.favorites.length) },
        ...(u.garden
          ? [
              {
                label: 'Garden',
                value: `${SPACE_META[u.garden.spaceType].label} · ${SUN_META[u.garden.sunlight].label}`,
              },
            ]
          : []),
        // The API keeps the professional profile when an admin moves someone back to home owner,
        // so only show it while the role actually uses it.
        ...(u.professional && (u.role === 'gardener' || u.role === 'decorator')
          ? [
              { label: 'Skills', value: u.professional.skills.join(', ') },
              {
                label: 'Service areas',
                value: u.professional.serviceAreas.map(cityName).join(', '),
              },
            ]
          : []),
      ]
    : [];

  const suspended = u?.status === 'suspended';
  const work = describeWork(data?.openWork);
  const first = u?.name.split(' ')[0] ?? '';
  const isPro = u?.role === 'gardener' || u?.role === 'decorator';
  const w = data?.openWork;
  const one = !!w && w.bookings + w.decorRequests + w.giftOrders === 1;
  // Added to the confirm text when a role change or suspension leaves unfinished work behind.
  const workWarning = work
    ? `\n\n${first} still has ${work} open. ${isPro
        ? `${one ? 'It stays' : 'They stay'} assigned to ${first} and won’t move to anyone else automatically.`
        : `${first} won’t be able to change or cancel ${one ? 'it' : 'them'} after this. As an admin, you can still cancel ${one ? 'it' : 'them'}.`}`
    : '';

  const details = (
    <Card style={[{ paddingVertical: 6 }, !wide && { marginTop: 20 }]}>
      {rows.map((r, i) => (
        <Row key={r.label} label={r.label} value={r.value} last={i === rows.length - 1} />
      ))}
    </Card>
  );

  return (
    <Page>
      <TopBar title="User details" />
      {loading && !u ? (
        <Gutter>
          <Loading variant="detail" />
        </Gutter>
      ) : !u ? (
        <ErrorState message={error ?? 'User not found.'} onRetry={refresh} status={errorStatus} thing="account" />
      ) : (
        <Gutter>
          <Rise style={{ alignItems: 'center', marginTop: 6 }}>
            <Avatar name={u.name} color={u.avatarColor} size={80} />
            <T variant="title" style={{ marginTop: 12 }} center>
              {u.name}
            </T>
            <T variant="label" color={colors.muted} center style={styles.email}>
              {u.email}
            </T>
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
                <T variant="bodyStrong" color={colors.danger}>
                  Account suspended
                </T>
                <T variant="caption" color={colors.text}>
                  {isMe ? 'You can’t change your own status.' : `${u.name.split(' ')[0]} can’t sign in until you reactivate the account.`}
                </T>
              </View>
            </Animated.View>
          )}

          {/* Desktop: details and admin actions side by side. */}
          <Animated.View layout={presets.layout} style={wide && styles.columns}>
            <Rise delay={60} style={wide && { flex: 1.15 }}>
              {details}
            </Rise>

            {!isMe && (
              <Rise delay={120} style={wide && { flex: 1 }}>
                <View style={wide && styles.actionsCard}>
                  <T variant="eyebrow" style={{ marginTop: wide ? 0 : 28 }}>
                    Admin actions
                  </T>
                  <T variant="subheading" style={{ marginTop: 6, marginBottom: 12 }}>
                    Change role
                  </T>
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
                          showAlert('Change role?', `${u.name} will become ${aRole(r)}.${workWarning}`, [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Change',
                              onPress: () => patch({ role: r }, `${u.name.split(' ')[0]} is now ${aRole(r)}`),
                            },
                          ])
                        }
                      />
                    ))}
                  </View>
                  {busy === 'role' && (
                    <T variant="caption" style={{ marginTop: 8 }}>
                      Updating role…
                    </T>
                  )}
                  {!!work && (
                    <View style={styles.workNote}>
                      <Ionicons name="briefcase-outline" size={16} color={colors.forest} style={{ marginTop: 2 }} />
                      <T variant="caption" color={colors.text} style={{ flex: 1 }}>
                        {isPro ? 'Open work assigned' : 'Still open'}: {work}.
                      </T>
                    </View>
                  )}
                  <Button
                    title={suspended ? 'Reactivate account' : 'Suspend account'}
                    kind={suspended ? 'primary' : 'danger'}
                    icon={suspended ? 'checkmark-circle-outline' : 'ban-outline'}
                    loading={busy === 'status'}
                    disabled={busy === 'role'}
                    style={[{ marginTop: wide ? 22 : 26 }, wide && { alignSelf: 'flex-start', minWidth: 240 }]}
                    onPress={() =>
                      suspended
                        ? patch({ status: 'active' }, 'Account reactivated')
                        : showAlert('Suspend account?', `${u.name} will not be able to sign in.${workWarning}`, [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Suspend',
                              style: 'destructive',
                              onPress: () => patch({ status: 'suspended' }, 'Account suspended'),
                            },
                          ])
                    }
                  />
                </View>
              </Rise>
            )}
          </Animated.View>
        </Gutter>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 12,
    gap: 16,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
  columns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 20,
    marginTop: 24,
  },
  actionsCard: {
    padding: 20,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  workNote: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.sageSoft,
  },
  // A long email has no spaces to wrap at; in the browser it would run past both edges of the page.
  email: Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as object) : {},
  rowValue: {
    fontSize: 14.5,
    lineHeight: 21,
    flexShrink: 1,
    textAlign: 'right',
    fontFamily: fonts.semibold,
  },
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
