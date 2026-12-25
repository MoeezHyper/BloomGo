import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ReactNode, useCallback, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BouquetPreview } from '@/components/gifts/BouquetPreview';
import { CardPreview, DateStrip, PriceBreakdown, StatusPill, StatusTimeline, WindowPicker } from '@/components/gifts/parts';
import { Gutter, Page, Sheet, TopBar } from '@/components/layout';
import { Rise } from '@/components/motion';
import { Button, Card, ErrorState, FadeIn, IconButton, Loading, NotFoundState, T } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { api } from '@/lib/api';
import { COLOR_SWATCH } from '@/lib/constants';
import { capitalise, formatDateTime, formatDay, GiftOrder, lineLabel, STATUS_META, useGiftCatalog, WindowKey } from '@/lib/gifts';
import { colors, fonts, radius } from '@/theme';
import { showAlert } from '@/lib/alert';

export default function GiftOrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const wide = useWide();
  const { catalog } = useGiftCatalog();
  const { data, loading, error, errorStatus, refreshing, refresh, reload, revalidate, setData } = useFetch<{ order: GiftOrder }>(`/gifts/orders/${id}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [slot, setSlot] = useState<{ date: string; window: WindowKey | null }>({ date: '', window: null });
  const [designSaved, setDesignSaved] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);

  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      revalidate();
    }, [revalidate])
  );

  const o = data?.order;
  if (!o) {
    return (
      <Page>
        <TopBar title="Order" />
        {error && !loading ? (
          errorStatus === 404 ? (
            <NotFoundState
              title="We couldn’t find this order"
              text="It may belong to another account, or the link is out of date."
              action={user?.role === 'customer' ? 'See my orders' : 'Back to orders'}
              onAction={() => router.replace(user?.role === 'customer' ? '/gifts/orders' : '/gifts')}
            />
          ) : (
            <ErrorState message={error} status={errorStatus} onRetry={refresh} />
          )
        ) : (
          <Gutter>
            <Loading variant="detail" />
          </Gutter>
        )}
      </Page>
    );
  }

  const isCustomer = user?.role === 'customer';
  const opt = (list: { key: string; name: string }[] | undefined, key: string) => list?.find((x) => x.key === key)?.name ?? capitalise(key);

  async function run(key: string, fn: () => Promise<{ order: GiftOrder }>, success: string) {
    setBusy(key);
    try {
      const r = await fn();
      setData(r);
      toast(success);
    } catch (e: any) {
      toast(e.message, 'error');
      reload();
    } finally {
      setBusy(null);
    }
  }

  function cancel() {
    showAlert('Cancel this order?', isCustomer ? 'The florist will be told straight away. This can’t be undone.' : `Cancel ${o!.code} for ${o!.customer?.name}? The customer will see it as cancelled.`, [
      { text: 'Keep order', style: 'cancel' },
      {
        text: 'Cancel order',
        style: 'destructive',
        onPress: () => run('cancel', () => api(`/gifts/orders/${o!.id}/cancel`, { method: 'POST', body: { reason: isCustomer ? 'Cancelled by the customer' : 'Cancelled by the admin' } }), 'Order cancelled'),
      },
    ]);
  }

  function advance() {
    const next = o!.can.advance!;
    const go = () => run('advance', () => api(`/gifts/orders/${o!.id}/status`, { method: 'POST', body: { status: next } }), `Marked as ${STATUS_META[next].label.toLowerCase()}`);
    if (next === 'delivered') {
      showAlert('Mark as delivered?', `Confirm that ${o!.recipient.name} has received the bouquet.`, [
        { text: 'Not yet', style: 'cancel' },
        { text: 'Delivered', onPress: go },
      ]);
    } else go();
  }

  function openReschedule() {
    const passed = !!schedule && o!.delivery.date < schedule.earliest;
    setSlot(passed ? { date: schedule!.earliest, window: null } : { date: o!.delivery.date, window: o!.delivery.window });
    setSlotError(null);
    setMoving(true);
  }

  async function saveSlot() {
    if (!slot.window) return setSlotError('Choose a delivery window.');
    setBusy('slot');
    setSlotError(null);
    try {
      const r = await api<{ order: GiftOrder }>(`/gifts/orders/${o!.id}/schedule`, { method: 'PATCH', body: { date: slot.date, window: slot.window } });
      setData(r);
      setMoving(false);
      toast(`Delivery moved to ${formatDay(r.order.delivery.date)}`);
    } catch (e: any) {
      setSlotError(e.message);
      reload();
    } finally {
      setBusy(null);
    }
  }

  async function saveDesign() {
    setBusy('save');
    try {
      const r = await api<{ existing?: boolean }>('/gifts/designs', { method: 'POST', body: { name: o!.title.slice(0, 40), design: o!.design } });
      setDesignSaved(true);
      toast(r.existing ? 'This bouquet is already in your designs' : `Saved “${o!.title}” to your designs`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  }

  const call = (phone: string) => Linking.openURL(`tel:${phone.replace(/\s/g, '')}`).catch(() => toast('Calling isn’t available on this device.', 'error'));

  const schedule = catalog?.schedule;
  const sameSlot = slot.date === o.delivery.date && slot.window === o.delivery.window;
  const final = o.status === 'delivered' || o.status === 'cancelled';

  const art = (
    <FadeIn>
      <View style={styles.art}>
        <BouquetPreview design={o.design} width={wide ? 260 : Math.min(width - 100, 300)} card={o.card?.style ?? null} />
      </View>
    </FadeIn>
  );

  const notes = (
    <>
        {o.status === 'cancelled' && !!o.cancelReason && (
          <Note icon="close-circle-outline" tone={colors.danger} bg={colors.dangerSoft} text={isCustomer && o.cancelReason === 'Cancelled by the customer' ? 'You cancelled this order.' : o.cancelReason} />
        )}
        {o.overdue && !isCustomer && <Note icon="alert-circle-outline" tone={colors.danger} bg={colors.dangerSoft} text={`Overdue: this was due on ${o.delivery.label}. Agree a new time with the customer.`} />}
        {o.surprise && !final && <Note icon="sparkles-outline" tone={colors.terracotta} bg={colors.blush} textColor={colors.text} text="Surprise delivery: the florist won’t call the recipient." />}

    </>
  );

  const actions = (
    <>
        {/* Actions */}
        {isCustomer ? (
          <View style={{ gap: 10 }}>
            {(o.can.reschedule || o.can.editCard) && (
              // The desktop side column is narrow, so its buttons stack.
              <View style={[{ flexDirection: wide ? 'column' : 'row', gap: 10 }, !wide && WEB_WRAP]}>
                {o.can.reschedule && <Button title="Change delivery" icon="calendar-outline" kind="secondary" small onPress={openReschedule} style={wide ? null : [{ flex: 1 }, WEB_MIN]} />}
                {o.can.editCard && <Button title={o.card ? 'Edit card' : 'Add a card'} icon="mail-outline" kind="secondary" small onPress={() => router.push({ pathname: '/gifts/edit-card', params: { id: o.id } })} style={wide ? null : [{ flex: 1 }, WEB_MIN]} />}
              </View>
            )}
            {o.can.lockNote && <T variant="caption" color={colors.text}>{o.can.lockNote}</T>}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Order again" icon="refresh" kind="outline" small onPress={() => router.push({ pathname: '/gifts/builder', params: { order: o.id } })} style={{ flex: 1 }} />
              <Button title={designSaved ? 'Saved' : 'Save design'} icon={designSaved ? 'bookmark' : 'bookmark-outline'} kind="outline" small disabled={designSaved} loading={busy === 'save'} onPress={saveDesign} style={{ flex: 1 }} />
            </View>
            {o.can.cancel && <Button title="Cancel order" icon="close-circle-outline" kind="danger" small loading={busy === 'cancel'} onPress={cancel} />}
          </View>
        ) : (
          (o.can.advance || o.can.cancel) && (
            <View style={{ gap: 10 }}>
              {o.can.advance && (
                <Button
                  title={STATUS_META[o.can.advance].action ?? 'Next step'}
                  icon={STATUS_META[o.can.advance].icon}
                  loading={busy === 'advance'}
                  disabled={!!o.can.advanceNote}
                  onPress={advance}
                />
              )}
              {o.can.advanceNote && <T variant="caption" color={colors.text} center>{o.can.advanceNote}</T>}
              {o.can.cancel && <Button title="Cancel order" icon="close-circle-outline" kind="danger" small loading={busy === 'cancel'} onPress={cancel} />}
            </View>
          )
        )}

    </>
  );

  const details = (
    <>
      <Block title="Status">
        <StatusTimeline order={o} />
      </Block>

      <Block title="Delivery">
        <Row icon="calendar-outline" label={formatDay(o.delivery.date)} text={o.delivery.windowLabel} />
        <Row icon="person-outline" label={o.recipient.name} text={o.recipient.phone} onCall={isCustomer || !o.surprise ? () => call(o.recipient.phone) : undefined} />
        <Row icon="location-outline" label={`${o.address.line1}, ${o.address.area}`} text={o.address.cityName + (o.address.notes ? ` · ${o.address.notes}` : '')} last />
      </Block>

      <Block title="Greeting card">
        {o.card ? <CardPreview card={o.card} /> : <T variant="caption">No card with this bouquet.</T>}
      </Block>

      <Block title="What’s inside">
        {o.design.lines.map((l) => (
          <View key={`${l.flower}${l.color}`} style={styles.inside}>
            <View style={[styles.swatch, { backgroundColor: COLOR_SWATCH[l.color] ?? colors.blush }]} />
            <T variant="body" style={{ flex: 1 }}>{capitalise(lineLabel(l, catalog))}</T>
          </View>
        ))}
        {o.design.greenery.map((g) => (
          <View key={g} style={styles.inside}>
            <Ionicons name="leaf-outline" size={15} color={colors.forestSoft} style={{ width: 16 }} />
            <T variant="body" style={{ flex: 1 }}>{opt(catalog?.greenery, g)}</T>
          </View>
        ))}
        {o.addOns.map((k) => (
          <View key={k} style={styles.inside}>
            <Ionicons name="gift-outline" size={15} color={colors.terracotta} style={{ width: 16 }} />
            <T variant="body" style={{ flex: 1 }}>{opt(catalog?.addOns, k)}</T>
          </View>
        ))}
        <T variant="caption" style={{ marginTop: 8 }}>
          {opt(catalog?.sizes, o.design.size)} size · {opt(catalog?.wrappings, o.design.wrapping)} · {opt(catalog?.ribbons, o.design.ribbon)} ribbon
        </T>
      </Block>

      <Block title="Payment">
        <PriceBreakdown quote={o.price} />
        {(o.status === 'placed' || o.status === 'preparing') && (
          <T variant="caption" style={{ marginTop: 10 }}>
            {isCustomer ? 'Pay the florist when they confirm your order by phone.' : user?.role === 'admin' ? 'The florist collects payment when they confirm by phone.' : 'Collect payment from the customer when you confirm by phone.'}
          </T>
        )}
      </Block>

      <Block title={isCustomer ? 'Your florist' : 'People'}>
        {!isCustomer && o.customer && <Row icon="home-outline" label={`${o.customer.name} (home owner)`} text={o.customer.phone || 'No phone on file'} onCall={o.customer.phone ? () => call(o.customer!.phone) : undefined} />}
        {(isCustomer || user?.role === 'admin') &&
          (o.florist ? (
            <Row icon="sparkles-outline" label={isCustomer ? o.florist.name : `${o.florist.name} (florist)`} text={o.florist.phone || 'Phone shared on confirmation'} onCall={o.florist.phone ? () => call(o.florist!.phone) : undefined} last />
          ) : (
            <Row icon="sparkles-outline" label={final ? 'No florist was assigned' : 'Florist not assigned yet'} text={final ? undefined : isCustomer ? 'We’ll call you once a florist can take it.' : `No florist has picked this up in ${o.address.cityName}.`} last />
          ))}
        {user?.role === 'decorator' && <Row icon="sparkles-outline" label={FLORIST_LABEL[o.status]} text={o.florist ? 'Assigned to you' : o.status === 'placed' ? 'Starting it assigns it to you' : 'Not assigned'} last />}
      </Block>
      <T variant="caption" center>Placed {formatDateTime(o.createdAt)}</T>
    </>
  );

  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <TopBar title={o.code} />
      <Gutter style={{ gap: 16 }}>
        <View>
          <StatusPill status={o.status} />
          <T variant="title" style={{ marginTop: 10 }}>{o.title}</T>
          <T variant="body" color={colors.muted}>
            For {o.recipient.name} · {o.delivery.label}, {o.delivery.windowLabel.split(',')[0].toLowerCase()}
          </T>
        </View>

        {wide ? (
          // Desktop: the bouquet and what can be done with the order beside the details.
          <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
            <View style={[{ width: 320, gap: 14 }, STICKY]}>
              {art}
              {notes}
              {actions}
            </View>
            <Rise delay={60} style={{ flex: 1, gap: 16, minWidth: 0 }}>
              {details}
            </Rise>
          </View>
        ) : (
          <>
            {art}
            <Rise delay={60} style={{ gap: 16 }}>
              {notes}
              {actions}
              {details}
            </Rise>
          </>
        )}
      </Gutter>

      <Sheet
        visible={moving}
        onClose={() => setMoving(false)}
        title="Change delivery"
        footer={<Button title={sameSlot ? 'Choose a new day or time' : 'Save new time'} loading={busy === 'slot'} disabled={!slot.window || sameSlot} onPress={saveSlot} />}
      >
        {schedule && catalog && slot.date ? (
          <View style={{ gap: 12 }}>
            <DateStrip schedule={schedule} value={slot.date} onChange={(d) => setSlot((s) => ({ date: d, window: d === schedule.today && s.window && !schedule.todayWindows.includes(s.window) ? null : s.window }))} />
            <WindowPicker windows={catalog.windows} schedule={schedule} date={slot.date} value={slot.window} onChange={(w) => setSlot((s) => ({ ...s, window: w }))} />
            <T variant="caption">Currently {o.delivery.label}, {o.delivery.windowLabel}. Changes are possible until the day before delivery.</T>
            {slotError && <T variant="caption" color={colors.danger}>{slotError}</T>}
          </View>
        ) : (
          <Loading />
        )}
      </Sheet>
    </Page>
  );
}

// Phone-width browsers clip “Change delivery” when it shares a row; there the two buttons stack.
const WEB_WRAP = Platform.OS === 'web' ? ({ flexWrap: 'wrap' } as const) : null;
const WEB_MIN = Platform.OS === 'web' ? { minWidth: 180 } : null;
// The desktop side column stays in view while the details scroll (web only).
const STICKY = Platform.OS === 'web' ? ({ position: 'sticky', top: 24 } as object) : null;

const FLORIST_LABEL: Record<GiftOrder['status'], string> = {
  placed: 'Ready for you to start',
  preparing: 'You are preparing this order',
  out_for_delivery: 'You are delivering this order',
  delivered: 'You delivered this order',
  cancelled: 'This order was cancelled',
};

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <T variant="eyebrow" style={{ marginBottom: 12 }}>{title}</T>
      {children}
    </Card>
  );
}

function Row({ icon, label, text, last, onCall }: { icon: keyof typeof Ionicons.glyphMap; label: string; text?: string; last?: boolean; onCall?: () => void }) {
  return (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={17} color={colors.forest} />
      </View>
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong">{label}</T>
        {!!text && <T variant="caption">{text}</T>}
      </View>
      {onCall && <IconButton icon="call-outline" size={40} onPress={onCall} accessibilityLabel={`Call ${label}`} />}
    </View>
  );
}

// `textColor` lets the label use a darker colour than the icon where the tone is under 4.5:1 on `bg`.
function Note({ icon, text, tone, bg, textColor }: { icon: keyof typeof Ionicons.glyphMap; text: string; tone: string; bg: string; textColor?: string }) {
  return (
    <View style={[styles.note, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={17} color={tone} />
      <T variant="label" color={textColor ?? tone} style={{ flex: 1, fontFamily: fonts.medium }}>{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  art: { backgroundColor: '#F4ECE4', borderRadius: radius.xl, alignItems: 'center', paddingVertical: 14 },
  inside: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  swatch: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
  rowIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md },
});
