import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { CardPreview, HomeOwnersOnly } from '@/components/gifts/parts';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Button, Card, ErrorState, Input, Loading, NotFoundState, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { api } from '@/lib/api';
import { CARD_LOOK, GiftOrder, useGiftCatalog } from '@/lib/gifts';
import { colors, fonts, radius } from '@/theme';
import { showAlert } from '@/lib/alert';

export default function EditGiftCard() {
  const { user } = useAuth();
  return user?.role === 'customer' ? <EditGiftCardScreen /> : <HomeOwnersOnly title="Greeting card" />;
}

function EditGiftCardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { catalog } = useGiftCatalog();
  const wide = useWide();
  const { data, loading, error, errorStatus, refresh } = useFetch<{ order: GiftOrder }>(id ? `/gifts/orders/${id}` : null);
  const [card, setCard] = useState({ style: 'classic', to: '', message: '', from: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<'save' | 'remove' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const o = data?.order;

  // Fill the form once. A background refresh of the order must not wipe what is being typed.
  const filled = useRef(false);
  const busyRef = useRef(false);
  useEffect(() => {
    if (!o || filled.current) return;
    filled.current = true;
    setCard(o.card ?? { style: 'classic', to: o.recipient.name, message: '', from: o.customer?.name.split(' ')[0] ?? '' });
  }, [o]);

  if (!o) {
    return (
      <Page>
        <TopBar title="Greeting card" />
        {!id || errorStatus === 404 ? (
          <NotFoundState title="We couldn’t find this order" text="Open the order from your bouquet orders to change its card." action="See my orders" onAction={() => router.replace('/gifts/orders')} />
        ) : error && !loading ? (
          <ErrorState message={error} status={errorStatus} onRetry={refresh} />
        ) : (
          <Gutter>
            <Loading variant="detail" />
          </Gutter>
        )}
      </Page>
    );
  }

  const max = catalog?.limits.messageMax ?? 250;
  const set = (k: keyof typeof card, v: string) => {
    setCard((c) => ({ ...c, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }));
  };

  async function save() {
    if (busyRef.current) return;
    const e: Record<string, string> = {};
    if (!card.to.trim()) e.to = 'Add who the card is for.';
    if (!card.message.trim()) e.message = 'Write a short message.';
    if (card.message.trim().length > max) e.message = `Keep the message to ${max} characters.`;
    if (!card.from.trim()) e.from = 'Add who the card is from.';
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    busyRef.current = true;
    setSaving('save');
    setFormError(null);
    try {
      await api(`/gifts/orders/${o!.id}/card`, { method: 'PATCH', body: { card: { ...card, to: card.to.trim(), message: card.message.trim(), from: card.from.trim() } } });
      toast('Card updated');
      leave();
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      busyRef.current = false;
      setSaving(null);
    }
  }

  function remove() {
    showAlert('Remove the card?', 'The bouquet will be delivered without a greeting card.', [
      { text: 'Keep card', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setSaving('remove');
          setFormError(null);
          try {
            await api(`/gifts/orders/${o!.id}/card`, { method: 'PATCH', body: { card: null } });
            toast('Card removed');
            leave();
          } catch (err: any) {
            setFormError(err.message);
          } finally {
            setSaving(null);
          }
        },
      },
    ]);
  }

  // Back to the order. After a page reload in the browser there is no history to go back to,
  // so open the order instead of leaving the person on this form.
  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace(`/gifts/order/${o!.id}`);
  }

  const locked = !o.can.editCard;

  const intro = (
    <>
      <T variant="body" color={colors.muted}>
        For {o.recipient.name}, arriving {o.delivery.label}. You can change the card until the day before delivery.
      </T>
      {locked && <T variant="label" color={colors.danger} style={{ fontFamily: fonts.semibold }}>{o.can.lockNote ?? 'This card can no longer be changed.'}</T>}
    </>
  );
  const styleTiles = (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {(catalog?.cardStyles ?? []).map((s) => {
        const look = CARD_LOOK[s.key] ?? CARD_LOOK.classic!;
        const active = card.style === s.key;
        return (
          <Tap key={s.key} onPress={() => set('style', s.key)} scaleTo={0.95} accessibilityRole="radio" accessibilityLabel={`${s.name} card`} accessibilityState={{ selected: active }} style={{ flex: 1, padding: 8, borderRadius: radius.md, borderWidth: 1.2, borderColor: active ? colors.forest : colors.lineStrong, backgroundColor: active ? '#F7FAF5' : colors.surface, gap: 6, alignItems: 'center' }}>
            <View style={{ width: '100%', height: 30, borderRadius: 8, borderWidth: 1, backgroundColor: look.bg, borderColor: look.edge }} />
            <T variant="caption" numberOfLines={2} center color={active ? colors.forest : colors.text} style={{ fontFamily: active ? fonts.semibold : fonts.medium }}>{s.name}</T>
          </Tap>
        );
      })}
    </View>
  );
  const fields = (
    <>
      <Input label="To" icon="person-outline" value={card.to} onChangeText={(v) => set('to', v)} maxLength={60} error={errors.to} editable={!locked} />
      <View>
        <Input label="Message" placeholder="Write something from the heart…" value={card.message} onChangeText={(v) => set('message', v)} multiline maxLength={max} error={errors.message} editable={!locked} />
        <T variant="caption" color={card.message.length >= max - 20 ? colors.terracotta : colors.muted} style={{ alignSelf: 'flex-end', marginTop: 4, fontVariant: ['tabular-nums'] }}>
          {card.message.length}/{max}
        </T>
      </View>
      <Input label="From" icon="create-outline" value={card.from} onChangeText={(v) => set('from', v)} maxLength={60} error={errors.from} editable={!locked} returnKeyType="done" onSubmitEditing={locked ? undefined : save} />
      {formError && <T variant="caption" color={colors.danger}>{formError}</T>}
    </>
  );
  const buttons = (
    <View style={[{ gap: 12 }, wide && { flexDirection: 'row', alignItems: 'center' }]}>
      <Button title="Save card" icon="checkmark" onPress={save} loading={saving === 'save'} disabled={locked || !!saving} style={wide && { paddingHorizontal: 28 }} />
      {o.card && !o.addOns.includes('premium-card') && <Button title="Remove card" icon="trash-outline" kind="danger" small onPress={remove} loading={saving === 'remove'} disabled={locked || !!saving} style={wide && { height: 54 }} />}
    </View>
  );

  return (
    <Page keyboard>
      <TopBar title={o.card ? 'Edit card' : 'Add a card'} />
      {wide ? (
        // Desktop: the form beside a large live preview of the card.
        <Gutter style={{ gap: 16 }}>
          {intro}
          <View style={{ flexDirection: 'row', gap: 28, alignItems: 'flex-start' }}>
            <Card style={{ flex: 1, gap: 16, minWidth: 0 }}>
              {styleTiles}
              {fields}
              {buttons}
            </Card>
            <View style={[{ width: 340, gap: 10 }, STICKY]}>
              <T variant="eyebrow">Preview</T>
              <CardPreview card={card} />
            </View>
          </View>
        </Gutter>
      ) : (
        <Gutter style={{ gap: 16 }}>
          {intro}
          <CardPreview card={card} />
          {styleTiles}
          {fields}
          {buttons}
        </Gutter>
      )}
    </Page>
  );
}

// The desktop preview stays in view while the form scrolls (web only).
const STICKY = Platform.OS === 'web' ? ({ position: 'sticky', top: 24 } as object) : null;
