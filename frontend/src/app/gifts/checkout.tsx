import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ComponentRef, ReactNode, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Switch, type TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BouquetPreview } from '@/components/gifts/BouquetPreview';
import { CardPreview, DateStrip, HomeOwnersOnly, PriceBreakdown, WindowPicker } from '@/components/gifts/parts';
import { Gutter, Page, TopBar } from '@/components/layout';
import { AnimatedNumber, Crossfade, Pop, Skeleton } from '@/components/motion';
import { CityField } from '@/components/pickers';
import { Button, Card, EmptyState, ErrorState, Input, Loading, T, Tap, typeStyles } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useWide } from '@/hooks/useWide';
import { api } from '@/lib/api';
import { cityName } from '@/lib/constants';
import { CARD_LOOK, clearGiftDrafts, formatDay, formatPKR, getCheckoutForm, getGiftDraft, GiftOrder, newRequestKey, OrderRequest, Quote, sameOrder, saveCheckoutForm, stemTotal, useGiftCatalog, WindowKey } from '@/lib/gifts';
import { colors, fonts, radius } from '@/theme';
import { showAlert } from '@/lib/alert';

const PHONE_RE = /^(?:\+92|0092|92|0)?3\d{9}$/;

// The web switch ignores thumbColor when on and uses its own teal; match the app's green.
const WEB_THUMB = { activeThumbColor: colors.forest } as object;
// The desktop order summary stays in view while the form scrolls (web only).
const STICKY = Platform.OS === 'web' ? ({ position: 'sticky', top: 24 } as object) : null;

export default function Checkout() {
  const { user } = useAuth();
  return user?.role === 'customer' ? <CheckoutScreen /> : <HomeOwnersOnly title="Checkout" />;
}

