import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, AnimatedNumber, presets, Rise } from '@/components/motion';
import { Button, EmptyState, ErrorState, Loading, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { api } from '@/lib/api';
import { acceptBlocked, Booking, DECLINE_REASONS, endedNote, formatPKR, recentlyCancelled, todayPk } from '@/lib/bookings';
import { colors, fonts, radius } from '@/theme';
import { showAlert } from '@/lib/alert';
import { BookingCard, cardExit, cardGrid } from './BookingCard';
import { CancelledNotices } from './CancelledNotices';
import { useRefocus } from './CustomerView';
import { Note, Segmented } from './parts';
import { ReasonSheet } from './Sheets';

type Tab = 'requests' | 'today' | 'upcoming' | 'past';

const EMPTY: Record<Tab, { icon: 'mail-open-outline' | 'calendar-clear-outline' | 'time-outline'; title: string; text: string }> = {
  requests: { icon: 'mail-open-outline', title: 'No new requests', text: 'New bookings from home owners in your service areas will appear here.' },
  today: { icon: 'calendar-clear-outline', title: 'Nothing on today', text: 'Visits booked for today will appear here.' },
  upcoming: { icon: 'calendar-clear-outline', title: 'No upcoming visits', text: 'Visits you accept will appear here.' },
  past: { icon: 'time-outline', title: 'No past visits yet', text: 'Finished and cancelled visits will be kept here.' },
};

export function GardenerView() {
  const toast = useToast();
  const { user } = useAuth();
  const list = useFetch<{ items: Booking[]; open: Booking[] }>('/bookings');
  const [tab, setTab] = useState<Tab>('requests');
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState<Booking | null>(null);
  const wide = useWide();
  useRefocus(list.revalidate);

  const today = todayPk();
  const items = list.data?.items ?? [];
  const requests = [...(list.data?.open ?? []), ...items.filter((b) => b.status === 'requested')].sort((a, b) => a.startAt.localeCompare(b.startAt));
  // Today also holds earlier visits that still need starting or completing.
  const todays = items.filter((b) => (b.status === 'confirmed' || b.status === 'in_progress') && b.date <= today);
  const upcoming = items.filter((b) => b.status === 'confirmed' && b.date > today);
  const past = items.filter((b) => b.status === 'completed' || b.status === 'cancelled' || b.status === 'declined').reverse();
  const completed = past.filter((b) => b.status === 'completed');
  const calledOff = recentlyCancelled(items);
  const earned = completed.reduce((s, b) => s + b.price.total, 0);
  const shown = { requests, today: todays, upcoming, past }[tab];

  async function accept(b: Booking) {
    setBusy(b.id);
    try {
      // The time on screen goes along, so a visit that was moved meanwhile isn't accepted unseen.
      const r = await api<{ booking: Booking }>(`/bookings/${b.id}/accept`, { method: 'POST', body: { date: b.date, slot: b.slot } });
      toast(`Accepted. ${r.booking.service.name} on ${r.booking.when}.`);
      list.reload();
    } catch (e: any) {
      toast(e.message, e.code === 'changed' ? 'info' : 'error');
      list.reload();
    } finally {
      setBusy(null);
    }
  }

  function decline(b: Booking) {
    if (!b.open) return setDeclining(b);
    showAlert('Pass on this request?', 'It will be hidden from your list and stay open for other gardeners.', [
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
          {user?.professional?.availableDays?.length ? `Working ${user.professional.availableDays.join(', ')}` : 'No working days set yet, so home owners can book you on any day.'}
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
            { key: 'past', label: 'Past' },
          ]}
        />
        {tab === 'past' && completed.length > 0 && (
          <T variant="caption" style={{ marginTop: 12 }}>
            {completed.length} {completed.length === 1 ? 'visit' : 'visits'} completed · <T variant="caption" color={colors.ink} style={{ fontFamily: fonts.semibold }}>{formatPKR(earned)}</T> in bookings
          </T>
        )}

        {(tab === 'today' || tab === 'upcoming') && <CancelledNotices items={calledOff} style={{ marginTop: 16 }} />}

        <View style={{ marginTop: 16 }}>
          {list.loading && !list.data ? (
            <Loading variant="cards" count={2} />
          ) : list.error && !list.data ? (
            <ErrorState message={list.error} onRetry={list.refresh} />
          ) : shown.length === 0 ? (
            <EmptyState {...EMPTY[tab]} />
          ) : (
            // Keyed by tab: a tab switch mounts a fresh list that rises in, and skipExiting stops the
            // old tab's cards lingering as fading ghosts over it. An accepted, passed or declined
            // request still fades out and the cards below slide up into its place.
            // Rows get only stable props (no inline footer element), so the memoised cards skip
            // re-rendering on background refreshes and when another row's Accept is busy.
            <LayoutAnimationConfig key={tab} skipExiting>
              <View style={wide ? cardGrid.grid : { gap: 12 }}>
                {shown.map((b, i) => (
                  <Animated.View key={b.id} exiting={cardExit} layout={presets.layout} style={wide && cardGrid.item}>
                    <Rise index={i} style={wide && { flex: 1 }}>
                      {tab === 'requests' ? (
                        <RequestRow booking={b} busy={busy === b.id} onAccept={onAccept} onDecline={onDecline} fill={wide} />
                      ) : tab === 'past' ? (
                        <PastRow booking={b} fill={wide} />
                      ) : (
                        <BookingCard booking={b} who="customer" fill={wide} />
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
const RequestRow = memo(function RequestRow({ booking: b, busy, onAccept, onDecline, fill }: { booking: Booking; busy: boolean; onAccept: (b: Booking) => void; onDecline: (b: Booking) => void; fill?: boolean }) {
  const blocked = acceptBlocked(b);
  return (
    <BookingCard
      booking={b}
      who="customer"
      fill={fill}
      footer={
        <View style={{ marginTop: 12 }}>
          {blocked ? (
            <Note text={blocked} style={{ marginBottom: 10 }} />
          ) : b.open && <T variant="caption" color={colors.text} style={{ marginBottom: 10 }}>Open to all gardeners nearby. The first to accept gets the visit.</T>}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title={b.open ? 'Pass' : 'Decline'} kind="outline" small onPress={() => onDecline(b)} style={{ flex: 1 }} />
            <Button title="Accept" icon="checkmark" small loading={busy} disabled={!!blocked} onPress={() => onAccept(b)} style={{ flex: 1 }} />
          </View>
        </View>
      }
    />
  );
});

// A finished visit. Cancelled and declined ones say who ended it and why.
const PastRow = memo(function PastRow({ booking: b, fill }: { booking: Booking; fill?: boolean }) {
  const note = endedNote(b);
  return <BookingCard booking={b} who="customer" fill={fill} footer={note ? <T variant="caption" color={colors.text} style={{ marginTop: 10 }}>{note}</T> : undefined} />;
});

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 10, marginTop: 20 },
  stat: { flex: 1, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  statValue: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.ink, marginTop: 6 },
});
