import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { CostBreakdown, ElementList, FlowerQuantities, InfoRow, PaletteStrip, SectionCard, StatusPill } from '@/components/decor/bits';
import { Gutter, Page, Sheet, TopBar } from '@/components/layout';
import { AnimatedNumber, Rise } from '@/components/motion';
import { Avatar, Button, Card, Chip, ErrorState, FadeIn, IconButton, Img, Input, Loading, Pill, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { api } from '@/lib/api';
import { daysUntil, DecorRequest, formatDateTime, num, pkr, Plan, relativeDay, timeAgo } from '@/lib/decor';
import { colors, fonts, radius } from '@/theme';

const DECLINE_REASONS = ['Fully booked on this date', 'Outside my service area', 'Budget is too low for this plan', 'Not the style I work in'];

export default function RequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const { data, loading, error, refresh, refreshing, revalidate, setData } = useFetch<{ request: DecorRequest }>(`/decor/requests/${id}`);
  const [sheet, setSheet] = useState<'accept' | 'decline' | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useFocusEffect(
    useCallback(() => {
      revalidate();
    }, [revalidate])
  );

  const r = data?.request;
  const plan = r?.plan as Plan | undefined;
  const isDecorator = !!r && user?.id === r.decorator?.id;
  const isCustomer = !!r && user?.id === r.customer?.id;

  async function act(body: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      const res = await api<{ request: DecorRequest }>(`/decor/requests/${id}`, { method: 'PATCH', body });
      setData({ request: res.request });
      setSheet(null);
      toast(done);
    } catch (e: any) {
      if (sheet) setFormError(e.message);
      else toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function openAccept() {
    setAmount(plan ? String(Math.round(plan.estimate.total / 1000) * 1000) : '');
    setNote('');
    setFormError(null);
    setSheet('accept');
  }

  function submitQuote() {
    const n = Number(amount);
    if (!Number.isInteger(n) || n < 1000) return setFormError('Enter a quote of at least Rs 1,000 in whole rupees.');
    if (n > 20000000) return setFormError('That quote is too large. The maximum is Rs 20,000,000.');
    act({ action: 'accept', amount: n, note: note.trim() }, 'Quote sent');
  }

  function submitDecline() {
    if (reason.trim().length < 3) return setFormError('Please give the home owner a short reason.');
    Alert.alert('Decline this request?', 'The home owner will see your reason and can ask another decorator.', [
      { text: 'Go back', style: 'cancel' },
      { text: 'Decline', style: 'destructive', onPress: () => act({ action: 'decline', reason: reason.trim() }, 'Request declined') },
    ]);
  }

  function complete() {
    Alert.alert('Mark as completed?', 'Confirm the decor was delivered for this event.', [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Completed', onPress: () => act({ action: 'complete' }, 'Marked as completed') },
    ]);
  }

  function cancel() {
    Alert.alert('Cancel this request?', 'The decorator will be told you no longer need them.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel request', style: 'destructive', onPress: () => act({ action: 'cancel' }, 'Request cancelled') },
    ]);
  }

  if (loading && !data) {
    return (
      <Page>
        <TopBar title="Decor request" />
        <Gutter>
          <Loading variant="detail" />
        </Gutter>
      </Page>
    );
  }
  if (!r || !plan) {
    return (
      <Page>
        <TopBar title="Decor request" />
        <ErrorState message={error || 'This request could not be found.'} onRetry={refresh} />
      </Page>
    );
  }

  const c = r.customer;
  const e = plan.estimate;
  const eventDay = daysUntil(plan.date) <= 0;

  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <TopBar title="Decor request" />
      <Gutter>
        <FadeIn>
          <View style={styles.header}>
            <PaletteStrip colors={plan.theme.palette} height={14} />
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 14 }}>
              <T variant="eyebrow" style={{ flex: 1 }}>{plan.eventLabel} · {relativeDay(plan.date)}</T>
              <StatusPill status={r.status} customer={isCustomer} />
            </View>
            <T variant="title" style={{ marginTop: 6 }}>{plan.title}</T>
            <T variant="body" color={colors.muted} style={{ marginTop: 4 }}>{formatDateTime(plan.date)} · {plan.venueLabel}, {plan.cityName}</T>
          </View>
        </FadeIn>

        <Card style={{ marginTop: 16 }}>
          {[
            { role: 'Home owner', p: c },
            ...(user?.role === 'decorator' ? [] : [{ role: 'Decorator', p: r.decorator }]),
          ].map(({ role, p }, i) =>
            p ? (
              <View key={role} style={[styles.person, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
                <Avatar name={p.name} color={p.avatarColor} size={44} />
                <View style={{ flex: 1 }}>
                  <T variant="caption">{role}</T>
                  <T variant="bodyStrong">{p.name}</T>
                  {p.phone ? <T variant="caption">{p.phone}</T> : role === 'Home owner' && isDecorator && <T variant="caption">Contact details are shared once you send a quote.</T>}
                </View>
                {!!p.phone && <IconButton icon="call-outline" onPress={() => Linking.openURL(`tel:${p.phone}`)} />}
              </View>
            ) : null
          )}
          {!!r.message && (
            <View style={styles.message}>
              <T variant="label" color={colors.ink}>Message · {timeAgo(r.createdAt)}</T>
              <T variant="body" style={{ marginTop: 4 }}>{r.message}</T>
            </View>
          )}
        </Card>

        {r.quote && (r.status === 'accepted' || r.status === 'completed') && (
          <Rise>
            <Card style={{ marginTop: 16, backgroundColor: colors.sageSoft, borderColor: colors.sage }}>
              <T variant="caption" color={colors.text}>{isDecorator ? 'Your quote' : 'Quote'}</T>
              <AnimatedNumber value={r.quote.amount} format={pkr} style={styles.quote} />
              <T variant="caption" color={colors.text}>Budget {pkr(plan.budget)} · Planner estimate {pkr(e.total)}</T>
              {!!r.quote.note && <T variant="body" style={{ marginTop: 8 }}>{r.quote.note}</T>}
            </Card>
          </Rise>
        )}
        {r.status === 'declined' && (
          <Rise>
            <Card style={{ marginTop: 16, backgroundColor: colors.dangerSoft, borderColor: colors.dangerSoft }}>
              <T variant="label" color={colors.danger} style={{ fontFamily: fonts.semibold }}>Declined</T>
              <T variant="body" style={{ marginTop: 4 }}>{r.declineReason}</T>
            </Card>
          </Rise>
        )}

        {isDecorator && r.status === 'pending' && (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            <Button title="Decline" kind="danger" onPress={() => { setReason(''); setFormError(null); setSheet('decline'); }} style={{ flex: 1 }} />
            <Button title="Send quote" icon="pricetag-outline" onPress={openAccept} style={{ flex: 2 }} />
          </View>
        )}
        {isDecorator && r.status === 'accepted' && (
          <View style={{ marginTop: 16 }}>
            <Button title="Mark as completed" icon="checkmark-done-outline" kind="secondary" onPress={complete} disabled={!eventDay} loading={busy} />
            {!eventDay && <T variant="caption" center style={{ marginTop: 6 }}>You can mark it complete on the event day.</T>}
          </View>
        )}
        {isCustomer && (r.status === 'pending' || (r.status === 'accepted' && daysUntil(plan.date) >= 0)) && (
          <Button title="Cancel request" kind="danger" onPress={cancel} loading={busy} style={{ marginTop: 16 }} />
        )}

        <SectionCard title="Event details" icon="document-text-outline">
          <InfoRow icon="calendar-outline" label="When" value={formatDateTime(plan.date)} />
          {!!plan.venueName && <InfoRow icon="business-outline" label="Address" value={plan.venueName} />}
          <InfoRow icon="people-outline" label="Guests" value={num(plan.guests)} />
          <InfoRow icon="resize-outline" label="Area" value={`${num(plan.area)} sq ft`} />
          <InfoRow icon="wallet-outline" label="Budget" value={pkr(plan.budget)} last />
        </SectionCard>

        <SectionCard title="Theme" icon="color-palette-outline">
          <T variant="heading" style={{ fontSize: 20 }}>{plan.theme.name}</T>
          <T variant="body" style={{ marginTop: 4 }}>{plan.theme.mood}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {plan.theme.flowers.map((f) => (
              <Pill key={f.slug} label={f.name} icon={f.inSeason ? 'leaf' : 'airplane-outline'} bg={f.inSeason ? colors.sageSoft : colors.surfaceAlt} fg={f.inSeason ? colors.forest : colors.muted} />
            ))}
          </View>
        </SectionCard>

        <SectionCard title="Flowers and petals" icon="flower-outline">
          <FlowerQuantities estimate={e} />
        </SectionCard>
        <SectionCard title="Stage, entrance and decor" icon="easel-outline">
          <ElementList estimate={e} />
        </SectionCard>
        <SectionCard title="Planner estimate" icon="receipt-outline">
          <CostBreakdown estimate={e} />
        </SectionCard>
        {!!plan.notes && (
          <SectionCard title="Notes from the home owner" icon="chatbox-ellipses-outline">
            <T variant="body">{plan.notes}</T>
          </SectionCard>
        )}
        {plan.photos.length > 0 && (
          <SectionCard title="Inspiration photos" icon="images-outline">
            <View style={styles.photos}>
              {plan.photos.map((p) => (
                <Img key={p} src={p} style={styles.photo} />
              ))}
            </View>
          </SectionCard>
        )}
        {user?.role !== 'decorator' && (
          <Button title="Open the full plan" kind="ghost" iconRight="arrow-forward" onPress={() => router.push(`/decor/${plan.id}`)} style={{ marginTop: 12 }} />
        )}
      </Gutter>

      <Sheet
        visible={sheet === 'accept'}
        onClose={() => setSheet(null)}
        title="Send a quote"
        footer={<Button title="Send quote" icon="paper-plane-outline" onPress={submitQuote} loading={busy} disabled={!amount} />}
      >
        <T variant="caption" style={{ marginBottom: 12 }}>
          Planner estimate {pkr(e.total)} · budget {pkr(plan.budget)}. Accepting shares contact details with {c?.name.split(' ')[0] ?? 'the home owner'}.
        </T>
        <Input
          label="Quote amount (Rs)"
          icon="cash-outline"
          keyboardType="number-pad"
          value={amount}
          onChangeText={(t) => {
            setAmount(t.replace(/[^0-9]/g, ''));
            setFormError(null);
          }}
          maxLength={8}
        />
        {!!amount && <T variant="label" color={colors.forest} style={{ marginTop: 6, fontVariant: ['tabular-nums'] }}>{pkr(Number(amount))}</T>}
        <Input label="Note (optional)" multiline value={note} onChangeText={setNote} maxLength={500} placeholder="What’s included, advance payment, setup time…" style={{ marginTop: 14 }} />
        {!!formError && <T variant="caption" color={colors.danger} style={{ marginTop: 10 }}>{formError}</T>}
      </Sheet>

      <Sheet
        visible={sheet === 'decline'}
        onClose={() => setSheet(null)}
        title="Decline request"
        footer={<Button title="Decline request" kind="danger" onPress={submitDecline} loading={busy} disabled={reason.trim().length < 3} />}
      >
        <T variant="caption" style={{ marginBottom: 12 }}>Let {c?.name.split(' ')[0] ?? 'the home owner'} know why, so they can plan around it.</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {DECLINE_REASONS.map((x) => (
            <Chip key={x} label={x} active={reason === x} onPress={() => { setReason(x); setFormError(null); }} tone="sage" />
          ))}
        </View>
        <Input
          label="Reason"
          multiline
          value={reason}
          onChangeText={(t) => {
            setReason(t);
            setFormError(null);
          }}
          maxLength={300}
          placeholder="A short, friendly reason"
        />
        {!!formError && <T variant="caption" color={colors.danger} style={{ marginTop: 10 }}>{formError}</T>}
      </Sheet>
    </Page>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, padding: 18 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  message: { marginTop: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  photo: { width: 98, height: 98, borderRadius: 12, backgroundColor: colors.surfaceAlt },
  quote: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 38, color: colors.forest },
});