function CheckoutScreen() {
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const { catalog, error: catalogError, reload: reloadCatalog } = useGiftCatalog();
  const wide = useWide();
  // The bouquet (and anything already typed here) survives a reload of this page.
  const [draft] = useState(() => getGiftDraft());
  const [restored] = useState(() => getCheckoutForm(user?.id));
  const saved = user?.addresses ?? [];
  const firstName = user?.name.split(' ')[0] ?? '';
  const defaultAddressId = (saved.find((a) => a.isDefault) ?? saved[0])?.id ?? 'new';

  const [cardOn, setCardOn] = useState(restored?.cardOn ?? true);
  const [card, setCard] = useState(restored?.card ?? { style: 'classic', to: '', message: '', from: firstName });
  const [recipient, setRecipient] = useState(restored?.recipient ?? { name: '', phone: '' });
  const [addressId, setAddressId] = useState<string>(restored && (restored.addressId === 'new' || saved.some((a) => a.id === restored.addressId)) ? restored.addressId : defaultAddressId);
  const [address, setAddress] = useState(restored?.address ?? { line1: '', area: '', city: user?.city || 'islamabad', notes: '' });
  const [date, setDate] = useState<string | null>(restored?.date ?? null);
  const [win, setWin] = useState<WindowKey | null>(restored?.win ?? null);
  const [surprise, setSurprise] = useState(restored?.surprise ?? false);
  const [addOns, setAddOns] = useState<string[]>(restored?.addOns ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [requestKey, setRequestKey] = useState(() => restored?.requestKey ?? newRequestKey());
  const [quote, setQuote] = useState<Quote | null>(null);
  // The city the latest quote was for, when no florist works there.
  const [uncoveredCity, setUncoveredCity] = useState<string | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const seq = useRef(0);
  const placed = useRef(false);
  const submitRef = useRef(false);
  // Where each field that can have an error is, to bring the first one into view.
  const insets = useSafeAreaInsets();
  const fields = useRef<Record<string, ComponentRef<typeof TextInput> | ComponentRef<typeof View> | null>>({});
  const field = (k: string) => (el: ComponentRef<typeof TextInput> | ComponentRef<typeof View> | null) => {
    fields.current[k] = el;
  };
  const scrolled = useRef(0);
  const [scrollTo, setScrollTo] = useState<{ x: number; y: number } | undefined>(undefined);

  useEffect(() => {
    if (!user || !draft || placed.current) return;
    saveCheckoutForm({ owner: user.id, cardOn, card, recipient, addressId, address, date, win, surprise, addOns, requestKey });
  }, [user, draft, cardOn, card, recipient, addressId, address, date, win, surprise, addOns, requestKey]);

  const chosenAddress = addressId === 'new' ? address : saved.find((a) => a.id === addressId) ?? address;
  const city = chosenAddress.city || 'islamabad';
  const schedule = catalog?.schedule;

  // Default to the earliest slot, and move off a slot that a fresher schedule has closed.
  useEffect(() => {
    if (!schedule) return;
    if (!date || date < schedule.earliest || date > schedule.latest) {
      setDate(schedule.earliest);
      setWin(schedule.earliest === schedule.today ? schedule.todayWindows[0] ?? null : 'morning');
    } else if (date === schedule.today && win && !schedule.todayWindows.includes(win)) {
      setWin(schedule.todayWindows[0] ?? null);
    }
  }, [schedule, date, win]);

  useEffect(() => {
    if (!draft) return;
    const id = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const r = await api<{ quote: Quote; hasFlorist?: boolean | null }>('/gifts/quote', { method: 'POST', body: { design: draft.design, city, addOns, card: cardOn } });
        if (id === seq.current) {
          setQuote(r.quote);
          setUncoveredCity(r.hasFlorist === false ? city : null);
          setQuoteError(null);
        }
      } catch (e: any) {
        if (id === seq.current) setQuoteError(e.message);
      }
    }, 150);
    return () => clearTimeout(t);
  }, [draft, city, addOns, cardOn]);

  if (!draft) {
    return (
      <Page>
        <TopBar title="Checkout" />
        <EmptyState icon="flower-outline" title="Nothing to check out" text="Design a bouquet or pick a ready-made one first." action="Start designing" onAction={() => router.replace('/gifts/builder')} />
      </Page>
    );
  }
  if (!catalog || !schedule || !date) {
    return (
      <Page>
        <TopBar title="Checkout" />
        {catalogError ? (
          <ErrorState message={catalogError} onRetry={reloadCatalog} />
        ) : (
          <Gutter>
            <Loading variant="detail" />
          </Gutter>
        )}
      </Page>
    );
  }

  const clearError = (k: string) => errors[k] && setErrors((e) => ({ ...e, [k]: '' }));
  const setCardField = (k: keyof typeof card, v: string) => {
    setCard((c) => ({ ...c, [k]: v }));
    clearError(`card.${k}`);
  };

  function pickDate(d: string) {
    setDate(d);
    if (d === schedule!.today && win && !schedule!.todayWindows.includes(win)) setWin(schedule!.todayWindows[0] ?? null);
  }

  function toggleCard(on: boolean) {
    setCardOn(on);
    if (!on) setAddOns((a) => a.filter((k) => k !== 'premium-card'));
  }

  function toggleAddOn(k: string) {
    setAddOns((a) => (a.includes(k) ? a.filter((x) => x !== k) : [...a, k]));
  }

  function validate() {
    // In the order they appear on the page: the first one is named and scrolled to.
    const e: Record<string, string> = {};
    if (cardOn) {
      if (!card.message.trim()) e['card.message'] = 'Write a short message, or turn the card off.';
      if (card.message.trim().length > catalog!.limits.messageMax) e['card.message'] = `Keep the message to ${catalog!.limits.messageMax} characters.`;
      if (!card.from.trim()) e['card.from'] = 'Add who the card is from.';
    }
    if (recipient.name.trim().length < 2) e['recipient.name'] = 'Add the recipient’s name.';
    if (!PHONE_RE.test(recipient.phone.replace(/[\s\-().]/g, ''))) e['recipient.phone'] = 'Enter a mobile number like 0300 1234567.';
    if (chosenAddress.line1.trim().length < 3) e['address.line1'] = addressId === 'new' ? 'Add the house and street.' : 'This saved address has no street. Choose another or add a new one.';
    if (chosenAddress.area.trim().length < 2) e['address.area'] = addressId === 'new' ? 'Add the area or sector.' : 'This saved address has no area. Choose another or add a new one.';
    if (chosenAddress.line1.trim().length > 160) e['address.line1'] = 'The street address is too long (160 characters max).';
    if (chosenAddress.area.trim().length > 80) e['address.area'] = 'The area name is too long (80 characters max).';
    if (!win) e.window = 'Choose a delivery window.';
    else if (date! < schedule!.earliest || date! > schedule!.latest || (date === schedule!.today && !schedule!.todayWindows.includes(win))) e.window = 'That slot is no longer available. Please choose another.';
    return e;
  }

  function showField(k: string) {
    // After the error lines are on the page, so the position is right.
    setTimeout(() => {
      const el = fields.current[k];
      if (!el) return;
      if (Platform.OS === 'web') {
        const node = el as unknown as HTMLElement;
        node.scrollIntoView({ block: 'center', behavior: 'smooth' });
        node.focus?.({ preventScroll: true });
        return;
      }
      el.measureInWindow((_x, y) => {
        const target = Math.max(0, scrolled.current + y - insets.top - 110);
        // The page only moves when the value changes, so ask for the same place a hair differently.
        setScrollTo((prev) => ({ x: 0, y: prev && Math.abs(prev.y - target) < 0.01 ? target + 0.02 : target }));
      });
    }, 60);
  }

  async function placeOrder(key = requestKey) {
    // A quick double click must not place two orders.
    if (submitRef.current) return;
    setSubmitError(null);
    const e = validate();
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) {
      toast(e[first]!, 'error');
      showField(first);
      return;
    }
    submitRef.current = true;
    setSubmitting(true);
    try {
      const body: OrderRequest = {
        design: draft!.design,
        card: cardOn ? { style: card.style, to: card.to.trim() || recipient.name.trim(), message: card.message.trim(), from: card.from.trim() } : null,
        addOns,
        recipient,
        address: { line1: chosenAddress.line1, area: chosenAddress.area, city: chosenAddress.city, notes: chosenAddress.notes },
        delivery: { date: date!, window: win! },
        surprise,
      };
      const { order, repeated } = await api<{ order: GiftOrder; repeated?: boolean }>('/gifts/orders', { method: 'POST', body: { ...body, template: draft!.template ?? undefined, requestKey: key } });
      if (repeated && !sameOrder(order, body)) {
        // An earlier try did go through, and this one has been changed since.
        const next = newRequestKey();
        setRequestKey(next);
        showAlert('Your earlier order went through', `${order.code} for ${order.recipient.name} is already placed. Do you want to place this one as well?`, [
          { text: 'Not now', style: 'cancel' },
          { text: 'See that order', onPress: () => router.push(`/gifts/order/${order.id}`) },
          { text: 'Place this one too', onPress: () => placeOrder(next) },
        ]);
        return;
      }
      placed.current = true;
      clearGiftDrafts();
      toast(`Order placed. Arriving ${formatDay(order.delivery.date)}.`);
      router.dismissTo('/gifts');
      router.push(`/gifts/order/${order.id}`);
    } catch (err: any) {
      setSubmitError(err.message);
      toast(err.message, 'error');
      reloadCatalog();
    } finally {
      submitRef.current = false;
      setSubmitting(false);
    }
  }

  // After a reload there is no builder behind this page, so "Edit" reopens it with this bouquet.
  function editBouquet() {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/gifts/builder', params: { draft: '1' } });
  }

  const msgLen = card.message.length;
  const max = catalog.limits.messageMax;
  const cutoff = `${catalog.limits.cutoffHour % 12 || 12} ${catalog.limits.cutoffHour < 12 ? 'AM' : 'PM'}`;

  const specs = `${stemTotal(draft.design)} stems · ${catalog.sizes.find((s) => s.key === draft.design.size)?.name ?? ''} · ${catalog.wrappings.find((w) => w.key === draft.design.wrapping)?.name ?? ''}`;
  const bouquetSummary = wide ? (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T variant="eyebrow">Your bouquet</T>
        <Button title="Edit" icon="create-outline" kind="ghost" small onPress={editBouquet} style={{ height: 34, paddingHorizontal: 10 }} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={styles.thumb}>
          <BouquetPreview design={draft.design} width={84} card={cardOn ? card.style : null} lite />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T variant="subheading" numberOfLines={2}>{draft.title}</T>
          <T variant="caption">{specs}</T>
        </View>
      </View>
    </View>
  ) : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={styles.thumb}>
        <BouquetPreview design={draft.design} width={84} card={cardOn ? card.style : null} lite />
      </View>
      <View style={{ flex: 1 }}>
        <T variant="subheading" numberOfLines={2}>{draft.title}</T>
        <T variant="caption">{specs}</T>
        {quote && <AnimatedNumber value={quote.bouquet} format={formatPKR} style={[typeStyles.label, { color: colors.forest, fontFamily: fonts.semibold, marginTop: 4 }]} />}
      </View>
      <Button title="Edit" kind="ghost" small onPress={editBouquet} />
    </View>
  );

  const priceSummary = quoteError ? (
    <T variant="caption" color={colors.danger}>{quoteError}</T>
  ) : quote ? (
    <PriceBreakdown quote={quote} />
  ) : (
    <View style={{ gap: 10 }}>
      <Skeleton width="40%" height={12} />
      <Skeleton height={16} />
      <Skeleton height={16} />
      <Skeleton width="70%" height={16} />
    </View>
  );
  const paymentNote = <T variant="caption" style={{ marginTop: 10 }}>Pay the florist when they confirm your order by phone. You can cancel free of charge until they start preparing it.</T>;
  const submit = (
    <>
      {submitError && <T variant="caption" color={colors.danger} center>{submitError}</T>}
      <Button title={quote ? `Place order · ${formatPKR(quote.total)}` : 'Place order'} icon="bag-check-outline" onPress={() => placeOrder()} loading={submitting} disabled={!quote || !!quoteError} />
    </>
  );

  const formBlocks = (
    <>
      <Block icon="mail-outline" title="Greeting card" right={<Switch accessibilityLabel="Greeting card" value={cardOn} onValueChange={toggleCard} trackColor={{ true: colors.forestSoft, false: colors.lineStrong }} thumbColor={cardOn ? colors.forest : '#fff'} {...WEB_THUMB} />}>
        <Crossfade contentKey={cardOn ? 'on' : 'off'}>
        {cardOn ? (
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {catalog.cardStyles.map((s) => {
                const look = CARD_LOOK[s.key] ?? CARD_LOOK.classic!;
                const active = card.style === s.key;
                return (
                  <Tap key={s.key} onPress={() => setCardField('style', s.key)} scaleTo={0.95} style={[styles.styleTile, active && styles.styleTileActive]} accessibilityRole="radio" accessibilityLabel={`${s.name} card`} accessibilityState={{ selected: active }}>
                    <View style={[styles.styleSwatch, { backgroundColor: look.bg, borderColor: look.edge }]} />
                    <T variant="caption" color={active ? colors.forest : colors.text} numberOfLines={2} center style={{ fontFamily: active ? fonts.semibold : fonts.medium }}>{s.name}</T>
                  </Tap>
                );
              })}
            </View>
            <Input label="To" icon="person-outline" placeholder={recipient.name.trim() || 'Their name'} value={card.to} onChangeText={(v) => setCardField('to', v)} maxLength={60} />
            <View>
              <Input
                ref={field('card.message')}
                label="Message"
                placeholder="Write something from the heart…"
                value={card.message}
                onChangeText={(v) => setCardField('message', v)}
                multiline
                maxLength={max}
                error={errors['card.message']}
              />
              <T variant="caption" color={msgLen >= max - 20 ? colors.terracotta : colors.muted} style={{ alignSelf: 'flex-end', marginTop: 4, fontVariant: ['tabular-nums'] }}>
                {msgLen}/{max}
              </T>
            </View>
            <Input ref={field('card.from')} label="From" icon="create-outline" placeholder="Your name" value={card.from} onChangeText={(v) => setCardField('from', v)} maxLength={60} error={errors['card.from']} />
            <CardPreview card={{ ...card, to: card.to || recipient.name }} />
          </View>
        ) : (
          <T variant="caption">No card. You can add one later from your order, until the day before delivery.</T>
        )}
        </Crossfade>
      </Block>

      <Block icon="person-outline" title="Recipient">
        <View style={[{ gap: 14 }, wide && styles.pair]}>
          <Input
            ref={field('recipient.name')}
            style={wide && styles.half}
            label="Name"
            icon="person-outline"
            placeholder="Who is it for?"
            value={recipient.name}
            onChangeText={(v) => {
              setRecipient((r) => ({ ...r, name: v }));
              clearError('recipient.name');
            }}
            maxLength={60}
            error={errors['recipient.name']}
          />
          <Input
            ref={field('recipient.phone')}
            style={wide && styles.half}
            label="Mobile number"
            icon="call-outline"
            placeholder="0300 1234567"
            keyboardType="phone-pad"
            autoComplete="tel"
            maxLength={20}
            value={recipient.phone}
            onChangeText={(v) => {
              setRecipient((r) => ({ ...r, phone: v }));
              clearError('recipient.phone');
            }}
            error={errors['recipient.phone']}
          />
        </View>
      </Block>

      <Block icon="location-outline" title="Delivery address">
        <View style={{ gap: 8 }} accessibilityRole="radiogroup" ref={addressId === 'new' ? undefined : (el) => { field('address.line1')(el); field('address.area')(el); }}>
          {saved.map((a) => (
            <Choice key={a.id} active={addressId === a.id} onPress={() => setAddressId(a.id)} title={a.label} text={[a.line1, a.area, cityName(a.city)].filter(Boolean).join(', ')} />
          ))}
          <Choice active={addressId === 'new'} onPress={() => setAddressId('new')} title={saved.length ? 'A different address' : 'New address'} text="Enter the recipient’s address" />
        </View>
        {addressId === 'new' ? (
          <View style={{ gap: 14, marginTop: 14 }}>
            <View style={[{ gap: 14 }, wide && styles.pair]}>
              <Input ref={field('address.line1')} style={wide && styles.half} label="Street address" icon="home-outline" placeholder="House 12, Street 4" value={address.line1} onChangeText={(v) => { setAddress((a) => ({ ...a, line1: v })); clearError('address.line1'); }} maxLength={160} error={errors['address.line1']} />
              <Input ref={field('address.area')} style={wide && styles.half} label="Area / sector" icon="map-outline" placeholder="e.g. F-7/2" value={address.area} onChangeText={(v) => { setAddress((a) => ({ ...a, area: v })); clearError('address.area'); }} maxLength={80} error={errors['address.area']} />
            </View>
            <CityField value={address.city} onChange={(v) => setAddress((a) => ({ ...a, city: v }))} />
            <Input label="Directions for the rider (optional)" icon="chatbox-outline" placeholder="Landmark, gate colour…" value={address.notes} onChangeText={(v) => setAddress((a) => ({ ...a, notes: v }))} maxLength={200} />
          </View>
        ) : (
          (errors['address.line1'] || errors['address.area']) && <T variant="caption" color={colors.danger} style={{ marginTop: 8 }}>{errors['address.line1'] || errors['address.area']}</T>
        )}
        {uncoveredCity === city && (
          <View style={styles.cityNote}>
            <Ionicons name="information-circle-outline" size={17} color={colors.goldText} />
            <T variant="caption" color={colors.text} style={{ flex: 1 }}>No florist covers {cityName(city)} yet. You can still order, and we’ll call you to confirm.</T>
          </View>
        )}
      </Block>

      <Block icon="calendar-outline" title="Delivery date & time">
        <DateStrip schedule={schedule} value={date} onChange={pickDate} />
        <View ref={field('window')} style={{ marginTop: 12 }}>
          <WindowPicker windows={catalog.windows} schedule={schedule} date={date} value={win} onChange={(w) => { setWin(w); clearError('window'); }} />
        </View>
        {!!errors.window && <T variant="caption" color={colors.danger} style={{ marginTop: 8 }}>{errors.window}</T>}
        <T variant="caption" style={{ marginTop: 10 }}>
          {formatDay(date)} · Same-day delivery for orders before {cutoff}. Up to {catalog.limits.daysAhead} days ahead.
        </T>
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong">Keep it a surprise</T>
            <T variant="caption">The florist won’t call the recipient before delivering.</T>
          </View>
          <Switch value={surprise} onValueChange={setSurprise} trackColor={{ true: colors.forestSoft, false: colors.lineStrong }} thumbColor={surprise ? colors.forest : '#fff'} {...WEB_THUMB} accessibilityLabel="Keep it a surprise" />
        </View>
      </Block>

      <Block icon="gift-outline" title="Add a little extra">
        <View style={{ gap: 8 }}>
          {catalog.addOns.map((a) => {
            const needsCard = a.key === 'premium-card' && !cardOn;
            const active = addOns.includes(a.key);
            return (
              <Tap key={a.key} disabled={needsCard} haptic={!needsCard} onPress={() => toggleAddOn(a.key)} scaleTo={0.98} style={[styles.choice, active && styles.choiceActive, needsCard && styles.choiceOff]} accessibilityRole="checkbox" accessibilityState={{ checked: active, disabled: needsCard }}>
                <Pop trigger={active}>
                  <Ionicons name={active ? 'checkbox' : 'square-outline'} size={22} color={active ? colors.forest : colors.faint} />
                </Pop>
                <View style={{ flex: 1 }}>
                  <T variant="bodyStrong" color={needsCard ? colors.muted : colors.ink}>{a.name}</T>
                  <T variant="caption">{needsCard ? 'Turn on the greeting card to add this.' : a.hint}</T>
                </View>
                <T variant="label" color={needsCard ? colors.muted : colors.ink} style={{ fontVariant: ['tabular-nums'] }}>{formatPKR(a.price)}</T>
              </Tap>
            );
          })}
        </View>
      </Block>
    </>
  );

  if (wide) {
    // Desktop: the form on the left; the bouquet, price and order button stay in view on the right.
    return (
      <Page keyboard>
        <TopBar title="Checkout" />
        <Gutter style={styles.wideRow}>
          <View style={{ flex: 1, gap: 16, minWidth: 0 }}>{formBlocks}</View>
          <View style={[styles.aside, STICKY]}>
            <Card style={{ gap: 14 }}>
              {bouquetSummary}
              <View style={styles.rule} />
              {priceSummary}
              {submit}
              {paymentNote}
            </Card>
          </View>
        </Gutter>
      </Page>
    );
  }

  return (
    <Page keyboard contentOffset={scrollTo} onScroll={(e) => { scrolled.current = e.nativeEvent.contentOffset.y; }}>
      <TopBar title="Checkout" />
      <Gutter style={{ gap: 16 }}>
        <Card>{bouquetSummary}</Card>
        {formBlocks}
        <Block icon="receipt-outline" title="Summary">
          {priceSummary}
          {paymentNote}
        </Block>
        {submit}
      </Gutter>
    </Page>
  );
}

