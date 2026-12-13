import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, AnimatedNumber, presets, Rise } from '@/components/motion';
import { Button, EmptyState, ErrorState, Loading, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { api } from '@/lib/api';
import { Booking, DECLINE_REASONS, formatPKR, todayPk } from '@/lib/bookings';
import { colors, fonts, radius } from '@/theme';
import { BookingCard } from './BookingCard';
import { useRefocus } from './CustomerView';
import { Segmented } from './parts';
import { ReasonSheet } from './Sheets';

type Tab = 'requests' | 'today' | 'upcoming' | 'completed';

export function GardenerView() {
  const toast = useToast();
  const { user } = useAuth();
  const list = useFetch<{ items: Booking[]; open: Booking[] }>('/bookings');
  const [tab, setTab] = useState<Tab>('requests');
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState<Booking | null>(null);
  useRefocus(list.revalidate);

  const today = todayPk();
  const items = list.data?.items ?? [];
  const requests = [...(list.data?.open ?? []), ...items.filter((b) => b.status === 'requested')].sort((a, b) => a.startAt.localeCompare(b.startAt));
  // Today also holds earlier visits that still need starting or completing.
  const todays = items.filter((b) => (b.status === 'confirmed' || b.status === 'in_progress') && b.date <= today);
  const upcoming = items.filter((b) => b.status === 'confirmed' && b.date > today);
  const completed = items.filter((b) => b.status === 'completed').reverse();
  const earned = completed.reduce((s, b) => s + b.price.total, 0);
  const shown = { requests, today: todays, upcoming, completed }[tab];

  async function accept(b: Booking) {
    setBusy(b.id);
    try {
      await api(`/bookings/${b.id}/accept`, { method: 'POST' });
      toast(`Accepted. ${b.service.name} on ${b.when}.`);
      list.reload();
    } catch (e: any) {
      toast(e.message, 'error');
      list.reload();
    } finally {
      setBusy(null);
    }
  }

  function decline(b: Booking) {
    if (!b.open) return setDeclining(b);
    Alert.alert('Pass on this request?', 'It will be hidden from your list and stay open for other gardeners.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Pass',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/bookings/${b.id}/decline`, { method: 'POST' });
            toast('Request hidden');
            list.reload();
          } catch (e: any) {
            toast(e.message, 'error');
          }
        },
      },
    ]);
  }

  // Stable handlers for the memoised request rows: they always call the latest accept/decline.
  const actions = useRef({ accept, decline });
  actions.current = { accept, decline };
  const onAccept = useCallback((b: Booking) => actions.current.accept(b), []);
  const onDecline = useCallback((b: Booking) => actions.current.decline(b), []);

  const stats = [
    { label: 'Requests', value: requests.length, icon: 'mail-unread-outline' as const },
    { label: 'Today', value: todays.length, icon: 'today-outline' as const },
    { label: 'Completed', value: completed.length, icon: 'ribbon-outline' as const },
  ];

  return (
    <Page refreshing={list.refreshing} onRefresh={list.refresh}>
      <TopBar />
      <Gutter>
        <T variant="eyebrow">Service bookings</T>
        <T variant="display" style={{ marginTop: 6 }}>Your schedule.</T>
        <T variant="body" color={colors.muted} style={{ marginTop: 6 }}>
          {user?.professional?.availableDays?.length ? `Working ${user.professional.availableDays.join(', ')}` : 'Set your working days so home owners can book you.'}
        </T>

        <View style={styles.stats}>
          {stats.map((s) => (
            <View key={s.label} style={styles.stat}>
              <Ionicons name={s.icon} size={18} color={colors.forest} />
              <AnimatedNumber value={s.value} style={styles.statValue} accessibilityLabel={`${s.value} ${s.label}`} />
              <T variant="caption" color={colors.text}>{s.label}</T>
            </View>
          ))}
        </View>

        <Segmented
          style={{ marginTop: 20 }}
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'requests', label: 'Requests' },
            { key: 'today', label: 'Today' },
            { key: 'upcoming', label: 'Upcoming' },
            { key: 'completed', label: 'Done' },
          ]}
        />
        {tab === 'completed' && completed.length > 0 && (
          <T variant="caption" style={{ marginTop: 12 }}>
            {completed.length} visits completed · <T variant="caption" color={colors.ink} style={{ fontFamily: fonts.semibold }}>{formatPKR(earned)}</T> in bookings
          </T>
        )}

        <View style={{ marginTop: 16 }}>
          {list.loading && !list.data ? (
            <Loading variant="cards" count={2} />
          ) : list.error && !list.data ? (
            <ErrorState message={list.error} onRetry={list.refresh} />
          ) : shown.length === 0 ? (
            <EmptyState
              icon={tab === 'requests' ? 'mail-open-outline' : tab === 'completed' ? 'ribbon-outline' : 'calendar-clear-outline'}
              title={tab === 'requests' ? 'No new requests' : tab === 'today' ? 'Nothing on today' : tab === 'upcoming' ? 'No upcoming visits' : 'No completed visits yet'}
              text={tab === 'requests' ? 'New bookings from home owners in your service areas will appear here.' : 'Pull down to refresh.'}
            />
          ) : (
            // Keyed by tab: a tab switch mounts a fresh list that rises in, and skipExiting stops the
            // old tab's cards lingering as fading ghosts over it. An accepted, passed or declined
            // request still fades out and the cards below slide up into its place.
            // Rows get only stable props (no inline footer element), so the memoised cards skip
            // re-rendering on background refreshes and when another row's Accept is busy.
            <LayoutAnimationConfig key={tab} skipExiting>
              <View style={{ gap: 12 }}>
                {shown.map((b, i) => (
                  <Animated.View key={b.id} exiting={presets.exit} layout={presets.layout}>
                    <Rise index={i}>
                      {tab === 'requests' ? (
                        <RequestRow booking={b} busy={busy === b.id} onAccept={onAccept} onDecline={onDecline} />
                      ) : (
                        <BookingCard booking={b} who="customer" />
                      )}
                    </Rise>
                  </Animated.View>
                ))}
              </View>
            </LayoutAnimationConfig>
          )}
        </View>
      </Gutter>

      {declining && (
        <ReasonSheet
          visible={!!declining}
          onClose={() => setDeclining(null)}
          title="Decline request"
          intro={`Let ${declining.customer?.name.split(' ')[0] ?? 'the home owner'} know why you can’t take ${declining.service.name.toLowerCase()} on ${declining.when}.`}
          presets={DECLINE_REASONS}
          action="Decline request"
          confirmTitle="Decline this request?"
          confirmText="The home owner will be told and can book someone else."
          submit={async (reason) => {
            await api(`/bookings/${declining.id}/decline`, { method: 'POST', body: { reason } });
            setDeclining(null);
            toast('Request declined');
            list.reload();
          }}
        />
      )}
    </Page>
  );
}

// A request card with its Pass/Decline and Accept buttons. Memoised: it re-renders only when
// its booking object or its own busy flag changes.
const RequestRow = memo(function RequestRow({ booking: b, busy, onAccept, onDecline }: { booking: Booking; busy: boolean; onAccept: (b: Booking) => void; onDecline: (b: Booking) => void }) {
  return (
    <BookingCard
      booking={b}
      who="customer"
      footer={
        <View style={{ marginTop: 12 }}>
          {b.open && <T variant="caption" color={colors.text} style={{ marginBottom: 10 }}>Open to all gardeners nearby. The first to accept gets the visit.</T>}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title={b.open ? 'Pass' : 'Decline'} kind="outline" small onPress={() => onDecline(b)} style={{ flex: 1 }} />
            <Button title="Accept" icon="checkmark" small loading={busy} onPress={() => onAccept(b)} style={{ flex: 1 }} />
          </View>
        </View>
      }
    />
  );
});

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 10, marginTop: 20 },
  stat: { flex: 1, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  statValue: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.ink, marginTop: 6 },
});
