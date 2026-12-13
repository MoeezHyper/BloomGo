import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProgressBar } from '@/components/decor/bits';
import { DetailsStep, ElementsStep, EstimateStep, EventStep, ReviewStep, ThemeStep } from '@/components/decor/steps';
import { Gutter, Page, TopBar } from '@/components/layout';
import { AnimatedNumber, Rise } from '@/components/motion';
import { Button, EmptyState, ErrorState, Loading, T, typeStyles } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useToast } from '@/context/ToastContext';
import { api } from '@/lib/api';
import { cacheKey, fetchCached, readCache } from '@/lib/cache';
import { Catalog, daysUntil, defaultChoices, Draft, Estimate, fitChoices, Plan, planToDraft, pkr, ThemesResult, useCatalog } from '@/lib/decor';
import { colors, fonts, shadow } from '@/theme';

const STEPS = ['Event', 'Details', 'Theme', 'Decor', 'Estimate', 'Review'];

function defaultDate() {
  const d = new Date(Date.now() + 21 * 86400000);
  d.setHours(19, 0, 0, 0);
  return d.toISOString();
}

function newDraft(city: string): Draft {
  return { eventType: '', date: defaultDate(), city, venueType: 'banquet', venueName: '', guests: 150, area: 1800, budget: 0, themeId: '', elements: [], title: '', notes: '' };
}

const detailsOf = (d: Draft) => ({ eventType: d.eventType, date: d.date, city: d.city, venueType: d.venueType, guests: d.guests, area: d.area, budget: d.budget });

export default function PlanWizard() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { user } = useAuth();
  const { catalog, error: catError, retry: retryCatalog } = useCatalog();
  const [initial, setInitial] = useState<{ draft: Draft; originalDate?: string } | null>(id ? null : { draft: newDraft(user?.city || 'islamabad') });
  const [loadError, setLoadError] = useState<string | null>(null);

  // Editing usually starts from the plan screen, which has just loaded (and cached) this plan.
  const loadPlan = useCallback(() => {
    if (!id) return;
    setLoadError(null);
    const path = `/decor/plans/${id}`;
    const hit = readCache<{ plan: Plan }>(cacheKey(path));
    (hit?.fresh ? Promise.resolve(hit.data) : fetchCached<{ plan: Plan }>(path))
      .then(({ plan }) => setInitial({ draft: planToDraft(plan), originalDate: plan.date }))
      .catch((e) => setLoadError(e.message));
  }, [id]);
  useEffect(loadPlan, [loadPlan]);

  if (user?.role !== 'customer') {
    return (
      <Page>
        <TopBar title="Plan a ceremony" />
        <EmptyState icon="lock-closed-outline" title="For home owners" text="Only home owners can create decor plans." />
      </Page>
    );
  }
  if (catError || loadError) {
    return (
      <Page>
        <TopBar title={id ? 'Edit plan' : 'Plan a ceremony'} />
        <ErrorState message={(catError || loadError)!} onRetry={() => (catError ? retryCatalog() : loadPlan())} />
      </Page>
    );
  }
  if (!catalog || !initial) {
    return (
      <Page>
        <TopBar title={id ? 'Edit plan' : 'Plan a ceremony'} />
        <Gutter>
          <Loading variant="rows" count={6} />
        </Gutter>
      </Page>
    );
  }
  return <Wizard catalog={catalog} initial={initial.draft} originalDate={initial.originalDate} planId={id} />;
}

type Errors = Partial<Record<keyof Draft, string>>;

