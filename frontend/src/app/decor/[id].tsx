import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { BudgetStatus, CostBreakdown, ElementList, FlowerQuantities, flowerTotal, InfoRow, PaletteStrip, SectionCard, StatusPill } from '@/components/decor/bits';
import { Gutter, ListRow, Page, Sheet, TopBar } from '@/components/layout';
import { Rise } from '@/components/motion';
import { Avatar, Button, Card, EmptyState, ErrorState, FadeIn, IconButton, Img, Loading, Pill, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { api, appendPhoto } from '@/lib/api';
import { prefetch } from '@/lib/cache';
import { backOr, cancelNote, callPhone, daysUntil, DecorRequest, formatDateTime, formatDay, isNotFound, num, pkr, Plan, relativeDay, sendEmail, StatusViewer, timeAgo } from '@/lib/decor';
import { colors, fonts, radius } from '@/theme';
import { showAlert } from '@/lib/alert';

const MAX_PHOTOS = 6;

export default function PlanDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  // Opened from its web address there is no history: go to the decor list instead.
  const goBack = () => backOr(router, '/decor');
  const toast = useToast();
  const { user } = useAuth();
  const wide = useWide();
  const { data, loading, error, refresh, refreshing, reload, revalidate, setData } = useFetch<{ plan: Plan; history: DecorRequest[] }>(`/decor/plans/${id}`);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      revalidate();
    }, [revalidate])
  );

  const plan = data?.plan;
  const owner = !!plan && user?.role === 'customer';
  const r = plan?.request ?? null;
  const locked = r?.status === 'accepted' || r?.status === 'completed';
  const open = r?.status === 'pending' || r?.status === 'accepted';

  async function duplicate() {
    setMenu(false);
    setBusy('duplicate');
    try {
      const res = await api<{ plan: Plan }>(`/decor/plans/${id}/duplicate`, { method: 'POST' });
      toast('Plan duplicated');
      router.push(`/decor/${res.plan.id}`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  }

  function remove() {
    setMenu(false);
    if (open) {
      toast('Cancel the decorator request before deleting this plan.', 'info');
      return;
    }
    if (data?.history.some((h) => h.status === 'completed')) {
      toast('A decorator has completed this event, so the plan is kept as a record.', 'info');
      return;
    }
    showAlert('Delete this plan?', `“${plan?.title}” and its request history will be removed.`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete');
          try {
            await api(`/decor/plans/${id}`, { method: 'DELETE' });
            toast('Plan deleted');
            backOr(router, '/decor');
          } catch (e: any) {
            toast(e.message, 'error');
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  }

  function edit() {
    setMenu(false);
    if (locked) {
      toast('A decorator has quoted on this plan. Duplicate it to try changes.', 'info');
      return;
    }
    router.push({ pathname: '/decor/plan', params: { id } });
  }

  function cancelRequest() {
    if (!r) return;
    const accepted = r.status === 'accepted';
    showAlert(accepted ? 'Cancel this booking?' : 'Cancel this request?', `${r.decorator?.name ?? 'The decorator'} will be told you no longer need them${accepted ? ' and the quote will be released' : ''}.`, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: accepted ? 'Cancel booking' : 'Cancel request',
        style: 'destructive',
        onPress: async () => {
          setBusy('cancel');
          try {
            await api(`/decor/requests/${r.id}`, { method: 'PATCH', body: { action: 'cancel' } });
            toast(accepted ? 'Booking cancelled' : 'Request cancelled');
            reload();
          } catch (e: any) {
            toast(e.message, 'error');
            // The decorator may have replied first: show where the request stands now.
            reload();
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  }

  async function addPhotos() {
    if (!plan) return;
    const room = MAX_PHOTOS - plan.photos.length;
    if (room <= 0) return toast(`A plan can hold up to ${MAX_PHOTOS} photos.`, 'info');
    let res: ImagePicker.ImagePickerResult;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return toast('Allow photo access to add inspiration pictures.', 'error');
      res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: Math.min(4, room), quality: 0.7 });
    } catch {
      // Browsers reject a file that isn't a picture here.
      return toast('Please choose JPEG, PNG or WebP photos.', 'error');
    }
    if (res.canceled || !res.assets.length) return;
    const form = new FormData();
    setBusy('photos');
    try {
      for (const [i, a] of res.assets.slice(0, Math.min(4, room)).entries()) {
        const type = a.mimeType || 'image/jpeg';
        await appendPhoto(form, 'photos', a, a.fileName || `photo-${i}.${type.split('/')[1] || 'jpg'}`);
      }
      const out = await api<{ photos: string[] }>(`/decor/plans/${id}/photos`, { method: 'POST', body: form });
      setData((d) => (d ? { ...d, plan: { ...d.plan, photos: out.photos } } : d));
      toast('Photos added');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  }

  function removePhoto(path: string) {
    showAlert('Remove this photo?', 'It will be deleted from the plan.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            const out = await api<{ photos: string[] }>(`/decor/plans/${id}/photos`, { method: 'DELETE', body: { path } });
            setData((d) => (d ? { ...d, plan: { ...d.plan, photos: out.photos } } : d));
            toast('Photo removed');
          } catch (e: any) {
            toast(e.message, 'error');
          }
        },
      },
    ]);
  }

  if (loading && !data) {
    return (
      <Page>
        <TopBar title="Decor plan" onBack={goBack} />
        <Gutter>
          <Loading variant="detail" />
        </Gutter>
      </Page>
    );
  }
  if (!plan) {
    return (
      <Page>
        <TopBar title="Decor plan" onBack={goBack} />
        {!error || isNotFound(error) ? (
          <EmptyState
            icon="document-text-outline"
            title="Plan not found"
            text="This decor plan may have been deleted, or the link is not quite right."
            action="Back to ceremony decor"
            onAction={() => router.replace('/decor')}
          />
        ) : (
          <ErrorState message={error} onRetry={refresh} />
        )}
      </Page>
    );
  }

  const e = plan.estimate;
  const customer = typeof plan.customer === 'object' ? plan.customer : null;
  const history = (data?.history ?? []).filter((h) => h.id !== r?.id);
  const viewer: StatusViewer = user?.role === 'admin' ? 'admin' : user?.role === 'decorator' ? 'decorator' : 'customer';
  // Once a decorator has quoted, that price is what the budget is measured against, not the estimate.
  const fits = locked && r?.quote ? r.quote.amount <= plan.budget : e.fitsBudget;

  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <TopBar title="Decor plan" onBack={goBack} right={owner ? <IconButton icon="ellipsis-horizontal" onPress={() => setMenu(true)} accessibilityLabel="Plan options" /> : undefined} />
      <Gutter>
        <FadeIn>
          <View style={styles.header}>
            <PaletteStrip colors={plan.theme.palette} height={16} />
            <T variant="eyebrow" style={{ marginTop: 16 }}>{plan.eventLabel} · {relativeDay(plan.date)}</T>
            <T variant="title" style={{ marginTop: 6 }}>{plan.title}</T>
            <T variant="body" color={colors.muted} style={{ marginTop: 4 }}>{formatDateTime(plan.date)}</T>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <Pill label={plan.theme.name} icon="color-palette-outline" />
              <Pill label={fits ? 'Within budget' : 'Over budget'} icon={fits ? 'checkmark-circle-outline' : 'alert-circle-outline'} bg={fits ? colors.sageSoft : colors.dangerSoft} fg={fits ? colors.forest : colors.danger} />
            </View>
          </View>
        </FadeIn>

        {user?.role !== 'customer' && customer && (
          <Card style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={customer.name} color={customer.avatarColor} size={44} />
            <View style={{ flex: 1 }}>
              <T variant="caption">Home owner</T>
              <T variant="bodyStrong">{customer.name}</T>
              {!!(customer.phone || customer.email) && <T variant="caption">{customer.phone || customer.email}</T>}
            </View>
            {customer.phone ? (
              <IconButton icon="call-outline" onPress={() => callPhone(customer.phone!, toast)} accessibilityLabel={`Call ${customer.name}`} />
            ) : customer.email ? (
              <IconButton icon="mail-outline" onPress={() => sendEmail(customer.email!, toast)} accessibilityLabel={`Email ${customer.name}`} />
            ) : null}
          </Card>
        )}

        <Rise delay={60}>
        <RequestPanel plan={plan} request={r} owner={owner} viewer={viewer} busy={busy === 'cancel'} onCancel={cancelRequest} />

        {/* Desktop: the summary and theme sit side by side instead of as two long, thin cards. */}
        <View style={wide && styles.cols}>
        <SectionCard title="Summary" icon="document-text-outline" style={wide && styles.col}>
          <InfoRow icon="calendar-outline" label="When" value={formatDateTime(plan.date)} />
          <InfoRow icon="location-outline" label="Venue" value={`${plan.venueLabel}, ${plan.cityName}`} />
          {!!plan.venueName && <InfoRow icon="business-outline" label="Address" value={plan.venueName} />}
          <InfoRow icon="people-outline" label="Guests" value={num(plan.guests)} />
          <InfoRow icon="resize-outline" label="Area" value={`${num(plan.area)} sq ft`} />
          <InfoRow icon="wallet-outline" label="Budget" value={pkr(plan.budget)} />
          <InfoRow icon="calculator-outline" label="Estimate" value={pkr(e.total)} last />
        </SectionCard>

        <SectionCard title="Theme and palette" icon="color-palette-outline" right={<Pill label={`${plan.theme.score}% fit`} />} style={wide && styles.col}>
          <T variant="heading" style={{ fontSize: 20 }}>{plan.theme.name}</T>
          <T variant="caption">{plan.theme.subtitle}</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            {plan.theme.palette.map((c) => (
              <View key={c} style={[styles.swatch, { backgroundColor: c }]} />
            ))}
          </View>
          <T variant="body" style={{ marginTop: 12 }}>{plan.theme.mood}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
            {plan.theme.flowers.map((f) => (
              <Pill key={f.slug} label={f.name} icon={f.inSeason ? 'leaf' : 'airplane-outline'} bg={f.inSeason ? colors.sageSoft : colors.surfaceAlt} fg={f.inSeason ? colors.forest : colors.muted} />
            ))}
          </View>
        </SectionCard>
        </View>

        <SectionCard title="Flowers and petals" icon="flower-outline" right={flowerTotal(e)}>
          <FlowerQuantities estimate={e} />
        </SectionCard>

        <SectionCard title="Stage, entrance and decor" icon="easel-outline">
          <ElementList estimate={e} />
        </SectionCard>

        {/* After a quote the panel above compares it with the budget, so the estimate's own meter would mislead. */}
        <SectionCard title={locked ? 'Planner estimate' : 'Cost breakdown'} icon="receipt-outline">
          <CostBreakdown estimate={e} />
          {!locked && (
            <View style={{ marginTop: 14 }}>
              <BudgetStatus estimate={e} />
            </View>
          )}
        </SectionCard>

        {!!plan.notes && (
          <SectionCard title="Notes" icon="chatbox-ellipses-outline">
            <T variant="body">{plan.notes}</T>
          </SectionCard>
        )}

        {(owner || plan.photos.length > 0) && (
          <SectionCard
            title="Inspiration photos"
            icon="images-outline"
            right={owner && plan.photos.length < MAX_PHOTOS ? busy === 'photos' ? <ActivityIndicator color={colors.forest} /> : <Button title="Add" icon="add" small kind="secondary" onPress={addPhotos} /> : undefined}
          >
            {plan.photos.length ? (
              <View style={styles.photos}>
                {plan.photos.map((p, i) => (
                  <View key={p} style={styles.photo}>
                    <Img src={p} style={StyleSheet.absoluteFill} />
                    {owner && (
                      <Tap onPress={() => removePhoto(p)} hitSlop={8} style={styles.photoX} scaleTo={0.9} accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`}>
                        <Ionicons name="close" size={14} color={colors.white} />
                      </Tap>
                    )}
                  </View>
                ))}
              </View>
            ) : (
              <T variant="caption">Add mood-board pictures for your decorator: stages, colours or arrangements you like.</T>
            )}
          </SectionCard>
        )}

        {history.length > 0 && (
          <SectionCard title="Earlier requests" icon="time-outline">
            {history.map((h, i) => (
              <View key={h.id} style={[styles.histRow, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
                <View style={{ flex: 1 }}>
                  <T variant="bodyStrong">{h.decorator?.name}</T>
                  <T variant="caption">Sent {formatDay(h.createdAt)}{h.declineReason ? ` · “${h.declineReason}”` : ''}</T>
                  {!!cancelNote(h, viewer) && <T variant="caption">{cancelNote(h, viewer)}</T>}
                </View>
                <StatusPill status={h.status} viewer={viewer} />
              </View>
            ))}
          </SectionCard>
        )}

        {owner && (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
            <Button title="Edit plan" icon="create-outline" kind="secondary" onPress={edit} style={wide ? styles.wideBtn : { flex: 1 }} disabled={locked} />
            <Button title="Duplicate" icon="copy-outline" kind="outline" onPress={duplicate} loading={busy === 'duplicate'} style={wide ? styles.wideBtn : { flex: 1 }} />
          </View>
        )}
        {owner && locked && (
          <T variant="caption" style={{ marginTop: 8 }}>A decorator has quoted on this plan, so it can’t be edited. Duplicate it to try changes.</T>
        )}
        </Rise>
      </Gutter>

      <Sheet visible={menu} onClose={() => setMenu(false)} title="Plan options">
        <Card padded={false}>
          <ListRow icon="create-outline" title="Edit plan" subtitle={locked ? 'Locked: a decorator has quoted on this plan' : 'Re-open the planner'} onPress={edit} />
          <ListRow icon="copy-outline" title="Duplicate" subtitle="Start a new plan from this one" onPress={duplicate} />
          <ListRow icon="trash-outline" title="Delete plan" danger onPress={remove} last />
        </Card>
      </Sheet>
    </Page>
  );
}

function RequestPanel({ plan, request: r, owner, viewer, busy, onCancel }: { plan: Plan; request: DecorRequest | null; owner: boolean; viewer: StatusViewer; busy: boolean; onCancel: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const wide = useWide();
  const hire = () => router.push({ pathname: '/decor/hire', params: { plan: plan.id } });
  const past = daysUntil(plan.date) < 0;
  // The likely next step is choosing a decorator: warm that list while the plan is read.
  const canHire = owner && !past && (!r || r.status === 'declined' || r.status === 'cancelled');
  useEffect(() => {
    if (canHire) prefetch('/decor/decorators', { city: plan.city });
  }, [canHire, plan.city]);
  const pastNote = <T variant="caption" style={{ marginTop: 14 }}>This event date has passed. Edit the date to request a decorator.</T>;
  if (!r) {
    if (!owner) return null;
    if (past) {
      return (
        <Card style={styles.panel}>
          <T variant="subheading">No decorator booked</T>
          {pastNote}
        </Card>
      );
    }
    return (
      <Card style={[styles.panel, { backgroundColor: colors.forest, borderColor: colors.forest }]}>
        <T variant="subheading" color={colors.onDark}>Ready to book?</T>
        <T variant="caption" color={colors.onDarkMuted} style={{ marginTop: 4 }}>Send this plan to a decorator and get a quote.</T>
        <Button title="Request a decorator" kind="light" icon="sparkles-outline" onPress={hire} style={[{ marginTop: 14 }, wide && { alignSelf: 'flex-start' }]} small />
      </Card>
    );
  }
  const d = r.decorator;
  return (
    <Card style={styles.panel}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {d && <Avatar name={d.name} color={d.avatarColor} size={44} />}
        <View style={{ flex: 1 }}>
          <T variant="caption">Decorator</T>
          <T variant="bodyStrong">{d?.name ?? 'Decorator'}</T>
          <T variant="caption">Sent {timeAgo(r.createdAt)}</T>
        </View>
        <StatusPill status={r.status} viewer={viewer} />
      </View>
      {r.status === 'pending' && (
        <T variant="caption" color={colors.text} style={{ marginTop: 12 }}>
          {viewer === 'decorator' ? 'Awaiting your reply.' : `Waiting for ${d?.name.split(' ')[0] ?? 'the decorator'} to reply with a quote.`}
        </T>
      )}
      {r.quote && (r.status === 'accepted' || r.status === 'completed') && (
        <View style={styles.quote}>
          {/* Phones: the budget note goes under the amount, so the two never run together. */}
          <View style={wide && { flexDirection: 'row', alignItems: 'flex-end' }}>
            <View style={wide && { flex: 1 }}>
              <T variant="caption">Quote</T>
              <T numberOfLines={1} style={{ fontFamily: fonts.serif, fontSize: 28, lineHeight: 36, fontVariant: ['tabular-nums'] }} color={colors.forest}>{pkr(r.quote.amount)}</T>
            </View>
            <T variant="caption" color={r.quote.amount <= plan.budget ? colors.forest : colors.danger} style={{ fontFamily: fonts.semibold }}>
              {r.quote.amount <= plan.budget ? `${pkr(plan.budget - r.quote.amount)} under budget` : `${pkr(r.quote.amount - plan.budget)} over budget`}
            </T>
          </View>
          {!!r.quote.note && <T variant="body" style={{ marginTop: 8 }}>{r.quote.note}</T>}
          {viewer !== 'decorator' && !!d && !!(d.phone || d.email) && (
            <Button
              title={`${d.phone ? 'Call' : 'Email'} ${d.name.split(' ')[0]}`}
              icon={d.phone ? 'call-outline' : 'mail-outline'}
              kind="secondary"
              small
              onPress={() => (d.phone ? callPhone(d.phone, toast) : sendEmail(d.email!, toast))}
              style={{ marginTop: 12, alignSelf: 'flex-start' }}
            />
          )}
        </View>
      )}
      {r.status === 'declined' && (
        <View style={[styles.quote, { backgroundColor: colors.dangerSoft }]}>
          <T variant="label" color={colors.danger}>Reason</T>
          <T variant="body" style={{ marginTop: 4 }}>{r.declineReason}</T>
        </View>
      )}
      {!!cancelNote(r, viewer) && (
        <T variant="caption" color={colors.text} style={{ marginTop: 12 }}>{cancelNote(r, viewer)}</T>
      )}
      {!!r.message && (
        <T variant="caption" style={{ marginTop: 12 }} numberOfLines={3}>{owner ? 'Your message' : 'Message'}: “{r.message}”</T>
      )}
      {owner && (r.status === 'pending' || (r.status === 'accepted' && !past)) && (
        <Button title={r.status === 'accepted' ? 'Cancel booking' : 'Cancel request'} kind="danger" small onPress={onCancel} loading={busy} style={{ marginTop: 14, alignSelf: 'flex-start' }} />
      )}
      {owner && (r.status === 'declined' || r.status === 'cancelled') &&
        (past ? pastNote : <Button title="Request a decorator" icon="sparkles-outline" small onPress={hire} style={{ marginTop: 14, alignSelf: 'flex-start' }} />)}
      {!owner && (
        <Button title="Open request" iconRight="arrow-forward" kind="secondary" small onPress={() => router.push(`/decor/request/${r.id}`)} style={{ marginTop: 14, alignSelf: 'flex-start' }} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, padding: 18 },
  panel: { marginTop: 16 },
  quote: { marginTop: 12, padding: 14, borderRadius: radius.md, backgroundColor: colors.sageSoft },
  swatch: { width: 48, height: 48, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)' },

  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  photo: { width: 98, height: 98, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
  photoX: { position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  cols: { flexDirection: 'row', gap: 16, alignItems: 'stretch' },
  col: { flex: 1, minWidth: 0 },
  wideBtn: { minWidth: 190, paddingHorizontal: 28 },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
});
