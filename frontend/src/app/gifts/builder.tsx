import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, ScrollView, type ScrollViewInstance, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LiveBouquetPreview } from '@/components/gifts/BouquetPreview';
import { PriceBreakdown } from '@/components/gifts/parts';
import { Gutter, Sheet, TopBar } from '@/components/layout';
import { Animated, AnimatedNumber, Pop, presets } from '@/components/motion';
import { Button, Chip, ErrorState, IconButton, Img, Input, Loading, Pill, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { api } from '@/lib/api';
import { COLOR_SWATCH } from '@/lib/constants';
import { capitalise, DEFAULT_DESIGN, Design, formatPKR, GiftOrder, loadCachedFirst, Quote, sameDesign, SavedDesign, setGiftDraft, stemTotal, Template, useGiftCatalog } from '@/lib/gifts';
import { colors, fonts, radius, space } from '@/theme';

const WRAP_SWATCH: Record<string, string> = { kraft: '#CFA676', pastel: '#F1D2CB', 'luxe-black': '#24282D', 'jute-lace': '#B8925E', vase: '#D4E6EC', basket: '#BC8D55' };
const RIBBON_HEX: Record<string, string> = { ivory: '#F1E8D8', blush: '#E8B4AC', red: '#B3303B', sage: '#94AF92', gold: '#C9A04F', black: '#25282C' };

export default function Builder() {
  const params = useLocalSearchParams<{ template?: string; design?: string; order?: string }>();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { user } = useAuth();
  const { catalog, error: catalogError, reload: reloadCatalog } = useGiftCatalog();
  const fromSource = !!(params.template || params.design || params.order);
  const [design, setDesign] = useState<Design | null>(fromSource ? null : DEFAULT_DESIGN);
  const [source, setSource] = useState<{ template: string | null; title: string; design?: Design }>({ template: null, title: 'Custom bouquet' });
  const [savedId, setSavedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [showPrice, setShowPrice] = useState(false);
  const [saving, setSaving] = useState(false);
  const seq = useRef(0);
  const savingRef = useRef(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // Stable ids for the flower lines, so added/removed rows animate as themselves.
  const idSeq = useRef(0);
  const lineIds = useRef<string[]>([]);
  if (design && lineIds.current.length !== design.lines.length) lineIds.current = design.lines.map(() => `line${idSeq.current++}`);

  const [kb, setKb] = useState(0);

  // The keyboard draws over the screen, so make room under the list and bring the
  // design name (the only field, and the last thing in the list) above it.
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setKb(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKb(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  useEffect(() => {
    if (!kb) return;
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [kb]);

  const defaultAddress = user?.addresses.find((a) => a.isDefault) ?? user?.addresses[0];
  const city = defaultAddress?.city ?? user?.city ?? 'islamabad';

  async function loadSource() {
    setLoadError(null);
    try {
      // Templates, saved designs and orders were usually just on screen, so they come from the cache.
      if (params.template) {
        const { template } = await loadCachedFirst<{ template: Template }>(`/gifts/templates/${params.template}`);
        setDesign(template.design);
        setSource({ template: template.slug, title: template.name, design: template.design });
      } else if (params.design) {
        const { design: d } = await loadCachedFirst<{ design: SavedDesign }>(`/gifts/designs/${params.design}`);
        setDesign(d.design);
        setName(d.name);
        setSavedId(d.id);
        setSource({ template: null, title: d.name });
      } else if (params.order) {
        const { order } = await loadCachedFirst<{ order: GiftOrder }>(`/gifts/orders/${params.order}`);
        setDesign(order.design);
        setSource({ template: order.template, title: order.title, design: order.design });
      }
    } catch (e: any) {
      setLoadError(e.message);
    }
  }

  useEffect(() => {
    if (fromSource) loadSource();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live price from the server, debounced while the design changes.
  useEffect(() => {
    if (!design) return;
    const id = ++seq.current;
    setQuoting(true);
    const t = setTimeout(async () => {
      try {
        const r = await api<{ quote: Quote }>('/gifts/quote', { method: 'POST', body: { design, city } });
        if (id === seq.current) {
          setQuote(r.quote);
          setQuoteError(null);
        }
      } catch (e: any) {
        if (id === seq.current) setQuoteError(e.message);
      } finally {
        if (id === seq.current) setQuoting(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [design, city]);

  if (!design || !catalog) {
    const err = loadError ?? (!catalog ? catalogError : null);
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 8 }}>
        <TopBar title="Bouquet builder" />
        {err ? (
          <ErrorState message={err} onRetry={() => (loadError ? loadSource() : reloadCatalog())} />
        ) : (
          <Gutter>
            <Loading variant="detail" />
          </Gutter>
        )}
      </View>
    );
  }

  const { limits } = catalog;
  const total = stemTotal(design);
  const stemProblem = total < limits.minStems ? `Add at least ${limits.minStems} stems.` : total > limits.maxStems ? `Keep it to ${limits.maxStems} stems or fewer.` : null;
  const flowerOf = (slug: string) => catalog.flowers.find((f) => f.slug === slug);
  const update = (patch: Partial<Design>) => setDesign((d) => (d ? { ...d, ...patch } : d));
  const setLine = (i: number, patch: Partial<Design['lines'][number]>) => update({ lines: design.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });

  function step(i: number, by: number) {
    const l = design!.lines[i]!;
    const next = Math.max(1, l.count + by);
    if (by > 0 && total + (next - l.count) > limits.maxStems) {
      const room = limits.maxStems - total;
      if (room <= 0) return toast(`A bouquet can have up to ${limits.maxStems} stems.`, 'info');
      return setLine(i, { count: l.count + room });
    }
    setLine(i, { count: next });
  }

  function removeLine(i: number) {
    if (design!.lines.length === 1) return toast('Keep at least one flower in your bouquet.', 'info');
    lineIds.current = lineIds.current.filter((_, j) => j !== i);
    update({ lines: design!.lines.filter((_, j) => j !== i) });
  }

  function addFlower(slug: string) {
    const f = flowerOf(slug)!;
    const used = design!.lines.filter((l) => l.flower === slug).map((l) => l.color);
    const color = f.colors.find((c) => !used.includes(c));
    if (!color) return toast(`All ${f.name.toLowerCase()} colours are already in your bouquet.`, 'info');
    const room = limits.maxStems - total;
    if (room < 1) return toast(`A bouquet can have up to ${limits.maxStems} stems.`, 'info');
    lineIds.current = [...lineIds.current, `line${idSeq.current++}`];
    update({ lines: [...design!.lines, { flower: slug, color, count: Math.min(5, room) }] });
    setAdding(false);
  }

  const toggleGreenery = (k: string) => update({ greenery: design.greenery.includes(k) ? design.greenery.filter((g) => g !== k) : [...design.greenery, k] });

  async function storeDesign(n: string, id: string | null) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const body = { name: n, design };
      const r = id
        ? await api<{ design: SavedDesign }>(`/gifts/designs/${id}`, { method: 'PATCH', body })
        : await api<{ design: SavedDesign }>('/gifts/designs', { method: 'POST', body });
      setSavedId(r.design.id);
      toast(id ? `Updated “${n}” in your designs` : `Saved to your designs as “${n}”`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function saveDesign() {
    if (savingRef.current) return;
    const n = (name.trim() || source.title).slice(0, 40);
    if (n.length < 2) return toast('Give your design a name first.', 'error');
    if (!savedId) return storeDesign(n, null);
    Alert.alert('Update your saved design?', 'Replace the saved version with these changes, or keep both.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Save as new', onPress: () => storeDesign(n, null) },
      { text: 'Update', onPress: () => storeDesign(n, savedId) },
    ]);
  }

  // The checkout shows the same title the order will be saved with.
  function proceed() {
    const n = name.trim();
    const asTemplate = !!source.template && !!source.design && sameDesign(design!, source.design);
    const title = n || (asTemplate || !source.template ? source.title : 'Custom bouquet');
    setGiftDraft({ design: { ...design!, name: title }, template: asTemplate ? source.template : null, title });
    router.push('/gifts/checkout');
  }

  const stageH = Math.min(270, Math.max(200, height * 0.3));
  const valid = !stemProblem && !quoteError && !!quote;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 8 }}>
        <TopBar title="Bouquet builder" right={<IconButton icon="bookmark-outline" onPress={saveDesign} />} />
      </View>
      <View style={[styles.stage, { height: stageH }]}>
        {/* A small lift when a flower is added or removed; every change cross-fades in. */}
        <Pop trigger={design.lines.length} scale={1.04}>
          <LiveBouquetPreview design={design} width={stageH / 1.1} />
        </Pop>
        <Pill label={`${total} stems`} icon="flower-outline" bg={colors.surface} style={styles.stageTagLeft} />
        <Pill label={catalog.sizes.find((s) => s.key === design.size)?.name ?? ''} bg={colors.surface} style={styles.stageTagRight} />
      </View>

      <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={{ padding: space.gutter, paddingBottom: kb ? kb + 24 : 150 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Section title="Flowers" hint={`${total} of ${limits.maxStems} stems · hold + or − to change by 5`}>
          {design.lines.map((l, i) => {
            const f = flowerOf(l.flower);
            return (
              <Animated.View key={lineIds.current[i]} entering={presets.enterUp} exiting={presets.exit} layout={presets.layout} style={styles.line}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  {f && <Img src={f.image} style={styles.lineImg} />}
                  <View style={{ flex: 1 }}>
                    <T variant="subheading">{f?.name ?? capitalise(l.flower)}</T>
                    <T variant="caption">{f ? `${formatPKR(f.stemPrice)} a stem` : ''}</T>
                  </View>
                  <View style={styles.stepper}>
                    <Tap onPress={() => step(i, -1)} onLongPress={() => step(i, -5)} style={styles.stepBtn} scaleTo={0.85} accessibilityLabel={`Fewer ${f?.name ?? l.flower}`}>
                      <Ionicons name="remove" size={18} color={colors.forest} />
                    </Tap>
                    <Pop trigger={l.count} scale={1.15}>
                      <T style={styles.count}>{l.count}</T>
                    </Pop>
                    <Tap onPress={() => step(i, 1)} onLongPress={() => step(i, 5)} style={styles.stepBtn} scaleTo={0.85} accessibilityLabel={`More ${f?.name ?? l.flower}`}>
                      <Ionicons name="add" size={18} color={colors.forest} />
                    </Tap>
                  </View>
                  <IconButton icon="close" size={32} color={colors.muted} onPress={() => removeLine(i)} accessibilityLabel={`Remove ${f?.name ?? l.flower}`} />
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 12 }}>
                  {(f?.colors ?? [l.color]).map((c) => (
                    <Chip key={c} label={capitalise(c)} swatch={COLOR_SWATCH[c]} active={l.color === c} tone="sage" onPress={() => setLine(i, { color: c })} />
                  ))}
                </ScrollView>
              </Animated.View>
            );
          })}
          {stemProblem && <T variant="caption" color={colors.danger} style={{ marginTop: 4 }}>{stemProblem}</T>}
          <Button
            title={design.lines.length >= limits.maxLines ? `Up to ${limits.maxLines} flower choices` : 'Add a flower'}
            icon="add"
            kind="outline"
            small
            disabled={design.lines.length >= limits.maxLines}
            onPress={() => setAdding(true)}
            style={{ marginTop: 12, alignSelf: 'flex-start' }}
          />
        </Section>

        <Section title="Greenery & fillers" hint="Optional, mix as many as you like">
          <View style={styles.wrapRow}>
            {catalog.greenery.map((g) => (
              <Chip key={g.key} label={`${g.name} · ${formatPKR(g.price)}`} icon="leaf-outline" active={design.greenery.includes(g.key)} onPress={() => toggleGreenery(g.key)} />
            ))}
          </View>
        </Section>

        <Section title="Wrapping">
          <View style={styles.grid}>
            {catalog.wrappings.map((w) => {
              const active = design.wrapping === w.key;
              return (
                <Tap key={w.key} onPress={() => update({ wrapping: w.key })} scaleTo={0.96} style={[styles.option, active && styles.optionActive]}>
                  <View style={[styles.wrapSwatch, { backgroundColor: WRAP_SWATCH[w.key] ?? colors.surfaceAlt }]} />
                  <T variant="label" color={colors.ink} numberOfLines={1} style={{ marginTop: 8 }}>{w.name}</T>
                  <T variant="caption" numberOfLines={1}>{formatPKR(w.price)}</T>
                </Tap>
              );
            })}
          </View>
        </Section>

        <Section title="Ribbon" hint={catalog.ribbons.find((r) => r.key === design.ribbon)?.name}>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
            {catalog.ribbons.map((r) => {
              const active = design.ribbon === r.key;
              return (
                <Tap key={r.key} onPress={() => update({ ribbon: r.key })} scaleTo={0.88} style={[styles.ribbon, active && { borderColor: colors.forest }]} accessibilityLabel={`${r.name} ribbon`} accessibilityState={{ selected: active }}>
                  <Pop trigger={active} scale={1.12}>
                    <View style={[styles.ribbonDot, { backgroundColor: RIBBON_HEX[r.key] ?? r.hex }]}>
                      {active && <Ionicons name="checkmark" size={16} color={r.key === 'ivory' || r.key === 'blush' ? colors.forest : colors.white} />}
                    </View>
                  </Pop>
                </Tap>
              );
            })}
          </View>
        </Section>

        <Section title="Size">
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {catalog.sizes.map((s) => {
              const active = design.size === s.key;
              return (
                <Tap key={s.key} onPress={() => update({ size: s.key })} scaleTo={0.96} style={[styles.option, { flex: 1 }, active && styles.optionActive]}>
                  <T variant="subheading">{s.name}</T>
                  <T variant="caption" numberOfLines={2} style={{ minHeight: 36 }}>{s.hint}</T>
                  <T variant="label" color={colors.forest}>{s.price ? `+ ${formatPKR(s.price)}` : 'Included'}</T>
                </Tap>
              );
            })}
          </View>
        </Section>

        <Section title="Name this design" hint="Optional">
          <Input icon="pricetag-outline" placeholder={source.title} value={name} onChangeText={setName} maxLength={40} />
          <Button title="Save to my designs" icon="bookmark-outline" kind="secondary" small loading={saving} onPress={saveDesign} style={{ marginTop: 12, alignSelf: 'flex-start' }} />
        </Section>
      </ScrollView>

      {!kb && (
        <View style={[styles.bar, { paddingBottom: insets.bottom + 12 }]}>
          <Tap onPress={() => quote && setShowPrice(true)} haptic={false} scaleTo={0.98} style={{ flex: 1 }}>
            {quoteError ? (
              <T variant="caption" color={colors.danger} numberOfLines={3}>{quoteError}</T>
            ) : (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {quote ? <AnimatedNumber value={quote.bouquet} format={formatPKR} style={styles.price} /> : <T style={styles.price} color={colors.muted}>—</T>}
                  {quoting && <ActivityIndicator size="small" color={colors.forest} />}
                </View>
                <T variant="caption" numberOfLines={1}>
                  {quote ? `+ ${formatPKR(quote.deliveryFee)} delivery · ` : ''}
                  <T variant="caption" color={colors.forest} style={{ fontFamily: fonts.semibold }}>Details</T>
                </T>
              </>
            )}
          </Tap>
          <Button title="Continue" iconRight="arrow-forward" onPress={proceed} disabled={!valid} />
        </View>
      )}

      <Sheet visible={adding} onClose={() => setAdding(false)} title="Add a flower">
        <T variant="caption" style={{ marginBottom: 10 }}>Stems that hold well in a bouquet. Prices are per stem.</T>
        {catalog.flowers.map((f) => (
          <Tap key={f.slug} onPress={() => addFlower(f.slug)} scaleTo={0.98} style={styles.pick}>
            <Img src={f.image} style={styles.pickImg} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">{f.name}</T>
              <T variant="caption" numberOfLines={1}>{f.localName !== f.name ? `${f.localName} · ` : ''}{formatPKR(f.stemPrice)} a stem</T>
              <View style={{ flexDirection: 'row', gap: 4, marginTop: 6 }}>
                {f.colors.map((c) => (
                  <View key={c} style={[styles.dot, { backgroundColor: COLOR_SWATCH[c] }]} />
                ))}
              </View>
            </View>
            <Ionicons name="add-circle-outline" size={24} color={colors.forest} />
          </Tap>
        ))}
      </Sheet>

      <Sheet visible={showPrice} onClose={() => setShowPrice(false)} title="Price breakdown">
        {quote && <PriceBreakdown quote={quote} />}
        <T variant="caption" style={{ marginTop: 10 }}>Delivery is worked out for your default city. You can change the address and add extras at checkout.</T>
      </Sheet>
    </View>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ marginBottom: 26 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
        <T variant="heading" style={{ fontSize: 20 }}>{title}</T>
        {hint && <T variant="caption" numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>{hint}</T>}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { marginHorizontal: space.gutter, borderRadius: radius.xl, backgroundColor: '#F4ECE4', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  stageTagLeft: { position: 'absolute', top: 12, left: 12 },
  stageTagRight: { position: 'absolute', top: 12, right: 12 },
  line: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 12, marginBottom: 10 },
  lineImg: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.surfaceAlt },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.sageSoft, borderRadius: radius.pill, padding: 3 },
  stepBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  count: { fontFamily: fonts.semibold, fontSize: 15, minWidth: 30, textAlign: 'center', color: colors.ink },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: { width: '31%', flexGrow: 1, padding: 12, borderRadius: radius.md, borderWidth: 1.2, borderColor: colors.lineStrong, backgroundColor: colors.surface, gap: 2 },
  optionActive: { borderColor: colors.forest, backgroundColor: '#F7FAF5' },
  wrapSwatch: { height: 34, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(0,0,0,0.06)' },
  ribbon: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  ribbonDot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: space.gutter, paddingTop: 14, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
  price: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 30, color: colors.ink, fontVariant: ['tabular-nums'] },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  pickImg: { width: 52, height: 52, borderRadius: 14, backgroundColor: colors.surfaceAlt },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)' },
});