function Wizard({ catalog, initial, originalDate, planId }: { catalog: Catalog; initial: Draft; originalDate?: string; planId?: string }) {
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const keyboardUp = useKeyboardVisible();
  const [step, setStep] = useState(0);
  // An older plan may hold a style its event no longer offers (e.g. the Mehndi swing on a nikah).
  const [draft, setDraft] = useState<Draft>(() => (initial.eventType ? { ...initial, elements: fitChoices(catalog, initial.eventType, initial.elements) } : initial));
  const [guestsText, setGuestsText] = useState(String(initial.guests));
  const [areaText, setAreaText] = useState(String(initial.area));
  const [errors, setErrors] = useState<Errors>({});
  const [dirty, setDirty] = useState(false);
  // Until the home owner edits the decor, it follows the guests and area.
  const [elementsTouched, setElementsTouched] = useState(!!planId);
  const [saving, setSaving] = useState(false);

  const [themes, setThemes] = useState<{ key: string; data: ThemesResult | null; loading: boolean; error: string | null }>({ key: '', data: null, loading: false, error: null });
  const [est, setEst] = useState<{ data: Estimate | null; loading: boolean; error: string | null }>({ data: null, loading: false, error: null });
  const [estTick, setEstTick] = useState(0);
  // Results already worked out this session, so stepping back and forth (or undoing a change)
  // shows them instantly instead of asking the server again.
  const themeMemo = useRef(new Map<string, ThemesResult>());
  const estMemo = useRef(new Map<string, Estimate>());

  const set = useCallback(<K extends keyof Draft>(k: K, v: Draft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setDirty(true);
    setErrors((e) => ({ ...e, [k]: undefined }));
  }, []);

  // Guests and area are typed as text; keep the numbers in sync.
  useEffect(() => {
    setDraft((d) => ({ ...d, guests: Number(guestsText) || 0, area: Number(areaText) || 0 }));
  }, [guestsText, areaText]);

  const event = catalog.eventTypes.find((e) => e.id === draft.eventType);

  function chooseEvent(id: string) {
    if (id === draft.eventType) return;
    const ev = catalog.eventTypes.find((e) => e.id === id)!;
    setDraft((d) => ({
      ...d,
      eventType: id,
      budget: d.budget >= ev.budget.min && d.budget <= ev.budget.max && d.eventType ? d.budget : ev.budget.default,
      themeId: '',
      elements: defaultChoices(catalog, id, d.guests, d.area),
    }));
    setDirty(true);
    setElementsTouched(false);
    setErrors({});
  }

  // Theme suggestions follow the event details.
  const detailsKey = JSON.stringify(detailsOf(draft));
  const loadThemes = useCallback(async (force = false) => {
    const known = force ? undefined : themeMemo.current.get(detailsKey);
    if (known) {
      setThemes({ key: detailsKey, data: known, loading: false, error: null });
      return;
    }
    setThemes((t) => ({ ...t, loading: true, error: null }));
    try {
      const data = await api<ThemesResult>('/decor/themes', { method: 'POST', body: detailsOf(draft) });
      themeMemo.current.set(detailsKey, data);
      setThemes({ key: detailsKey, data, loading: false, error: null });
    } catch (e: any) {
      setThemes({ key: detailsKey, data: null, loading: false, error: e.message });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailsKey]);
  useEffect(() => {
    if (step >= 2 && themes.key !== detailsKey && !themes.loading) loadThemes();
  }, [step, detailsKey, themes.key, themes.loading, loadThemes]);

  // Live running total: re-estimate shortly after any change.
  const estKey = JSON.stringify({ ...detailsOf(draft), themeId: draft.themeId, elements: draft.elements });
  const estimating = step >= 2 && !!draft.themeId && draft.elements.length > 0;
  const lastTick = useRef(estTick);
  useEffect(() => {
    if (!estimating) return;
    const retry = lastTick.current !== estTick;
    lastTick.current = estTick;
    const known = retry ? undefined : estMemo.current.get(estKey);
    if (known) {
      setEst({ data: known, loading: false, error: null });
      return;
    }
    let live = true;
    setEst((e) => ({ ...e, loading: true }));
    const t = setTimeout(async () => {
      try {
        const r = await api<{ estimate: Estimate }>('/decor/estimate', { method: 'POST', body: JSON.parse(estKey) });
        estMemo.current.set(estKey, r.estimate);
        if (live) setEst({ data: r.estimate, loading: false, error: null });
      } catch (e: any) {
        if (live) setEst((s) => ({ ...s, loading: false, error: e.message }));
      }
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [estKey, estimating, estTick]);

  const theme = useMemo(() => themes.data?.themes.find((t) => t.id === draft.themeId), [themes.data, draft.themeId]);

  function validate(s: number): Errors {
    const e: Errors = {};
    if (s === 0 && !draft.eventType) e.eventType = 'Please choose an event type.';
    if (s === 1 && event) {
      const unchanged = originalDate && new Date(originalDate).getTime() === new Date(draft.date).getTime();
      if (!draft.date) e.date = 'Please choose the event date.';
      else if (daysUntil(draft.date) < 0 && !unchanged) e.date = 'The event date cannot be in the past.';
      if (!draft.guests || draft.guests < 10 || draft.guests > 3000) e.guests = 'Between 10 and 3,000.';
      if (!draft.area || draft.area < 200 || draft.area > 100000) e.area = 'Between 200 and 100,000.';
      if (draft.budget < event.budget.min || draft.budget > event.budget.max) e.budget = `Choose between ${pkr(event.budget.min)} and ${pkr(event.budget.max)}.`;
    }
    if (s === 2 && !draft.themeId) e.themeId = 'Please choose a theme to continue.';
    if (s === 3 && !draft.elements.length) e.elements = 'Choose at least one decor element.';
    return e;
  }

  const go = (to: number) => setStep(to);

  function next() {
    const e = validate(step);
    setErrors(e);
    if (Object.keys(e).length) {
      toast(Object.values(e)[0]!, 'error');
      return;
    }
    if (step === 1 && !elementsTouched) setDraft((d) => ({ ...d, elements: defaultChoices(catalog, d.eventType, d.guests, d.area) }));
    if (step === 4 && (!est.data || est.error)) {
      toast(est.error || 'Still working out the estimate…', 'info');
      return;
    }
    if (step < STEPS.length - 1) go(step + 1);
  }

  const back = useCallback(() => {
    if (step > 0) {
      go(step - 1);
      return true;
    }
    if (!dirty) {
      router.back();
      return true;
    }
    Alert.alert('Discard changes?', planId ? 'Your changes to this plan will be lost.' : 'This plan has not been saved yet.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ]);
    return true;
  }, [step, dirty, planId, router]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back]);

  async function save() {
    const all = [0, 1, 2, 3].reduce<Errors>((acc, s) => ({ ...acc, ...validate(s) }), {});
    if (Object.keys(all).length) {
      setErrors(all);
      toast(Object.values(all)[0]!, 'error');
      return;
    }
    setSaving(true);
    try {
      const body = { ...draft, title: draft.title.trim(), notes: draft.notes.trim(), venueName: draft.venueName.trim() };
      const r = planId
        ? await api<{ plan: Plan }>(`/decor/plans/${planId}`, { method: 'PUT', body })
        : await api<{ plan: Plan }>('/decor/plans', { method: 'POST', body });
      toast(planId ? 'Plan updated' : 'Decor plan saved');
      setDirty(false);
      if (planId) router.back();
      else router.replace(`/decor/${r.plan.id}`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const total = est.data?.total;
  const over = total != null && total > draft.budget;
  const showTotal = !!draft.themeId && total != null;
  const shown = showTotal ? total : draft.budget;
  // Kept outside the step's Page (which re-mounts per step) so the numbers glide between values.
  const footer = (
    <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
        <View style={{ flex: 1 }}>
          <T variant="caption">{showTotal ? (est.error && !est.loading ? 'Total (out of date)' : 'Running total') : 'Budget'}</T>
          {shown ? (
            <AnimatedNumber value={shown} format={pkr} style={[styles.total, { color: over ? colors.danger : colors.ink }]} />
          ) : (
            <T style={styles.total} color={colors.muted}>Not set</T>
          )}
        </View>
        {showTotal && (
          <View style={{ alignItems: 'flex-end' }}>
            {/* The number stays mounted while a new estimate loads, so it glides from the old value. */}
            {est.loading ? (
              <T variant="caption" color={colors.forest} style={{ fontFamily: fonts.semibold }}>Updating…</T>
            ) : (
              <T variant="caption">of {pkr(draft.budget)}</T>
            )}
            <AnimatedNumber
              value={Math.abs(draft.budget - total)}
              format={(n) => `${pkr(n)} ${over ? 'over' : 'left'}`}
              style={[typeStyles.caption, { fontFamily: fonts.semibold, color: over ? colors.danger : colors.forest }]}
            />
          </View>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {step > 0 && <Button title="Back" kind="secondary" icon="chevron-back" onPress={back} style={{ flex: 1 }} />}
        {step < STEPS.length - 1 ? (
          <Button title="Continue" iconRight="arrow-forward" onPress={next} style={{ flex: 2 }} />
        ) : (
          <Button title={planId ? 'Save changes' : 'Save plan'} icon="checkmark" onPress={save} loading={saving} style={{ flex: 2 }} />
        )}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Page key={step} keyboard contentStyle={{ paddingBottom: 190 + insets.bottom }}>
        <TopBar title={planId ? 'Edit plan' : 'Plan a ceremony'} onBack={back} />
        <Gutter>
          <ProgressBar step={step} total={STEPS.length} labels={STEPS} />
          {/* The Page re-mounts per step (back to the top), so each step rises in once. */}
          <Rise distance={14} style={{ marginTop: 22 }}>
            {step === 0 && <EventStep catalog={catalog} value={draft.eventType} onChange={chooseEvent} error={errors.eventType} />}
            {step === 1 && (
              <DetailsStep
                catalog={catalog}
                draft={draft}
                set={set}
                guestsText={guestsText}
                areaText={areaText}
                setGuestsText={(t) => {
                  setGuestsText(t);
                  setDirty(true);
                  setErrors((e) => ({ ...e, guests: undefined }));
                }}
                setAreaText={(t) => {
                  setAreaText(t);
                  setDirty(true);
                  setErrors((e) => ({ ...e, area: undefined }));
                }}
                errors={errors}
              />
            )}
            {step === 2 && (
              <ThemeStep
                result={themes.key === detailsKey ? themes.data : themeMemo.current.get(detailsKey) ?? null}
                loading={themes.loading || (themes.key !== detailsKey && !themeMemo.current.has(detailsKey))}
                error={themes.key === detailsKey ? themes.error : null}
                retry={() => loadThemes(true)}
                value={draft.themeId}
                onChange={(id) => set('themeId', id)}
                errorText={errors.themeId}
              />
            )}
            {step === 3 && <ElementsStep catalog={catalog} draft={draft} onChange={(list) => {
                  set('elements', list);
                  setElementsTouched(true);
                }} error={errors.elements} />}
            {step === 4 && <EstimateStep estimate={est.data} loading={est.loading} error={est.error} retry={() => setEstTick((n) => n + 1)} />}
            {step === 5 && <ReviewStep catalog={catalog} draft={draft} set={set} theme={theme} estimate={est.data} errors={errors} />}
          </Rise>
        </Gutter>
      </Page>
      {!keyboardUp && footer}
    </View>
  );
}

const styles = StyleSheet.create({
  total: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, color: colors.ink },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bg,
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    ...shadow,
  },
});
