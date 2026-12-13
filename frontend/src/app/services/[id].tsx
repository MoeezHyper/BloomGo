import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { CardTitle, InfoRow, Note, PhotoGrid, PriceBreakdown, StatusPill } from '@/components/bookings/parts';
import { ReasonSheet, RescheduleSheet } from '@/components/bookings/Sheets';
import { ActivityLog, StatusTimeline } from '@/components/bookings/Timeline';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Pop, Rise } from '@/components/motion';
import { Avatar, Button, Card, ErrorState, IconButton, Loading, Pill, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { api } from '@/lib/api';
import { Booking, CANCEL_REASONS, DECLINE_REASONS, isActive, relativeDay, SIZE_LABEL } from '@/lib/bookings';
import { cityName } from '@/lib/constants';
import { colors, fonts, radius } from '@/theme';

export default function BookingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const { data, error, loading, refreshing, refresh, setData } = useFetch<{ booking: Booking }>(`/bookings/${id}`);
  const [sheet, setSheet] = useState<'cancel' | 'decline' | 'reschedule' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const b = data?.booking;
  const role = user?.role;

  const update = (booking: Booking) => setData({ booking });

  async function act(action: 'accept' | 'start' | 'complete', success: string) {
    if (!b) return;
    setBusy(action);
    try {
      const r = await api<{ booking: Booking }>(`/bookings/${b.id}/${action}`, { method: 'POST' });
      update(r.booking);
      toast(success);
    } catch (e: any) {
      toast(e.message, 'error');
      refresh();
    } finally {
      setBusy(null);
    }
  }

  function confirmAct(action: 'start' | 'complete') {
    const start = action === 'start';
    Alert.alert(start ? 'Start this visit?' : 'Mark as completed?', start ? 'The home owner will see that you’re on the job.' : 'This closes the booking. Make sure the work is done.', [
      { text: 'Not yet', style: 'cancel' },
      { text: start ? 'Start visit' : 'Complete', onPress: () => act(action, start ? 'Visit started' : 'Visit marked as completed') },
    ]);
  }

  function pass() {
    if (!b) return;
    Alert.alert('Pass on this request?', 'It will be hidden from your list and stay open for other gardeners.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Pass',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/bookings/${b.id}/decline`, { method: 'POST' });
            toast('Request hidden');
            router.back();
          } catch (e: any) {
            toast(e.message, 'error');
          }
        },
      },
    ]);
  }

  const call = (phone: string) => Linking.openURL(`tel:${phone.replace(/\s/g, '')}`).catch(() => toast('Calling isn’t available on this device.', 'error'));

  if (loading && !b) {
    return (
      <Page>
        <TopBar title="Booking" />
        <Gutter>
          <Loading variant="detail" />
        </Gutter>
      </Page>
    );
  }
  if (!b) {
    return (
      <Page>
        <TopBar title="Booking" />
        <ErrorState message={error ?? 'This booking could not be found.'} onRetry={refresh} />
      </Page>
    );
  }

  const person = role === 'gardener' ? b.customer : b.gardener;
  const showBoth = role === 'admin';
  const address = [b.address.line1, b.address.area, cityName(b.address.city)].filter(Boolean).join(', ');
  const anyAction = Object.values(b.can).some(Boolean);

  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <TopBar title={b.ref} />
      <Gutter>
        <Rise>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={styles.serviceIcon}>
              <Ionicons name={b.service.icon} size={24} color={colors.forest} />
            </View>
            <View style={{ flex: 1 }}>
              {/* Pops when an action changes the status (accept, start, complete, cancel). */}
              <Pop trigger={`${b.status}-${b.open}`} scale={1.1} style={{ alignSelf: 'flex-start' }}>
                <StatusPill status={b.status} open={b.open} />
              </Pop>
              <T variant="heading" style={{ marginTop: 6 }}>{b.service.name}</T>
            </View>
          </View>
          <View style={styles.when}>
            <Ionicons name="calendar-outline" size={20} color={colors.forest} />
            <View style={{ flex: 1 }}>
              <T style={styles.whenText}>{b.when}</T>
              <T variant="caption" color={colors.text}>
                {b.slotLabel} · about {b.service.durationHours} hours
                {isActive(b) ? <T variant="caption" color={colors.forestSoft} style={{ fontFamily: fonts.semibold }}>{` · ${relativeDay(b.date)}`}</T> : null}
              </T>
            </View>
          </View>
        </Rise>

        {b.open && role === 'gardener' && <Note text="Open request: the first gardener to accept gets this visit. The full address and phone number are shared once you accept." style={{ marginTop: 16 }} />}
        {!b.open && role === 'gardener' && b.status === 'requested' && <Note text="The full address and phone number are shared once you accept." style={{ marginTop: 16 }} />}
        {b.open && role === 'customer' && <Note text="Your request is open to gardeners nearby. The first one to accept is assigned and you’ll see their details here." style={{ marginTop: 16 }} />}

        <Rise index={1}>
          <Card style={{ marginTop: 18 }}>
            <CardTitle icon="git-commit-outline" title="Status" />
            <StatusTimeline booking={b} />
          </Card>
        </Rise>

        <Rise index={2}>
          {showBoth ? (
            <Card style={{ marginTop: 14 }} padded={false}>
              <View style={{ paddingHorizontal: 18, paddingTop: 16 }}>
                <CardTitle icon="people-outline" title="People" />
              </View>
              <View style={{ paddingHorizontal: 18, paddingBottom: 6 }}>
                <InfoRow icon="home-outline" label="Home owner" value={b.customer?.name ?? '—'} sub={b.customer?.phone || undefined} right={b.customer?.phone ? <IconButton icon="call-outline" size={38} onPress={() => call(b.customer!.phone)} /> : undefined} />
                <InfoRow icon="leaf-outline" label="Gardener" value={b.gardener?.name ?? 'Not assigned yet'} sub={b.gardener?.phone || undefined} right={b.gardener?.phone ? <IconButton icon="call-outline" size={38} onPress={() => call(b.gardener!.phone)} /> : undefined} last />
              </View>
            </Card>
          ) : (
            <Card style={{ marginTop: 14 }}>
              <CardTitle icon={role === 'gardener' ? 'home-outline' : 'leaf-outline'} title={role === 'gardener' ? 'Home owner' : 'Your gardener'} />
              {person ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Avatar name={person.name} color={person.avatarColor} size={48} />
                  <View style={{ flex: 1 }}>
                    <T variant="subheading">{person.name}</T>
                    {role === 'customer' && b.gardener ? (
                      <T variant="caption">{b.gardener.experienceYears} yrs experience{b.gardener.phone ? ` · ${b.gardener.phone}` : ''}</T>
                    ) : (
                      !!person.phone && <T variant="caption">{person.phone}</T>
                    )}
                    {role === 'customer' && b.gardener && !b.gardener.phone && isActive(b) && <T variant="caption">Phone number shared once confirmed</T>}
                  </View>
                  {!!person.phone && <IconButton icon="call-outline" onPress={() => call(person.phone)} bg={colors.sageSoft} bordered={false} color={colors.forest} />}
                </View>
              ) : (
                <T variant="body" color={colors.muted}>{role === 'customer' ? 'Any available gardener. You’ll see their name and number once someone accepts.' : 'Home owner'}</T>
              )}
            </Card>
          )}
        </Rise>

        <Rise index={3}>
          <Card style={{ marginTop: 14 }}>
            <CardTitle icon="location-outline" title="Visit address" />
            <T variant="bodyStrong">{b.address.label ? `${b.address.label} · ` : ''}{address}</T>
            {!!b.address.notes && <T variant="caption" style={{ marginTop: 4 }}>“{b.address.notes}”</T>}
          </Card>
        </Rise>

        <Rise index={4}>
          <Card style={{ marginTop: 14 }}>
            <CardTitle icon="leaf-outline" title="Garden details" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Pill label={`${SIZE_LABEL[b.size]} space`} icon="resize-outline" />
              {b.addOns.map((a) => (
                <Pill key={a} label={a} icon="add-circle-outline" bg={colors.goldSoft} fg={colors.goldText} />
              ))}
            </View>
            {!!b.notes && <T variant="body" style={{ marginTop: 12 }}>{b.notes}</T>}
            {b.photos.length > 0 && (
              <View style={{ marginTop: 14 }}>
                <T variant="label" color={colors.muted} style={{ marginBottom: 8 }}>Garden photos</T>
                <PhotoGrid photos={b.photos} />
              </View>
            )}
          </Card>
        </Rise>

        <Rise index={5}>
          <Card style={{ marginTop: 14 }}>
            <CardTitle icon="receipt-outline" title="Price" />
            <PriceBreakdown estimate={b.price} totalLabel={b.status === 'completed' ? 'Total' : 'Estimated total'} />
            <T variant="caption" style={{ marginTop: 10 }}>Paid to the gardener after the visit.</T>
          </Card>
        </Rise>

        {(anyAction || (role === 'customer' && isActive(b)) || (role === 'gardener' && b.status === 'confirmed')) && (
          <Rise index={6}>
            <Card style={{ marginTop: 14 }}>
              <CardTitle icon="options-outline" title={role === 'gardener' ? 'Your next step' : 'Manage booking'} />
              <View style={{ gap: 10 }}>
                {b.can.accept && <Button title={b.open ? 'Accept this visit' : 'Accept request'} icon="checkmark" loading={busy === 'accept'} onPress={() => act('accept', `Accepted. See you on ${b.when}.`)} />}
                {b.can.decline && <Button title={b.open ? 'Pass on this request' : 'Decline request'} kind="outline" onPress={() => (b.open ? pass() : setSheet('decline'))} />}
                {b.can.start && <Button title="Start visit" icon="play-outline" loading={busy === 'start'} onPress={() => confirmAct('start')} />}
                {b.can.complete && <Button title="Mark as completed" icon="ribbon-outline" loading={busy === 'complete'} onPress={() => confirmAct('complete')} />}
                {role === 'gardener' && b.status === 'confirmed' && !b.can.start && <Note text={`You can start this visit on ${b.when.split(',')[0]}.`} />}
                {b.can.reschedule && <Button title="Reschedule" kind="secondary" icon="swap-horizontal-outline" onPress={() => setSheet('reschedule')} />}
                {b.can.cancel && <Button title="Cancel booking" kind="danger" icon="close-circle-outline" onPress={() => setSheet('cancel')} />}
                {role === 'customer' && b.can.cancel && <Note text={b.status === 'requested' ? 'You can reschedule or cancel for free until a gardener confirms.' : 'Free cancellation and rescheduling up to 12 hours before the visit.'} />}
                {role === 'customer' && isActive(b) && !b.can.cancel && (
                  <Note text={b.status === 'in_progress' ? 'Your visit is under way.' : 'Changes close 12 hours before the visit. Please call your gardener if something comes up.'} />
                )}
              </View>
            </Card>
          </Rise>
        )}

        <Rise index={7}>
          <Card style={{ marginTop: 14 }}>
            <CardTitle icon="list-outline" title="Activity" />
            <ActivityLog history={b.history} />
          </Card>
        </Rise>

        <T variant="caption" center style={{ marginTop: 18 }}>
          Reference <T variant="caption" color={colors.text} style={{ fontFamily: fonts.semibold }}>{b.ref}</T>
        </T>
      </Gutter>

      <ReasonSheet
        visible={sheet === 'cancel'}
        onClose={() => setSheet(null)}
        title="Cancel booking"
        intro={`${b.service.name} on ${b.when}. Tell ${role === 'admin' ? 'both sides' : 'your gardener'} why you’re cancelling.`}
        presets={role === 'admin' ? ['Gardener unavailable', 'Requested by the home owner', 'Duplicate booking'] : CANCEL_REASONS}
        action="Cancel booking"
        confirmTitle="Cancel this booking?"
        confirmText={role === 'admin' ? 'The home owner and gardener will see it as cancelled.' : 'Cancelling is free until 12 hours before the visit.'}
        note={role === 'customer' ? 'Free cancellation up to 12 hours before the visit.' : undefined}
        submit={async (reason) => {
          const r = await api<{ booking: Booking }>(`/bookings/${b.id}/cancel`, { method: 'POST', body: { reason } });
          setSheet(null);
          update(r.booking);
          toast('Booking cancelled');
        }}
      />
      <ReasonSheet
        visible={sheet === 'decline'}
        onClose={() => setSheet(null)}
        title="Decline request"
        intro={`Let ${b.customer?.name.split(' ')[0] ?? 'the home owner'} know why you can’t take this visit.`}
        presets={DECLINE_REASONS}
        action="Decline request"
        confirmTitle="Decline this request?"
        confirmText="The home owner will be told and can book someone else."
        submit={async (reason) => {
          const r = await api<{ booking: Booking }>(`/bookings/${b.id}/decline`, { method: 'POST', body: { reason } });
          setSheet(null);
          update(r.booking);
          toast('Request declined');
        }}
      />
      <RescheduleSheet
        visible={sheet === 'reschedule'}
        onClose={() => setSheet(null)}
        booking={b}
        onDone={(nb) => {
          setSheet(null);
          update(nb);
          toast(`Moved to ${nb.when}`);
        }}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  serviceIcon: { width: 56, height: 56, borderRadius: 18, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  when: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18, padding: 16, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  whenText: { fontFamily: fonts.serif, fontSize: 21, lineHeight: 26, color: colors.ink },
});
