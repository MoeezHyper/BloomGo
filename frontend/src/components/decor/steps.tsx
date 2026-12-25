// The steps of the ceremony decor planner wizard.
import { Ionicons } from '@expo/vector-icons';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { Pop, Rise } from '@/components/motion';
import { CityField, OptionCard } from '@/components/pickers';
import { Button, Card, EmptyState, ErrorState, Input, Loading, Pill, T, Tap } from '@/components/ui';
import { useWide } from '@/hooks/useWide';
import { cityName } from '@/lib/constants';
import {
  aOr,
  autoTitle,
  Catalog,
  Choice,
  DecorElement,
  Draft,
  ElementOption,
  Estimate,
  formatDateTime,
  num,
  optionsFor,
  pkr,
  suggestArea,
  suggestQty,
  ThemesResult,
  ThemeSuggestion,
} from '@/lib/decor';
import { colors, fonts, radius } from '@/theme';
import { BudgetStatus, CostBreakdown, ElementList, FlowerQuantities, flowerTotal, InfoRow, PaletteStrip, QtyStepper, ScoreBadge, SectionCard } from './bits';
import { BudgetPresets, budgetPresets, BudgetSlider, DateTimeField } from './fields';

const WEB = Platform.OS === 'web';
// Keeps only the digits, and ignores a change that would make the number too long.
const digitsUpTo = (t: string, max: number, set: (s: string) => void) => {
  const d = t.replace(/[^0-9]/g, '');
  if (d.length <= max) set(d);
};

type Errors = Partial<Record<'eventType' | 'date' | 'guests' | 'area' | 'budget' | 'themeId' | 'elements' | 'title', string>>;

export function StepIntro({ title, text }: { title: string; text: string }) {
  return (
    <View style={{ marginBottom: 18 }}>
      <T variant="title">{title}</T>
      <T variant="body" color={colors.muted} style={{ marginTop: 6 }}>{text}</T>
    </View>
  );
}

function Field({ label, hint, children, style }: { label: string; hint?: string; children: ReactNode; style?: object }) {
  return (
    <View style={[{ marginTop: 22 }, style]}>
      <T variant="subheading">{label}</T>
      {hint && <T variant="caption" style={{ marginTop: 2 }}>{hint}</T>}
      <View style={{ marginTop: 12 }}>{children}</View>
    </View>
  );
}

