import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateSlotPicker } from '@/components/bookings/DateSlotPicker';
import { InfoRow, Note, PriceBreakdown, PriceSkeleton, SelectPop, StepProgress } from '@/components/bookings/parts';
import { PhotoPicker } from '@/components/bookings/PhotoPicker';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, EASE_OUT, presets, Rise, useReducedMotion } from '@/components/motion';
import { Avatar, Button, Card, EmptyState, ErrorState, Input, Loading, Pill, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useStepHistory } from '@/hooks/useStepHistory';
import { useWide } from '@/hooks/useWide';
import { showAlert } from '@/lib/alert';
import { api, ApiError } from '@/lib/api';
import { cacheKey, invalidate, prefetch, writeCache } from '@/lib/cache';
import { Booking, Catalog, dayLabel, Estimate, formatPKR, GardenerOption, GardenSize, SIZE_LABEL, slotStartMs, visitRange } from '@/lib/bookings';
import { cityName, SPACE_META } from '@/lib/constants';
import { useLeaveGuard } from '@/lib/leaveGuard';
import type { Address } from '@/lib/types';
import { colors, fonts, motion, radius, shadow, space } from '@/theme';

const STEPS = ['Service', 'Gardener', 'Date & time', 'Address', 'Garden details', 'Price estimate', 'Review'];
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const NOTES_MAX = 500;

