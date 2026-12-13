import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { CardPreview } from '@/components/gifts/parts';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Button, ErrorState, Input, Loading, T, Tap } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { api } from '@/lib/api';
import { CARD_LOOK, GiftOrder, useGiftCatalog } from '@/lib/gifts';
import { colors, fonts, radius } from '@/theme';

export default function EditGiftCard() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { catalog } = useGiftCatalog();
  const { data, loading, error, refresh } = useFetch<{ order: GiftOrder }>(`/gifts/orders/${id}`);
  const [card, setCard] = useState({ style: 'classic', to: '', message: '', from: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<'save' | 'remove' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const o = data?.order;

  // Fill the form once. A background refresh of the order must not wipe what is being typed.
  const filled = useRef(false);
  useEffect(() => {
    if (!o || filled.current) return;
    filled.current = true;
    setCard(o.card ?? { style: 'classic', to: o.recipient.name, message: '', from: o.customer?.name.split(' ')[0] ?? '' });
  }, [o]);

  if (!o) {
    return (
      <Page>
        <TopBar title="Greeting card" />
        {error && !loading ? (
          <ErrorState message={error} onRetry={refresh} />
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
    const e: Record<string, string> = {};
    if (!card.to.trim()) e.to = 'Add who the card is for.';
    if (!card.message.trim()) e.message = 'Write a short message.';
    if (card.message.trim().length > max) e.message = `Keep the message to ${max} characters.`;
    if (!card.from.trim()) e.from = 'Add who the card is from.';
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    setSaving('save');
    setFormError(null);
    try {
      await api(`/gifts/orders/${o!.id}/card`, { method: 'PATCH', body: { card: { ...card, to: card.to.trim(), message: card.message.trim(), from: card.from.trim() } } });
      toast('Card updated');
      router.back();
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(null);
    }
  }

  function remove() {
    Alert.alert('Remove the card?', 'The bouquet will be delivered without a greeting card.', [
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
            router.back();
          } catch (err: any) {
            setFormError(err.message);
          } finally {
            setSaving(null);
          }
        },
      },
    ]);
  }

  const locked = !o.can.editCard;

  return (
    <Page keyboard>
      <TopBar title={o.card ? 'Edit card' : 'Add a card'} />
      <Gutter style={{ gap: 16 }}>
        <T variant="body" color={colors.muted}>
          For {o.recipient.name}, arriving {o.delivery.label}. You can change the card until the day before delivery.
        </T>
        {locked && <T variant="label" color={colors.danger} style={{ fontFamily: fonts.semibold }}>{o.can.lockNote ?? 'This card can no longer be changed.'}</T>}
        <CardPreview card={card} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(catalog?.cardStyles ?? []).map((s) => {
            const look = CARD_LOOK[s.key] ?? CARD_LOOK.classic!;
            const active = card.style === s.key;
            return (
              <Tap key={s.key} onPress={() => set('style', s.key)} scaleTo={0.95} accessibilityState={{ selected: active }} style={{ flex: 1, padding: 8, borderRadius: radius.md, borderWidth: 1.2, borderColor: active ? colors.forest : colors.lineStrong, backgroundColor: active ? '#F7FAF5' : colors.surface, gap: 6, alignItems: 'center' }}>
                <View style={{ width: '100%', height: 30, borderRadius: 8, borderWidth: 1, backgroundColor: look.bg, borderColor: look.edge }} />
                <T variant="caption" numberOfLines={1} color={active ? colors.forest : colors.text} style={{ fontFamily: active ? fonts.semibold : fonts.medium }}>{s.name}</T>
              </Tap>
            );
          })}
        </View>
        <Input label="To" icon="person-outline" value={card.to} onChangeText={(v) => set('to', v)} maxLength={60} error={errors.to} />
        <View>
          <Input label="Message" placeholder="Write something from the heart…" value={card.message} onChangeText={(v) => set('message', v)} multiline maxLength={max} error={errors.message} />
          <T variant="caption" color={card.message.length >= max - 20 ? colors.terracotta : colors.muted} style={{ alignSelf: 'flex-end', marginTop: 4, fontVariant: ['tabular-nums'] }}>
            {card.message.length}/{max}
          </T>
        </View>
        <Input label="From" icon="create-outline" value={card.from} onChangeText={(v) => set('from', v)} maxLength={60} error={errors.from} />
        {formError && <T variant="caption" color={colors.danger}>{formError}</T>}
        <Button title="Save card" icon="checkmark" onPress={save} loading={saving === 'save'} disabled={locked} />
        {o.card && !o.addOns.includes('premium-card') && <Button title="Remove card" icon="trash-outline" kind="danger" small onPress={remove} loading={saving === 'remove'} disabled={locked} />}
      </Gutter>
    </Page>
  );
}