// ---------- 1. Event type ----------
export function EventStep({ catalog, value, onChange, error }: { catalog: Catalog; value: string; onChange: (id: string) => void; error?: string }) {
  const wide = useWide();
  return (
    <View>
      <StepIntro title="What are you celebrating?" text="We’ll suggest themes, flowers and decor that suit the occasion." />
      {/* Desktop: two columns, so all seven occasions fit on one screen. */}
      <View style={wide && styles.grid}>
      {catalog.eventTypes.map((e, i) => {
        const active = e.id === value;
        return (
          <Rise key={e.id} index={i} style={wide && styles.gridItem}>
            <Tap onPress={() => onChange(e.id)} scaleTo={0.98} hover={active ? 'none' : 'lift'} accessibilityRole="radio" style={[styles.eventRow, active && styles.activeCard, wide && styles.fill]} accessibilityState={{ selected: active }}>
              <View style={[styles.eventIcon, { backgroundColor: active ? colors.forest : colors.blush }]}>
                <Ionicons name={e.icon} size={20} color={active ? colors.white : colors.forest} />
              </View>
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{e.label}</T>
                <T variant="caption">{e.description}</T>
              </View>
              <Pop trigger={active}>
                <Ionicons name={active ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={active ? colors.forest : colors.faint} />
              </Pop>
            </Tap>
          </Rise>
        );
      })}
      </View>
      {!!error && <T variant="caption" color={colors.danger}>{error}</T>}
    </View>
  );
}

// ---------- 2. Details ----------
export function DetailsStep({
  catalog,
  draft,
  set,
  guestsText,
  areaText,
  setGuestsText,
  setAreaText,
  errors,
}: {
  catalog: Catalog;
  draft: Draft;
  set: <K extends keyof Draft>(k: K, v: Draft[K]) => void;
  guestsText: string;
  areaText: string;
  setGuestsText: (s: string) => void;
  setAreaText: (s: string) => void;
  errors: Errors;
}) {
  const ev = catalog.eventTypes.find((e) => e.id === draft.eventType)!;
  const venue = catalog.venueTypes.find((v) => v.id === draft.venueType);
  const guests = Number(guestsText) || 0;
  const suggested = guests >= 10 ? suggestArea(guests, venue) : 0;
  const wide = useWide();
  return (
    <View>
      <StepIntro title="Venue, guests and budget" text={`Tell us about your ${ev.label.toLowerCase()} so we can size the decor.`} />
      <View style={wide && { flexDirection: 'row', gap: 12 }}>
        <DateTimeField value={draft.date} onChange={(v) => set('date', v)} error={errors.date} style={wide && { flex: 1 }} />
        <CityField value={draft.city} onChange={(v) => set('city', v)} style={wide ? { flex: 1 } : { marginTop: 18 }} />
      </View>

      <Field label="Venue type">
        <View style={styles.grid2}>
          {catalog.venueTypes.map((v) => (
            <OptionCard key={v.id} icon={v.icon} title={v.label} hint={`~${v.sqFtPerGuest} sq ft a guest`} active={draft.venueType === v.id} onPress={() => set('venueType', v.id)} style={[styles.venueCard, wide && { width: '23.5%' }]} />
          ))}
        </View>
        <Input label="Venue name or address (optional)" icon="location-outline" placeholder="e.g. Family lawn, F-7/2" value={draft.venueName} onChangeText={(t) => set('venueName', t)} style={{ marginTop: 14 }} maxLength={120} />
      </Field>

      <Field label="Guests and space">
        {/* A browser can paste "1,500" into a field; maxLength would cut it to "1,50" before the comma is
            removed, so on web the length is checked after cleaning instead. */}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Input label="Guests" icon="people-outline" keyboardType="number-pad" value={guestsText} onChangeText={(t) => digitsUpTo(t, 4, setGuestsText)} error={errors.guests} style={{ flex: 1 }} maxLength={WEB ? undefined : 4} placeholder="150" />
          <Input label="Area (sq ft)" icon="resize-outline" keyboardType="number-pad" value={areaText} onChangeText={(t) => digitsUpTo(t, 6, setAreaText)} error={errors.area} style={{ flex: 1 }} maxLength={WEB ? undefined : 6} placeholder="2000" />
        </View>
        {suggested > 0 && String(suggested) !== areaText && (
          <Tap onPress={() => setAreaText(String(suggested))} style={styles.hint} scaleTo={0.98} accessibilityRole="button">
            <Ionicons name="bulb-outline" size={17} color={colors.forest} />
            <T variant="caption" color={colors.forest} style={{ flex: 1 }}>
              About {num(suggested)} sq ft suits {num(guests)} guests in {venue ? aOr(venue.label.toLowerCase()) : 'this venue'}. Tap to use it.
            </T>
          </Tap>
        )}
      </Field>

      <Field label="Decor budget" hint={`Typical for ${aOr(ev.label.toLowerCase())}: ${pkr(ev.budget.min)} to ${pkr(ev.budget.max)}`}>
        <Card>
          <Text style={styles.budget} accessibilityLiveRegion="polite">{pkr(draft.budget)}</Text>
          {guests >= 10 && <T variant="caption" center>About {pkr(draft.budget / guests)} per guest</T>}
          <View style={{ marginTop: 10 }}>
            <BudgetSlider min={ev.budget.min} max={ev.budget.max} value={draft.budget} onChange={(v) => set('budget', v)} />
          </View>
          <View style={{ marginTop: 12 }}>
            <BudgetPresets presets={budgetPresets(ev.budget.min, ev.budget.max, ev.budget.default)} value={draft.budget} onChange={(v) => set('budget', v)} />
          </View>
          <BudgetInput value={draft.budget} min={ev.budget.min} max={ev.budget.max} onChange={(v) => set('budget', v)} style={[{ marginTop: 16 }, wide && { width: 280 }]} />
        </Card>
        {!!errors.budget && !draft.budget && <T variant="caption" color={colors.danger} style={{ marginTop: 6 }}>{errors.budget}</T>}
      </Field>
    </View>
  );
}

// Type an exact amount (digits only; a pasted "Rs 2,50,000" becomes 250000). Follows the slider and presets.
function BudgetInput({ value, min, max, onChange, style }: { value: number; min: number; max: number; onChange: (v: number) => void; style?: object }) {
  const [text, setText] = useState(value ? String(value) : '');
  useEffect(() => {
    setText((t) => (Number(t) === value ? t : value ? String(value) : ''));
  }, [value]);
  const out = !!text && (value < min || value > max);
  return (
    <Input
      label="Or type an exact amount (Rs)"
      icon="cash-outline"
      keyboardType="number-pad"
      value={text}
      placeholder={String(min)}
      maxLength={WEB ? undefined : 8}
      onChangeText={(t) => {
        const d = t.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
        if (d.length > 8) return;
        setText(d);
        onChange(Number(d) || 0);
      }}
      error={out ? `Choose between ${pkr(min)} and ${pkr(max)}.` : null}
      style={style}
    />
  );
}

// ---------- 3. Themes ----------
export function ThemeCard({ theme, active, onPress, fill }: { theme: ThemeSuggestion; active: boolean; onPress: () => void; fill?: boolean }) {
  return (
    <Tap onPress={onPress} scaleTo={0.985} hover={active ? 'none' : 'lift'} accessibilityRole="radio" style={[styles.themeCard, active && styles.activeCard, fill && styles.fill]} accessibilityState={{ selected: active }}>
      <PaletteStrip colors={theme.palette} height={14} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 14 }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', gap: 6, marginBottom: theme.recommended || active ? 6 : 0 }}>
            {theme.recommended && <Pill label="Best match" icon="star" bg={colors.goldSoft} fg={colors.goldText} />}
            {active && (
              <Rise distance={4} duration={200}>
                <Pill label="Selected" icon="checkmark" bg={colors.forest} fg={colors.white} />
              </Rise>
            )}
          </View>
          <T variant="heading" style={{ fontSize: 20 }}>{theme.name}</T>
          <T variant="caption">{theme.subtitle}</T>
        </View>
        <ScoreBadge score={theme.score} />
      </View>
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
        {theme.palette.map((c) => (
          <View key={c} style={[styles.swatch, { backgroundColor: c }]} />
        ))}
      </View>
      <T variant="body" style={{ marginTop: 10 }}>{theme.mood}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
        {theme.flowers.map((f) => (
          <Pill key={f.slug} label={f.name} icon={f.inSeason ? 'leaf' : 'airplane-outline'} bg={f.inSeason ? colors.sageSoft : colors.surfaceAlt} fg={f.inSeason ? colors.forest : colors.muted} />
        ))}
      </View>
      <View style={{ marginTop: 10, gap: 4 }}>
        {theme.reasons.map((r) => (
          <View key={r} style={styles.reason}>
            <Ionicons name="checkmark" size={15} color={colors.forest} style={{ marginTop: 2 }} />
            <T variant="caption" color={colors.text} style={{ flex: 1 }}>{r}</T>
          </View>
        ))}
        {theme.warnings.map((r) => (
          <View key={r} style={styles.reason}>
            <Ionicons name="alert-circle-outline" size={15} color={colors.terracotta} style={{ marginTop: 2 }} />
            <T variant="caption" color={colors.text} style={{ flex: 1 }}>{r}</T>
          </View>
        ))}
      </View>
    </Tap>
  );
}