export default function BookService() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboardUp = useKeyboardVisible();
  const { width } = useWindowDimensions();
  // Phone-width browsers: a shorter Confirm label, so the total beside Back isn't cut off.
  const compact = Platform.OS === 'web' && width < 480;
  const wide = useWide();
  const { user } = useAuth();
  const isCustomer = user?.role === 'customer';
  // `again`: a declined or cancelled booking to copy the details from.
  const { service: preset, again } = useLocalSearchParams<{ service?: string; again?: string }>();
  const catalog = useFetch<Catalog>('/bookings/services');
  const addresses = user?.addresses ?? [];
  const defaultAddress = addresses.find((a) => a.isDefault) ?? addresses[0];

  const [step, setStep] = useState(0);
  const [serviceId, setServiceId] = useState<string | null>(preset ?? null);
  const [gardener, setGardener] = useState<GardenerOption | null>(null); // null = any available gardener
  // Free times belong to a gardener, or to a city for "any available gardener", so each keeps its
  // own choice: switching the address to another city and back finds the day and time still there.
  const [times, setTimes] = useState<Record<string, { date: string | null; slot: string | null }>>({});
  const [addressId, setAddressId] = useState<string | null>(defaultAddress?.id ?? null);
  const [size, setSize] = useState<GardenSize>(user?.garden?.size ?? 'small');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [addOns, setAddOns] = useState<string[]>([]);
  // The last estimate and the choices it was worked out for. While a changed choice is being
  // re-priced, the old figure stays on screen (marked "Updating…") so the total can count to the
  // new one, but only an estimate for the current choices counts for Continue/Confirm.
  const [quote, setQuote] = useState<{ key: string; estimate: Estimate; visit: number } | null>(null);
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  // Browsers: the browser's Back button steps back through the wizard (see useStepHistory).
  const focused = useIsFocused();
  const stepHistory = useStepHistory(step, focused, () => back());
  // Leaving part-way any other way (a sidebar link, a reload, closing the tab) would drop every
  // choice and uploaded photo, so ask first, as the decor planner does. Only while in view.
  const [leaving, setLeaving] = useState(false);
  const partWay = Platform.OS === 'web' && step > 0 && !leaving && focused;
  const askToLeave = (leave: () => void) =>
    showAlert('Leave this booking?', 'Your choices so far won’t be saved.', [
      { text: 'Keep booking', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: leave },
    ]);
  const allowLeave = usePreventRemove(partWay, ({ repeat }) =>
    askToLeave(() => {
      // Take the wizard's own history entry away first, so the router's Back/Forward
      // bookkeeping lines up with the browser's again.
      stepHistory.release().then(() => {
        setLeaving(true);
        repeat();
      });
    })
  );
  // Sidebar links open on top of this screen instead of removing it, so they ask through this.
  useLeaveGuard(partWay, askToLeave);

  const address = addresses.find((a) => a.id === addressId) ?? null;
  const city = address?.city ?? defaultAddress?.city ?? user?.city ?? 'islamabad';
  const gardeners = useFetch<{ city: string; gardeners: GardenerOption[] }>(isCustomer ? '/bookings/gardeners' : null, { city });
  // Null while another city's gardeners load (useFetch keeps the previous city's until then).
  const cityGardeners = gardeners.data?.city === city ? gardeners.data.gardeners : null;
  const service = catalog.data?.services.find((s) => s.id === serviceId) ?? null;
  // Nobody serves this city, so no time can be picked and an open request can't be sent.
  const noGardeners = cityGardeners?.length === 0;
  const elsewhere = addresses.filter((a) => a.city !== city);
  const gardenerId = gardener?.id ?? '';
  const timesFor = gardenerId || city;
  const { date, slot } = times[timesFor] ?? { date: null, slot: null };
  const setTime = (d: string | null, s: string | null) => setTimes((t) => ({ ...t, [timesFor]: { date: d, slot: s } }));
  const outsideCity = !!gardener && !gardener.serviceAreas.includes(city);
  const slotDef = catalog.data?.slots.find((s) => s.id === slot);
  // How long the visit takes, which decides the start times it fits (sent with every free-times request).
  const hours = (service?.durationHours ?? 2) + (addOns.includes('extra-hour') ? 1 : 0);
  const visitQuery = { serviceId: serviceId ?? undefined, addOns: [...addOns].sort().join(',') || undefined };
  const cutoffHours = catalog.data?.changeCutoffHours ?? 12;
  const soon = !!date && !!slotDef && slotStartMs(date, slotDef.start) - Date.now() < cutoffHours * 3600000;

  // Keep the size valid for the chosen service.
  useEffect(() => {
    if (service && !service.sizes.includes(size)) setSize(service.sizes[0]);
  }, [service, size]);

  // A newly added address (from the address form) becomes the visit address.
  const addressCount = useRef(addresses.length);
  useEffect(() => {
    if (addresses.length > addressCount.current) {
      setAddressId(addresses[addresses.length - 1].id);
      // "Please add the address" no longer applies.
      setError(null);
    }
    addressCount.current = addresses.length;
  }, [addresses]);

  // Booking again: fill in the earlier booking's details once (it is cached when coming from its page).
  const earlier = useFetch<{ booking: Booking }>(isCustomer && again ? `/bookings/${again}` : null).data?.booking;
  const copied = useRef(false);
  useEffect(() => {
    if (copied.current || !earlier || !catalog.data) return;
    copied.current = true;
    setServiceId(earlier.service.id);
    setSize(earlier.size);
    setNotes(earlier.notes);
    setPhotos(earlier.photos);
    setAddOns(catalog.data.addOns.filter((a) => earlier.addOns.includes(a.name)).map((a) => a.id));
    const same = addresses.find((a) => a.line1 === earlier.address.line1 && a.city === earlier.address.city);
    if (same) setAddressId(same.id);
  }, [earlier, catalog.data, addresses]);

  const quoteKey = JSON.stringify([serviceId, size, addOns, date, gardenerId, addressId]);
  const estimate = quote?.key === quoteKey ? quote.estimate : null;
  const quoteRef = useRef(quote);
  quoteRef.current = quote;
  // Each time a step is entered: which choices were current then. An out-of-date estimate is only
  // shown (as "Updating…") if it was right on entering this step or was fetched on it, i.e. the
  // change was made here (extras). One left over from earlier steps shows a placeholder instead.
  const visit = useRef({ step, key: quoteKey, n: 0 });
  if (visit.current.step !== step) visit.current = { step, key: quoteKey, n: visit.current.n + 1 };
  const shownQuote = estimate || (quote && (quote.visit === visit.current.n || quote.key === visit.current.key)) ? quote : null;

  // Bumped by "Try again" when the estimate couldn't be loaded.
  const [retry, setRetry] = useState(0);
  // Server-side estimate whenever the inputs change on the last two steps (not again for the same choices).
  useEffect(() => {
    setEstimateError(null);
    if (step < 5 || !serviceId || quoteRef.current?.key === quoteKey) return;
    let live = true;
    api<{ estimate: Estimate }>('/bookings/estimate', { method: 'POST', body: { serviceId, size, addOns, date, gardenerId: gardenerId || undefined, addressId: addressId ?? undefined } })
      .then((r) => live && setQuote({ key: quoteKey, estimate: r.estimate, visit: visit.current.n }))
      .catch((e) => live && setEstimateError(e.message));
    return () => {
      live = false;
    };
    // quoteKey stands for serviceId, size, addOns, date, gardenerId and addressId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, quoteKey, retry]);

  function back() {
    setError(null);
    if (step > 0) setStep(step - 1);
    // Opened directly (a link or a reload), there is no screen to go back to.
    else if (router.canGoBack()) router.back();
    else router.replace('/services');
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // Not while another screen (the address form) is open on top: Back belongs to that one.
      if (!focused || step === 0) return false;
      back();
      return true;
    });
    return () => sub.remove();
  });

  function problem(s: number): string | null {
    if (s === 0 && !service) return 'Please choose a service to continue.';
    if (s === 1 && noGardeners) return `No gardeners work in ${cityName(city)} yet. Please choose or add an address in another city.`;
    if (s === 2 && !date) return 'Please choose a day for the visit.';
    if (s === 2 && !slot) return 'Please choose a time slot.';
    if (s === 3) {
      if (!address) return addresses.length ? 'Please choose the address for the visit.' : 'Please add the address for the visit.';
      if (outsideCity) return `${gardener!.name} doesn’t work in ${cityName(city)}. Choose another address or go back and pick another gardener.`;
      if (noGardeners) return `No gardeners work in ${cityName(city)} yet. Please choose another address.`;
      if (!date || !slot) return `Free times differ in ${cityName(city)}. Please go back and pick a day and time there.`;
    }
    if (s === 4) {
      if (uploading) return 'Please wait for your photos to finish uploading.';
      if (notes.length > NOTES_MAX) return `Notes can be up to ${NOTES_MAX} characters.`;
    }
    if (s === 5 && (estimateError || !estimate)) return estimateError ?? 'Please wait for the price estimate.';
    return null;
  }

  function next() {
    const p = problem(step);
    if (p) return setError(p);
    setError(null);
    setStep(step + 1);
  }

  function goTo(s: number) {
    setError(null);
    setStep(s);
  }

  async function confirm() {
    // A second click while the first request is on its way would book twice.
    if (inFlight.current) return;
    for (let s = 0; s < 6; s++) {
      const p = problem(s);
      if (p) {
        setStep(s);
        return setError(p);
      }
    }
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const r = await api<{ booking: Booking }>('/bookings', {
        method: 'POST',
        body: { serviceId, gardenerId: gardenerId || undefined, date, slot, addressId, size, addOns, notes: notes.trim(), photos },
      });
      // The reply is the same view GET /bookings/:id returns. Seed it so the success screen and
      // 'View booking' open with no loading state. (The POST's invalidation already ran before
      // this resolved, so the entry stays fresh.)
      writeCache(cacheKey(`/bookings/${r.booking.id}`), { booking: r.booking });
      setLeaving(true);
      allowLeave();
      // The success screen takes this screen's place in the browser history, not the wizard's
      // extra step entry (Back from it then returns to where the booking was started).
      await stepHistory.release();
      router.replace({ pathname: '/services/success', params: { id: r.booking.id } });
    } catch (e: any) {
      if (e instanceof ApiError && e.status === 409) {
        // The free times on this device are out of date.
        invalidate('/bookings');
      }
      // The slot was taken meanwhile, or an extra hour no longer fits: back to pick another time.
      if (e instanceof ApiError && ((e.status === 409 && e.code !== 'duplicate' && !/already have a visit/.test(e.message)) || /pick another (slot|day)/.test(e.message))) {
        setTime(date, null);
        setStep(2);
      }
      setError(e.message);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  if (!user) return null;
  if (!isCustomer) {
    return (
      <Page>
        <TopBar title="Book a gardener" />
        <EmptyState icon="lock-closed-outline" title="For home owners" text="Only home owners can book garden visits." action={user.role === 'decorator' ? 'Go to your dashboard' : 'Open garden visits'} onAction={() => router.replace(user.role === 'decorator' ? '/pro' : '/services')} />
      </Page>
    );
  }

  const priceProblem = estimateError ? (
    <View>
      <Note tone="error" text={estimateError} />
      <Button title="Try again" kind="secondary" small icon="refresh" onPress={() => setRetry((n) => n + 1)} style={{ alignSelf: 'flex-start', marginTop: 12 }} />
    </View>
  ) : null;
  const pickAddress = (a: Address) => {
    setAddressId(a.id);
    setError(null);
  };

  // What's been chosen so far, for the desktop footer. The day and time wrap as one piece.
  const summary = [service?.name, step > 1 ? (gardener ? gardener.name : null) : null, step > 2 && date && slotDef ? `${dayLabel(date)}, ${slotDef.startLabel}`.replace(/ /g, '\u00a0') : null]
    .filter(Boolean)
    .join(' · ');

  const footer = (
    <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
      {error && (
        <Rise key={error} distance={6} duration={motion.base} style={styles.error}>
          <Ionicons name="alert-circle" size={17} color={colors.danger} />
          <T variant="caption" color={colors.danger} style={{ flex: 1, fontFamily: fonts.medium }}>{error}</T>
        </Rise>
      )}
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        {/* Desktop: a running summary on the left and sized buttons on the right, rather than
            one bar stretched across the whole column. */}
        {wide && (
          <View style={{ flex: 1, minWidth: 0 }}>
            {summary ? (
              <>
                <T variant="caption">Your booking</T>
                <T variant="bodyStrong" numberOfLines={2}>{summary}</T>
              </>
            ) : (
              <T variant="caption">Step {step + 1} of {STEPS.length} · {STEPS[step]}</T>
            )}
          </View>
        )}
        {step > 0 && <Button title="Back" kind="outline" onPress={back} style={{ paddingHorizontal: 18 }} />}
        {step < STEPS.length - 1 ? (
          <Button title={step === 5 && estimate ? `Continue · ${formatPKR(estimate.total)}` : 'Continue'} iconRight="arrow-forward" onPress={next} style={wide ? styles.mainWide : { flex: 1 }} disabled={!catalog.data} />
        ) : (
          <Button
            title={estimate ? `${compact ? 'Confirm' : 'Confirm booking'} · ${formatPKR(estimate.total)}` : 'Confirm booking'}
            icon={compact ? undefined : 'checkmark-circle-outline'}
            loading={submitting}
            onPress={confirm}
            style={wide ? styles.mainWide : { flex: 1 }}
          />
        )}
      </View>
    </View>
  );

  return (
    <Page key={step} overlay={keyboardUp ? null : footer} keyboard contentStyle={{ paddingBottom: 150 + insets.bottom }}>
      <TopBar title="Book a gardener" onBack={back} />
      <Gutter>
        <StepProgress step={step} steps={STEPS} />
      </Gutter>

      {catalog.loading && !catalog.data ? (
        <Gutter style={{ marginTop: 22 }}>
          <Loading variant="cards" />
        </Gutter>
      ) : catalog.error && !catalog.data ? (
        <ErrorState message={catalog.error} onRetry={catalog.refresh} />
      ) : (
        // The page remounts on every step (fresh scroll position), so each step rises in once.
        <Rise style={{ marginTop: 22 }}>
          {/* 1. Service */}
          {step === 0 && (
            <Gutter>
              <T variant="title">What does your garden need?</T>
              <View style={{ gap: 12, marginTop: 18 }}>
                {catalog.data!.services.map((s, i) => {
                  const on = s.id === serviceId;
                  const suits = user.garden && s.spaces.includes(user.garden.spaceType);
                  return (
                    <Rise key={s.id} index={i}>
                      <Tap
                        onPress={() => {
                          setServiceId(s.id);
                          setError(null);
                        }}
                        scaleTo={0.985}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        style={[styles.choice, on && styles.choiceOn]}
                      >
                        <View style={{ flexDirection: 'row', gap: 14 }}>
                          <View style={[styles.choiceIcon, on && { backgroundColor: colors.forest }]}>
                            <Ionicons name={s.icon} size={21} color={on ? colors.white : colors.forest} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <T variant="subheading">{s.name}</T>
                            <T variant="caption" style={{ marginTop: 2 }}>{s.description}</T>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                              <Pill label={`From ${formatPKR(s.basePrice)}`} bg={colors.goldSoft} fg={colors.ink} />
                              <Pill label={`${s.durationHours} hrs`} icon="time-outline" bg={colors.surfaceAlt} fg={colors.text} />
                              {suits && <Pill label={`Suits your ${SPACE_META[user.garden!.spaceType].label.toLowerCase()}`} icon="checkmark" />}
                            </View>
                          </View>
                          <Radio on={on} />
                        </View>
                        {on && (
                          <Animated.View entering={presets.enter} style={styles.includes}>
                            <T variant="eyebrow">What’s included</T>
                            {s.includes.map((i) => (
                              <View key={i} style={{ flexDirection: 'row', gap: 8, marginTop: 7 }}>
                                <Ionicons name="checkmark-circle" size={16} color={colors.forestSoft} style={{ marginTop: 2 }} />
                                <T variant="body" style={{ flex: 1, fontSize: 14.5, lineHeight: 21 }}>{i}</T>
                              </View>
                            ))}
                            <T variant="caption" style={{ marginTop: 10 }}>
                              Best for {s.spaces.map((sp) => SPACE_META[sp as keyof typeof SPACE_META]?.label.toLowerCase() ?? sp).join(', ')} · {s.sizes.map((z) => SIZE_LABEL[z].toLowerCase()).join(', ')} spaces
                            </T>
                          </Animated.View>
                        )}
                      </Tap>
                    </Rise>
                  );
                })}
              </View>
            </Gutter>
          )}

          {/* 2. Gardener */}
          {step === 1 && (
            <Gutter>
              <T variant="title">Who should come?</T>
              <T variant="body" color={colors.muted} style={{ marginTop: 6 }}>Gardeners who work in {cityName(city)}.</T>
              <View style={{ gap: 12, marginTop: 18 }}>
                {!noGardeners && (
                  <Tap
                    onPressIn={() => prefetch('/bookings/days', { city, ...visitQuery })}
                    onPress={() => setGardener(null)}
                    scaleTo={0.985}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: !gardenerId }}
                    style={[styles.choice, !gardenerId && styles.choiceOn]}
                  >
                    <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                      <View style={[styles.choiceIcon, !gardenerId && { backgroundColor: colors.forest }]}>
                        <Ionicons name="people-outline" size={21} color={!gardenerId ? colors.white : colors.forest} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <T variant="subheading">Any available gardener</T>
                        <T variant="caption" style={{ marginTop: 2 }}>Shared with gardeners nearby. The first to accept is assigned. Most times available.</T>
                      </View>
                      <Radio on={!gardenerId} />
                    </View>
                  </Tap>
                )}
                {outsideCity && !noGardeners && <Note tone="error" text={`${gardener!.name} doesn’t work in ${cityName(city)}, the city of your visit address. Pick any available gardener or someone below.`} />}
                {!cityGardeners && gardeners.error ? (
                  <ErrorState message={gardeners.error} onRetry={gardeners.refresh} />
                ) : !cityGardeners ? (
                  <Loading variant="cards" count={2} />
                ) : noGardeners ? (
                  <View style={{ gap: 12 }}>
                    <Note tone="error" text={`No gardeners work in ${cityName(city)} yet, so visits there can’t be booked for now.`} />
                    {/* The address step comes later, so the other saved addresses are offered here. */}
                    {elsewhere.length > 0 && <T variant="label" style={{ marginTop: 8 }}>Use another saved address</T>}
                    {elsewhere.map((a) => (
                      <AddressOption key={a.id} address={a} on={false} onPress={() => pickAddress(a)} />
                    ))}
                    <Button title="Add an address in another city" icon="add" kind="outline" small onPress={() => router.push('/settings/address-form')} style={{ alignSelf: 'flex-start' }} />
                  </View>
                ) : (
                  cityGardeners.map((g, i) => {
                    const on = g.id === gardenerId;
                    return (
                      <Rise key={g.id} index={i + 1}>
                        <Tap
                          // Their free days load while the finger is down, so the next step opens filled in.
                          onPressIn={() => prefetch('/bookings/days', { gardenerId: g.id, ...visitQuery })}
                          onPress={() => setGardener(g)}
                          scaleTo={0.985}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: on }}
                          style={[styles.choice, on && styles.choiceOn]}
                        >
                          <View style={{ flexDirection: 'row', gap: 14 }}>
                            <Avatar name={g.name} color={g.avatarColor} size={48} />
                            <View style={{ flex: 1 }}>
                              <T variant="subheading">{g.name}</T>
                              <T variant="caption" color={colors.text}>
                                {g.experienceYears ? `${g.experienceYears} yrs experience` : 'New on the platform'}
                                {g.rate ? <Text style={{ fontFamily: fonts.semibold, color: colors.ink }}>{` · ${formatPKR(g.rate)}/hr`}</Text> : null}
                              </T>
                            </View>
                            <Radio on={on} />
                          </View>
                          <View style={styles.gStats}>
                            <GStat value={String(g.completedJobs)} label="Jobs done" />
                            <GStat value={String(g.upcomingJobs)} label="Booked" />
                            <GStat value={g.serviceAreas.map(cityName).join(', ')} label={g.serviceAreas.length === 1 ? 'Area' : 'Areas'} wide />
                          </View>
                          {!!g.bio && <T variant="caption" color={colors.text} style={{ marginTop: 10 }} numberOfLines={on ? undefined : 2}>{g.bio}</T>}
                          {g.skills.length > 0 && (
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                              {g.skills.slice(0, on ? 8 : 3).map((s) => (
                                <Pill key={s} label={s} />
                              ))}
                            </View>
                          )}
                          <View style={{ flexDirection: 'row', gap: 4, marginTop: 12 }}>
                            {WEEK.map((d) => {
                              const works = g.availableDays.includes(d);
                              return (
                                <View key={d} style={[styles.wd, works && { backgroundColor: colors.sage }]} accessibilityLabel={`${d}: ${works ? 'works' : 'off'}`}>
                                  <Text style={[styles.wdText, works && { color: colors.forest, fontFamily: fonts.semibold }]}>{d.slice(0, 2)}</Text>
                                </View>
                              );
                            })}
                          </View>
                          {!!g.hours && <T variant="caption" style={{ marginTop: 6 }}>{g.hours}</T>}
                        </Tap>
                      </Rise>
                    );
                  })
                )}
              </View>
            </Gutter>
          )}

          {/* 3. Date & time */}
          {step === 2 && (
            <View>
              <Gutter>
                <T variant="title">When suits you?</T>
                <T variant="body" color={colors.muted} style={{ marginTop: 6, marginBottom: 18 }}>
                  {gardener ? `${gardener.name.split(' ')[0]}’s free times over the next ${catalog.data!.windowDays} days.` : `Times when a gardener in ${cityName(city)} is free.`}
                </T>
              </Gutter>
              <DateSlotPicker
                target={{ ...(gardenerId ? { gardenerId } : { city }), ...visitQuery }}
                date={date}
                slot={slot}
                inset={space.gutter}
                onChange={(d, s) => {
                  setTime(d, s);
                  setError(null);
                }}
              />
            </View>
          )}

          {/* 4. Address */}
          {step === 3 && (
            <Gutter>
              <T variant="title">Where is the garden?</T>
              <View style={{ gap: 12, marginTop: 18 }}>
                {addresses.length === 0 && <Note text="You haven’t saved an address yet. Add one so your gardener knows where to come." />}
                {addresses.map((a, i) => {
                  const on = a.id === addressId;
                  const outside = !!gardener && !gardener.serviceAreas.includes(a.city);
                  return (
                    <Rise key={a.id} index={i}>
                      <AddressOption
                        address={a}
                        on={on}
                        onPress={() => pickAddress(a)}
                        warning={outside ? `${gardener!.name.split(' ')[0]} doesn’t work in ${cityName(a.city)}` : on && noGardeners ? `No gardeners work in ${cityName(a.city)} yet` : undefined}
                      />
                    </Rise>
                  );
                })}
              </View>
              <Button title="Add a new address" icon="add" kind="outline" onPress={() => router.push('/settings/address-form')} style={[{ marginTop: 16 }, wide && { alignSelf: 'flex-start', paddingHorizontal: 22 }]} />
            </Gutter>
          )}

          {/* 5. Garden details */}
          {step === 4 && (
            <Gutter>
              <T variant="title">Tell us about the garden</T>
              <T variant="label" style={{ marginTop: 20, marginBottom: 10 }}>Size of the space</T>
              <View style={{ gap: 10 }}>
                {catalog.data!.sizes.map((z) => {
                  const allowed = !service || service.sizes.includes(z.id);
                  const on = z.id === size;
                  return (
                    <Tap
                      key={z.id}
                      disabled={!allowed}
                      onPress={() => setSize(z.id)}
                      scaleTo={0.985}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on, disabled: !allowed }}
                      style={[styles.size, on && styles.choiceOn, !allowed && styles.sizeOff]}
                    >
                      <View style={{ flex: 1 }}>
                        {/* Unavailable sizes keep readable labels (muted) instead of fading the whole tile. */}
                        <T variant="subheading" color={allowed ? colors.ink : colors.muted}>
                          {z.label}
                          {user.garden?.size === z.id ? <Text style={{ fontFamily: fonts.medium, color: allowed ? colors.forestSoft : colors.muted }}>{'  ·  your garden'}</Text> : null}
                        </T>
                        <T variant="caption">{allowed ? z.hint : `Not offered for ${service?.name.toLowerCase()}`}</T>
                      </View>
                      <T variant="caption" color={allowed ? colors.text : colors.muted} style={{ fontFamily: fonts.medium }}>{z.multiplier === 1 ? 'Base price' : `${z.multiplier}× price`}</T>
                      {allowed ? <Radio on={on} /> : <Ionicons name="remove-circle-outline" size={22} color={colors.faint} />}
                    </Tap>
                  );
                })}
              </View>
              <Input
                label="Notes for the gardener"
                placeholder="What needs doing, plants to look at, parking or access tips"
                value={notes}
                onChangeText={setNotes}
                multiline
                maxLength={NOTES_MAX}
                style={{ marginTop: 22 }}
                error={notes.length > NOTES_MAX ? `Notes can be up to ${NOTES_MAX} characters.` : null}
              />
              <T variant="caption" color={notes.length > NOTES_MAX - 50 ? colors.terracotta : colors.muted} style={{ textAlign: 'right', marginTop: 4, fontVariant: ['tabular-nums'] }}>{notes.length}/{NOTES_MAX}</T>
              <T variant="label" style={{ marginTop: 14 }}>Garden photos <Text style={{ color: colors.muted, fontFamily: fonts.regular }}>(optional)</Text></T>
              <T variant="caption" style={{ marginTop: 2, marginBottom: 12 }}>Photos help your gardener bring the right tools and plants.</T>
              <PhotoPicker
                photos={photos}
                onChange={setPhotos}
                onBusy={(busy) => {
                  setUploading(busy);
                  // "Please wait for your photos" no longer applies once they're in.
                  if (!busy) setError(null);
                }}
              />
            </Gutter>
          )}

          {/* 6. Price estimate */}
          {step === 5 && (
            <Gutter>
              <T variant="title">Your price estimate</T>
              <T variant="label" style={{ marginTop: 20, marginBottom: 10 }}>Add extras</T>
              <View style={{ gap: 10 }}>
                {catalog.data!.addOns.map((a) => {
                  const on = addOns.includes(a.id);
                  const price = a.id === 'extra-hour' && gardener?.rate ? gardener.rate : a.price;
                  return (
                    <Tap
                      key={a.id}
                      onPress={() => setAddOns(on ? addOns.filter((x) => x !== a.id) : [...addOns, a.id])}
                      scaleTo={0.985}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      style={[styles.size, on && styles.choiceOn]}
                    >
                      <View style={[styles.addIcon, on && { backgroundColor: colors.forest }]}>
                        <Ionicons name={a.icon} size={18} color={on ? colors.white : colors.forest} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <T variant="bodyStrong">{a.name}</T>
                        <T variant="caption">{a.description}</T>
                      </View>
                      <T variant="bodyStrong" style={{ fontFamily: fonts.semibold, fontVariant: ['tabular-nums'] }}>+{formatPKR(price)}</T>
                      {/* Only ticking pops the box; unticking doesn't. */}
                      <SelectPop on={on}>
                        <View style={[styles.check, on && styles.checkOn]}>{on && <Ionicons name="checkmark" size={14} color={colors.white} />}</View>
                      </SelectPop>
                    </Tap>
                  );
                })}
              </View>
              <Card style={{ marginTop: 20 }}>
                {priceProblem ? (
                  priceProblem
                ) : shownQuote ? (
                  // Stays mounted while extras change, so lines fade in/out and the total counts to the new figure.
                  <PriceBreakdown estimate={shownQuote.estimate} updating={!estimate} />
                ) : (
                  <PriceSkeleton />
                )}
              </Card>
              <Note style={{ marginTop: 14 }} text="Calculated from the service, your space, extras and the visit fee for your city. Monday to Thursday visits are 10% off. You pay the gardener after the visit." />
            </Gutter>
          )}

          {/* 7. Review */}
          {step === 6 && (
            <Gutter>
              <T variant="title">Check and confirm</T>
              <Card style={{ marginTop: 18 }} padded={false}>
                <View style={{ paddingHorizontal: 16 }}>
                  <InfoRow icon={service?.icon ?? 'leaf-outline'} label="Service" value={service?.name ?? ''} sub={`About ${hours} hours`} right={<Edit onPress={() => goTo(0)} />} />
                  <InfoRow icon="person-outline" label="Gardener" value={gardener?.name ?? 'Any available gardener'} sub={gardener ? (gardener.experienceYears ? `${gardener.experienceYears} yrs experience` : 'New on the platform') : 'First to accept is assigned'} right={<Edit onPress={() => goTo(1)} />} />
                  <InfoRow icon="calendar-outline" label="When" value={date && slotDef ? `${dayLabel(date)}, ${slotDef.startLabel}` : ''} sub={slotDef && visitRange(slotDef.start, hours)} right={<Edit onPress={() => goTo(2)} />} />
                  <InfoRow icon="location-outline" label="Address" value={address ? `${address.label} · ${address.line1}` : ''} sub={address ? [address.area, cityName(address.city)].filter(Boolean).join(', ') : undefined} right={<Edit onPress={() => goTo(3)} />} />
                  <InfoRow
                    icon="leaf-outline"
                    label="Garden"
                    value={`${SIZE_LABEL[size]} space`}
                    sub={[photos.length ? `${photos.length} photo${photos.length === 1 ? '' : 's'}` : 'No photos', notes.trim() ? 'Notes added' : null].filter(Boolean).join(' · ')}
                    right={<Edit onPress={() => goTo(4)} />}
                    last
                  />
                </View>
              </Card>
              <Card style={{ marginTop: 14 }}>
                {priceProblem ? priceProblem : shownQuote ? <PriceBreakdown estimate={shownQuote.estimate} updating={!estimate} /> : <PriceSkeleton />}
              </Card>
              <Note
                style={{ marginTop: 14 }}
                text={`${gardener ? `${gardener.name.split(' ')[0]} will confirm your request.` : 'Gardeners nearby will see your request and the first to accept is assigned.'} You can change or cancel it any time until a gardener confirms, and up to ${cutoffHours} hours before a confirmed visit.`}
              />
              {soon && <Note tone="error" style={{ marginTop: 10 }} text={`This visit starts in less than ${cutoffHours} hours. Once a gardener confirms it, it can no longer be changed or cancelled in the app.`} />}
            </Gutter>
          )}
        </Rise>
      )}
    </Page>
  );
}

