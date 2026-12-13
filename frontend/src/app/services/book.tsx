import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateSlotPicker } from '@/components/bookings/DateSlotPicker';
import { InfoRow, Note, PriceBreakdown, PriceSkeleton, SelectPop, StepProgress } from '@/components/bookings/parts';
import { PhotoPicker } from '@/components/bookings/PhotoPicker';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Animated, EASE_OUT, presets, Rise, useReducedMotion } from '@/components/motion';
import { Avatar, Button, Card, ErrorState, Input, Loading, Pill, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { api, ApiError } from '@/lib/api';
import { cacheKey, prefetch, writeCache } from '@/lib/cache';
import { Booking, Catalog, dayLabel, Estimate, formatPKR, GardenerOption, GardenSize, SIZE_LABEL, slotStartMs } from '@/lib/bookings';
import { cityName, SPACE_META } from '@/lib/constants';
import { colors, fonts, motion, radius, shadow, space } from '@/theme';

const STEPS = ['Service', 'Gardener', 'Date & time', 'Address', 'Garden details', 'Price estimate', 'Review'];
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const NOTES_MAX = 500;

export default function BookService() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboardUp = useKeyboardVisible();
  const { user } = useAuth();
  const { service: preset } = useLocalSearchParams<{ service?: string }>();
  const catalog = useFetch<Catalog>('/bookings/services');
  const addresses = user?.addresses ?? [];
  const defaultAddress = addresses.find((a) => a.isDefault) ?? addresses[0];

  const [step, setStep] = useState(0);
  const [serviceId, setServiceId] = useState<string | null>(preset ?? null);
  const [gardener, setGardener] = useState<GardenerOption | null>(null); // null = any available gardener
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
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

  const address = addresses.find((a) => a.id === addressId) ?? null;
  const city = address?.city ?? defaultAddress?.city ?? user?.city ?? 'islamabad';
  const gardeners = useFetch<{ gardeners: GardenerOption[] }>('/bookings/gardeners', { city });
  const service = catalog.data?.services.find((s) => s.id === serviceId) ?? null;
  const gardenerId = gardener?.id ?? '';
  const outsideCity = !!gardener && !gardener.serviceAreas.includes(city);
  const slotDef = catalog.data?.slots.find((s) => s.id === slot);
  const cutoffHours = catalog.data?.changeCutoffHours ?? 12;
  const soon = !!date && !!slotDef && slotStartMs(date, slotDef.start) - Date.now() < cutoffHours * 3600000;

  // Keep the size valid for the chosen service.
  useEffect(() => {
    if (service && !service.sizes.includes(size)) setSize(service.sizes[0]);
  }, [service, size]);

  // A newly added address (from the address form) becomes the visit address.
  const addressCount = useRef(addresses.length);
  useEffect(() => {
    if (addresses.length > addressCount.current) setAddressId(addresses[addresses.length - 1].id);
    addressCount.current = addresses.length;
  }, [addresses]);

  // Free times for "any gardener" depend on the city, so a new city needs a new time.
  const lastCity = useRef(city);
  useEffect(() => {
    if (city === lastCity.current) return;
    lastCity.current = city;
    if (!gardenerId) {
      setDate(null);
      setSlot(null);
    }
  }, [city, gardenerId]);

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
  }, [step, quoteKey]);

  function back() {
    setError(null);
    if (step > 0) setStep(step - 1);
    else router.back();
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 0) return false;
      back();
      return true;
    });
    return () => sub.remove();
  });

  function problem(s: number): string | null {
    if (s === 0 && !service) return 'Please choose a service to continue.';
    if (s === 2 && !date) return 'Please choose a day for the visit.';
    if (s === 2 && !slot) return 'Please choose a time slot.';
    if (s === 3) {
      if (!address) return addresses.length ? 'Please choose the address for the visit.' : 'Please add the address for the visit.';
      if (outsideCity) return `${gardener!.name} doesn’t work in ${cityName(city)}. Choose another address or go back and pick another gardener.`;
      if (!date || !slot) return `Times differ in ${cityName(city)}. Please go back and pick a time again.`;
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
    for (let s = 0; s < 6; s++) {
      const p = problem(s);
      if (p) {
        setStep(s);
        return setError(p);
      }
    }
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
      router.replace({ pathname: '/services/success', params: { id: r.booking.id } });
    } catch (e: any) {
      // The slot was taken meanwhile: send them back to pick another time.
      if (e instanceof ApiError && e.status === 409 && !/already have a visit/.test(e.message)) {
        setSlot(null);
        setStep(2);
      }
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (!user) return null;

  const footer = (
    <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
      {error && (
        <Rise key={error} distance={6} duration={motion.base} style={styles.error}>
          <Ionicons name="alert-circle" size={17} color={colors.danger} />
          <T variant="caption" color={colors.danger} style={{ flex: 1, fontFamily: fonts.medium }}>{error}</T>
        </Rise>
      )}
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        {step > 0 && <Button title="Back" kind="outline" onPress={back} style={{ paddingHorizontal: 18 }} />}
        {step < STEPS.length - 1 ? (
          <Button title={step === 5 && estimate ? `Continue · ${formatPKR(estimate.total)}` : 'Continue'} iconRight="arrow-forward" onPress={next} style={{ flex: 1 }} disabled={!catalog.data} />
        ) : (
          <Button title={estimate ? `Confirm booking · ${formatPKR(estimate.total)}` : 'Confirm booking'} icon="checkmark-circle-outline" loading={submitting} onPress={confirm} style={{ flex: 1 }} />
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
                <Tap
                  onPressIn={() => prefetch('/bookings/days', { city })}
                  onPress={() => { setGardener(null); setDate(null); setSlot(null); }}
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
                {outsideCity && <Note tone="error" text={`${gardener!.name} doesn’t work in ${cityName(city)}, the city of your visit address. Pick any available gardener or someone below.`} />}
                {gardeners.loading && !gardeners.data ? (
                  <Loading variant="cards" count={2} />
                ) : gardeners.error && !gardeners.data ? (
                  <ErrorState message={gardeners.error} onRetry={gardeners.refresh} />
                ) : !gardeners.data?.gardeners.length ? (
                  <Note text={`No gardeners list ${cityName(city)} in their service areas yet. You can still send an open request.`} />
                ) : (
                  gardeners.data.gardeners.map((g, i) => {
                    const on = g.id === gardenerId;
                    return (
                      <Rise key={g.id} index={i + 1}>
                        <Tap
                          // Their free days load while the finger is down, so the next step opens filled in.
                          onPressIn={() => prefetch('/bookings/days', { gardenerId: g.id })}
                          onPress={() => { setGardener(g); setDate(null); setSlot(null); }}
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
                            <GStat value={g.serviceAreas.map(cityName).join(', ')} label="Areas" />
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
                target={gardenerId ? { gardenerId } : { city }}
                date={date}
                slot={slot}
                inset={space.gutter}
                onChange={(d, s) => {
                  setDate(d);
                  setSlot(s);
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
                      <Tap
                        onPress={() => { setAddressId(a.id); setError(null); }}
                        scaleTo={0.985}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        style={[styles.choice, on && styles.choiceOn]}
                      >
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
                            {outside && <T variant="caption" color={colors.danger} style={{ marginTop: 4, fontFamily: fonts.medium }}>{gardener!.name.split(' ')[0]} doesn’t work in {cityName(a.city)}</T>}
                          </View>
                          <Radio on={on} />
                        </View>
                      </Tap>
                    </Rise>
                  );
                })}
              </View>
              <Button title="Add a new address" icon="add" kind="outline" onPress={() => router.push('/settings/address-form')} style={{ marginTop: 16 }} />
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
              <PhotoPicker photos={photos} onChange={setPhotos} onBusy={setUploading} />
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
                {estimateError ? (
                  <Note tone="error" text={estimateError} />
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
                  <InfoRow icon={service?.icon ?? 'leaf-outline'} label="Service" value={service?.name ?? ''} sub={`About ${service?.durationHours} hours`} right={<Edit onPress={() => goTo(0)} />} />
                  <InfoRow icon="person-outline" label="Gardener" value={gardener?.name ?? 'Any available gardener'} sub={gardener ? `${gardener.experienceYears} yrs experience` : 'First to accept is assigned'} right={<Edit onPress={() => goTo(1)} />} />
                  <InfoRow icon="calendar-outline" label="When" value={date && slotDef ? `${dayLabel(date)}, ${slotDef.startLabel}` : ''} sub={slotDef?.label} right={<Edit onPress={() => goTo(2)} />} />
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
                {estimateError ? <Note tone="error" text={estimateError} /> : shownQuote ? <PriceBreakdown estimate={shownQuote.estimate} updating={!estimate} /> : <PriceSkeleton />}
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

function GStat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T variant="bodyStrong" numberOfLines={1} style={{ fontFamily: fonts.semibold }}>{value}</T>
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
});