function Block({ icon, title, right, children }: { icon: keyof typeof Ionicons.glyphMap; title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <View style={styles.blockIcon}>
          <Ionicons name={icon} size={17} color={colors.forest} />
        </View>
        <T variant="subheading" style={{ flex: 1 }}>{title}</T>
        {right}
      </View>
      {children}
    </Card>
  );
}

function Choice({ active, onPress, title, text }: { active: boolean; onPress: () => void; title: string; text: string }) {
  return (
    <Tap onPress={onPress} scaleTo={0.98} style={[styles.choice, active && styles.choiceActive]} accessibilityRole="radio" accessibilityLabel={`${title}, ${text}`} accessibilityState={{ selected: active }}>
      <Pop trigger={active}>
        <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? colors.forest : colors.faint} />
      </Pop>
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong">{title}</T>
        <T variant="caption" numberOfLines={1}>{text}</T>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 84, height: 96, borderRadius: 16, backgroundColor: '#F4ECE4', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  blockIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  styleTile: { flex: 1, padding: 8, paddingHorizontal: 6, borderRadius: radius.md, borderWidth: 1.2, borderColor: colors.lineStrong, backgroundColor: colors.surface, gap: 6, alignItems: 'center' },
  styleTileActive: { borderColor: colors.forest, backgroundColor: '#F7FAF5' },
  styleSwatch: { width: '100%', height: 34, borderRadius: 8, borderWidth: 1 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.md, borderWidth: 1.2, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  choiceActive: { borderColor: colors.forest, backgroundColor: '#F7FAF5' },
  choiceOff: { borderColor: colors.line, backgroundColor: colors.surfaceAlt },
  cityNote: { flexDirection: 'row', gap: 10, marginTop: 14, padding: 12, borderRadius: radius.md, backgroundColor: colors.goldSoft },
  wideRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  aside: { width: 320, gap: 14 },
  rule: { height: 1, backgroundColor: colors.line },
  pair: { flexDirection: 'row', alignItems: 'flex-start' },
  half: { flex: 1, minWidth: 0 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
});