export function ThemeStep({
  result,
  loading,
  error,
  retry,
  value,
  onChange,
  errorText,
}: {
  result: ThemesResult | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
  value: string;
  onChange: (id: string) => void;
  errorText?: string;
}) {
  const wide = useWide();
  return (
    <View>
      <StepIntro
        title="Choose a theme"
        text={result ? `Ranked for your event, ${pkr(result.perGuest)} per guest and what’s in season in ${result.city.name} in ${result.monthName}.` : 'Ranked for your event, budget and the season.'}
      />
      {!!errorText && <T variant="caption" color={colors.danger} style={{ marginBottom: 10 }}>{errorText}</T>}
      {loading && !result ? (
        <Loading label="Matching themes to your event…" />
      ) : error ? (
        <ErrorState message={error} onRetry={retry} />
      ) : (
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', gap: 14 }}>
            <View style={styles.reason}>
              <Ionicons name="leaf" size={13} color={colors.forest} />
              <T variant="caption">In season</T>
            </View>
            <View style={styles.reason}>
              <Ionicons name="airplane-outline" size={13} color={colors.muted} />
              <T variant="caption">Cold-stored or imported</T>
            </View>
          </View>
          <View style={wide ? [styles.grid, { rowGap: 14 }] : { gap: 14 }}>
            {result?.themes.map((t, i) => (
              <Rise key={t.id} index={i} style={wide && styles.gridItem}>
                <ThemeCard theme={t} active={t.id === value} onPress={() => onChange(t.id)} fill={wide} />
              </Rise>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

// ---------- 4. Stage, entrance and decor ----------
function ElementCard({ el, eventType, preferred, choice, guests, area, onChange }: { el: DecorElement; eventType: string; preferred?: string; choice?: Choice; guests: number; area: number; onChange: (c: Choice | null) => void }) {
  const on = !!choice;
  // Only the styles offered for this event (the Mehndi swing is for a mehndi only).
  const options = optionsFor(el, eventType);
  const opt = options.find((o) => o.id === choice?.option);
  const suggested = suggestQty(el, opt, guests, area);
  const countable = el.max > el.min;
  // Turned on: the style suggested for this event, else the cheapest. Turned off and on again: as it was.
  const first = options.find((o) => o.id === preferred) ?? options.reduce<ElementOption | undefined>((a, b) => (a && a.price <= b.price ? a : b), undefined);
  const last = useRef(choice);
  if (choice) last.current = choice;
  const wide = useWide();
  if (!first) return null;
  return (
    <Card style={[{ marginBottom: 12 }, on && { borderColor: colors.forest }]}>
      <Tap
        onPress={() => onChange(on ? null : last.current ?? { key: el.key, option: first.id, qty: suggestQty(el, first, guests, area) })}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
        scaleTo={0.99}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
      >
        <View style={[styles.eventIcon, { backgroundColor: on ? colors.forest : colors.blush }]}>
          <Ionicons name={el.icon} size={19} color={on ? colors.white : colors.forest} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong">{el.label}</T>
          <T variant="caption">{el.description}</T>
        </View>
        <Pop trigger={on}>
          <View style={[styles.toggle, on && { backgroundColor: colors.forest, borderColor: colors.forest }]}>
            <Ionicons name={on ? 'checkmark' : 'add'} size={16} color={on ? colors.white : colors.forest} />
          </View>
        </Pop>
      </Tap>
      {on && choice && (
        <Rise distance={6} duration={240} style={{ marginTop: 14 }}>
          {/* Desktop: the styles side by side as small cards; phones: one row each. */}
          <View style={wide && { flexDirection: 'row', gap: 8, marginBottom: 8 }}>
          {options.map((o) => {
            const active = o.id === choice.option;
            const pick = () => onChange({ ...choice, option: o.id, qty: o.suggest || opt?.suggest ? suggestQty(el, o, guests, area) : choice.qty });
            if (wide) {
              return (
                <Tap key={o.id} onPress={pick} style={[styles.optRow, styles.optCol, active && styles.optActive]} scaleTo={0.99} hover="chip" accessibilityRole="radio" accessibilityState={{ selected: active }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
                    <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={19} color={active ? colors.forest : colors.faint} />
                    <T variant="label" color={colors.forest} style={{ marginLeft: 'auto' }}>{pkr(o.price)}</T>
                  </View>
                  <T variant="label" color={colors.ink} style={{ marginTop: 8 }}>{o.label}</T>
                  <T variant="caption">{o.size}</T>
                </Tap>
              );
            }
            return (
              <Tap key={o.id} onPress={pick} style={[styles.optRow, active && styles.optActive]} scaleTo={0.99} hover="chip" accessibilityRole="radio" accessibilityState={{ selected: active }}>
                <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={19} color={active ? colors.forest : colors.faint} />
                <View style={{ flex: 1 }}>
                  <T variant="label" color={colors.ink}>{o.label}</T>
                  <T variant="caption">{o.size}</T>
                </View>
                <T variant="label" color={colors.forest}>{pkr(o.price)}</T>
              </Tap>
            );
          })}
          </View>
          {countable && (
            <View style={styles.qtyRow}>
              <View style={{ flex: 1 }}>
                <T variant="label" color={colors.ink}>Quantity ({el.unit})</T>
                {suggested !== choice.qty ? (
                  <Tap onPress={() => onChange({ ...choice, qty: suggested })} haptic={false} scaleTo={0.98} accessibilityRole="button">
                    <T variant="caption" color={colors.forest}>Suggested {num(suggested)} · tap to use</T>
                  </Tap>
                ) : (
                  <T variant="caption">Sized for your event</T>
                )}
              </View>
              <QtyStepper label={el.label} value={choice.qty} min={el.min} max={el.max} onChange={(qty) => onChange({ ...choice, qty })} />
            </View>
          )}
          <T variant="caption" style={{ marginTop: 8, textAlign: 'right' }}>
            Setup <T variant="caption" color={colors.ink} style={{ fontFamily: fonts.semibold }}>{pkr((opt?.price ?? 0) * choice.qty)}</T> + flowers
          </T>
        </Rise>
      )}
    </Card>
  );
}

const GROUPS: { key: DecorElement['group']; title: string }[] = [
  { key: 'stage', title: 'Stage' },
  { key: 'entrance', title: 'Entrance and walkway' },
  { key: 'decor', title: 'Room, tables and extras' },
];

export function ElementsStep({ catalog, draft, onChange, error }: { catalog: Catalog; draft: Draft; onChange: (list: Choice[]) => void; error?: string }) {
  const list = catalog.elements.filter((e) => !e.events || e.events.includes(draft.eventType));
  const defaults = new Map(catalog.eventTypes.find((e) => e.id === draft.eventType)?.defaults);
  let n = 0;
  const update = (el: DecorElement, c: Choice | null) => {
    const rest = draft.elements.filter((x) => x.key !== el.key);
    onChange(c ? [...rest, c].sort((a, b) => catalog.elements.findIndex((e) => e.key === a.key) - catalog.elements.findIndex((e) => e.key === b.key)) : rest);
  };
  return (
    <View>
      <StepIntro title="Stage and entrance decor" text="Pick the pieces you want. Prices cover structure, fabric and props; flowers are added in the estimate." />
      {!!error && <T variant="caption" color={colors.danger} style={{ marginBottom: 10 }}>{error}</T>}
      {GROUPS.map((g) => {
        const items = list.filter((e) => e.group === g.key);
        if (!items.length) return null;
        return (
          <View key={g.key} style={{ marginBottom: 8 }}>
            <T variant="eyebrow" style={{ marginBottom: 10, marginTop: 6 }}>{g.title}</T>
            {items.map((el) => (
              <Rise key={el.key} index={n++}>
                <ElementCard el={el} eventType={draft.eventType} preferred={defaults.get(el.key)} choice={draft.elements.find((c) => c.key === el.key)} guests={draft.guests} area={draft.area} onChange={(c) => update(el, c)} />
              </Rise>
            ))}
          </View>
        );
      })}
    </View>
  );
}

// ---------- 5. Estimate ----------
export function EstimateStep({ estimate, loading, error, retry }: { estimate: Estimate | null; loading: boolean; error: string | null; retry: () => void }) {
  return (
    <View>
      <StepIntro title="Flowers and costs" text="Quantities are worked out from your guests, space and chosen decor, with 10% spare petals." />
      {!estimate && loading ? (
        <Loading label="Working out flowers and costs…" />
      ) : error && !estimate ? (
        <ErrorState message={error} onRetry={retry} />
      ) : estimate ? (
        <View>
          {!!error && !loading && (
            <View style={styles.stale}>
              <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong" color={colors.danger}>Estimate out of date</T>
                <T variant="caption">{error}</T>
              </View>
              <Button title="Retry" icon="refresh" kind="secondary" small onPress={retry} />
            </View>
          )}
          {loading && (
            <View style={styles.updating}>
              <ActivityIndicator size="small" color={colors.forest} />
              <T variant="caption" color={colors.forest} style={{ fontFamily: fonts.semibold }}>Updating the estimate…</T>
            </View>
          )}
          <View>
            <BudgetStatus estimate={estimate} />
            <SectionCard title="Flower and petal estimate" icon="flower-outline" right={flowerTotal(estimate)}>
              <FlowerQuantities estimate={estimate} />
            </SectionCard>
            <SectionCard title="Cost breakdown" icon="receipt-outline">
              <CostBreakdown estimate={estimate} />
            </SectionCard>
          </View>
        </View>
      ) : (
        <EmptyState icon="calculator-outline" title="Nothing to estimate yet" text="Choose a theme and at least one decor element." />
      )}
    </View>
  );
}

// ---------- 6. Review ----------
export function ReviewStep({
  catalog,
  draft,
  set,
  theme,
  estimate,
  errors,
}: {
  catalog: Catalog;
  draft: Draft;
  set: <K extends keyof Draft>(k: K, v: Draft[K]) => void;
  theme: ThemeSuggestion | undefined;
  estimate: Estimate | null;
  errors: Errors;
}) {
  const ev = catalog.eventTypes.find((e) => e.id === draft.eventType);
  const venue = catalog.venueTypes.find((v) => v.id === draft.venueType);
  // Same default name the server gives a plan saved without one.
  const defaultTitle = draft.date ? autoTitle(ev?.label ?? 'Event', draft.date) : `${ev?.label ?? 'Event'} decor`;

  return (
    <View>
      <StepIntro title="Review and save" text="Give your plan a name. You can edit it, duplicate it or send it to a decorator later." />
      <Input label="Plan name" icon="bookmark-outline" placeholder={defaultTitle} value={draft.title} onChangeText={(t) => set('title', t)} maxLength={80} error={errors.title} />
      <Card style={{ marginTop: 16 }}>
        {theme && (
          <View style={{ marginBottom: 6 }}>
            <PaletteStrip colors={theme.palette} height={12} />
            <T variant="heading" style={{ fontSize: 20, marginTop: 12 }}>{theme.name}</T>
            <T variant="caption">{theme.flowers.map((f) => f.name).join(', ')}</T>
          </View>
        )}
        <InfoRow icon={(ev?.icon ?? 'sparkles-outline') as any} label="Event" value={ev?.label ?? ''} />
        <InfoRow icon="calendar-outline" label="When" value={draft.date ? formatDateTime(draft.date) : '—'} />
        <InfoRow icon="location-outline" label="Where" value={`${venue?.label ?? ''}, ${cityName(draft.city)}`} />
        <InfoRow icon="people-outline" label="Guests" value={`${num(draft.guests)} · ${num(draft.area)} sq ft`} />
        <InfoRow icon="wallet-outline" label="Budget" value={pkr(draft.budget)} last />
      </Card>
      {estimate && (
        <SectionCard title="Decor" icon="easel-outline">
          <ElementList estimate={estimate} />
          <View style={{ marginTop: 12 }}>
            <BudgetStatus estimate={{ ...estimate, suggestions: [] }} />
          </View>
        </SectionCard>
      )}
      <Input
        label="Notes for your decorator (optional)"
        placeholder="Colours to avoid, timings, family traditions…"
        multiline
        value={draft.notes}
        onChangeText={(t) => set('notes', t)}
        maxLength={1000}
        style={{ marginTop: 18 }}
      />
      <T variant="caption" color={draft.notes.length >= 950 ? colors.terracotta : colors.muted} style={{ textAlign: 'right', marginTop: 4, fontVariant: ['tabular-nums'] }}>{draft.notes.length}/1000</T>
    </View>
  );
}

const styles = StyleSheet.create({
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1.2,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    marginBottom: 10,
  },
  activeCard: { borderColor: colors.forest, backgroundColor: '#FBFDFB' },
  eventIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  gridItem: { width: '49%' },
  fill: { flexGrow: 1 },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  // flex: 0 becomes CSS `flex: 0 1 0%` on web, whose zero basis overrides the width and squeezes
  // each card to one letter wide; -1 keeps the 48% width there (grow 0, basis auto).
  venueCard: { flex: Platform.OS === 'web' ? -1 : 0, width: '48%', minHeight: 0 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.sageSoft },
  budget: { fontFamily: fonts.serif, fontSize: 34, lineHeight: 42, color: colors.ink, textAlign: 'center', fontVariant: ['tabular-nums'] },
  themeCard: { padding: 16, borderRadius: radius.lg, borderWidth: 1.2, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  swatch: { width: 28, height: 28, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)' },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  toggle: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.2, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, marginBottom: 8 },
  optCol: { flex: 1, flexDirection: 'column', alignItems: 'flex-start', gap: 0, marginBottom: 0 },
  optActive: { borderColor: colors.forest, backgroundColor: colors.sageSoft },
  updating: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  stale: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 12, borderRadius: radius.md, backgroundColor: colors.dangerSoft },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
});