// The dot grows in when chosen and shrinks away when another option is picked.
function Radio({ on }: { on: boolean }) {
  const reduced = useReducedMotion();
  const p = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    p.value = reduced ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: motion.fast, easing: EASE_OUT });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, reduced]);
  const dot = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ scale: 0.3 + 0.7 * p.value }] }));
  return (
    <View style={[styles.radio, on && styles.radioOn]}>
      <Animated.View style={[styles.radioDot, dot]} />
    </View>
  );
}

function AddressOption({ address: a, on, onPress, warning }: { address: Address; on: boolean; onPress: () => void; warning?: string }) {
  return (
    <Tap onPress={onPress} scaleTo={0.985} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[styles.choice, on && styles.choiceOn]}>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <View style={[styles.choiceIcon, on && { backgroundColor: colors.forest }]}>
          <Ionicons name={a.label === 'Work' ? 'briefcase-outline' : a.label === 'Home' ? 'home-outline' : 'location-outline'} size={20} color={on ? colors.white : colors.forest} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T variant="subheading">{a.label}</T>
            {a.isDefault && <Pill label="Default" bg={colors.sage} />}
          </View>
          <T variant="body" style={{ fontSize: 14.5, lineHeight: 21 }}>{a.line1}</T>
          <T variant="caption">{[a.area, cityName(a.city)].filter(Boolean).join(', ')}</T>
          {!!warning && <T variant="caption" color={colors.danger} style={{ marginTop: 4, fontFamily: fonts.medium }}>{warning}</T>}
        </View>
        <Radio on={on} />
      </View>
    </Tap>
  );
}

// `wide`: the service areas, which get more room and a second line rather than a cut-off name.
function GStat({ value, label, wide }: { value: string; label: string; wide?: boolean }) {
  return (
    <View style={{ flex: wide ? 1.8 : 1 }}>
      <T variant="bodyStrong" numberOfLines={wide ? 2 : 1} style={{ fontFamily: fonts.semibold }}>{value}</T>
      <T variant="caption">{label}</T>
    </View>
  );
}

function Edit({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={12} accessibilityRole="button" style={styles.edit}>
      <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.forest }}>Edit</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 12, paddingHorizontal: space.gutter, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.line, ...shadow },
  error: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.dangerSoft, marginBottom: 10 },
  choice: { padding: 16, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  choiceOn: { borderColor: colors.forest, backgroundColor: colors.selected },
  choiceIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  includes: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  radioOn: { borderColor: colors.forest },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.forest },
  gStats: { flexDirection: 'row', gap: 10, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
  wd: { flex: 1, height: 26, borderRadius: 8, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  wdText: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted },
  size: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  sizeOff: { backgroundColor: colors.surfaceAlt, borderColor: colors.line },
  edit: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.sageSoft },
  addIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  check: { width: 22, height: 22, borderRadius: 7, borderWidth: 2, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.forest, borderColor: colors.forest },
  mainWide: { minWidth: 260 },
});
