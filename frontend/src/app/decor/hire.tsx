import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PaletteStrip } from '@/components/decor/bits';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Pop, Rise } from '@/components/motion';
import { Avatar, Button, EmptyState, ErrorState, Input, Loading, Pill, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { api } from '@/lib/api';
import { cityName } from '@/lib/constants';
import { aOr, backOr, daysUntil, Decorator, formatDateTime, isNotFound, num, pkr, Plan } from '@/lib/decor';
import { colors, radius } from '@/theme';

export default function RequestDecorator() {
  const { plan: planId } = useLocalSearchParams<{ plan: string }>();
  const router = useRouter();
  // Opened from its web address there is no history: go to the plan instead.
  const goBack = () => backOr(router, planId ? `/decor/${planId}` : '/decor');
  const toast = useToast();
  const { user } = useAuth();
  const wide = useWide();
  const planReq = useFetch<{ plan: Plan }>(planId ? `/decor/plans/${planId}` : null);
  const plan = planReq.data?.plan;
  const list = useFetch<{ city: string; decorators: Decorator[] }>(plan && user?.role === 'customer' ? '/decor/decorators' : null, { city: plan?.city });
  const [chosen, setChosen] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const prefilled = useRef(false);

  useEffect(() => {
    if (plan && !prefilled.current) {
      prefilled.current = true;
      setMessage(`Salam! I'm planning ${aOr(plan.eventLabel.toLowerCase())} for ${num(plan.guests)} guests on ${formatDateTime(plan.date)} (${plan.venueLabel.toLowerCase()}, ${plan.cityName}). We'd love the ${plan.theme.name} look. Could you share a quote?`);
    }
  }, [plan]);

  async function send() {
    const d = list.data?.decorators.find((x) => x.id === chosen);
    if (!d) {
      setError(null);
      toast('Please choose a decorator.', 'error');
      return;
    }
    if (message.trim().length < 10) {
      setError('Please add a short message (at least 10 characters).');
      return;
    }
    setSending(true);
    try {
      await api(`/decor/plans/${planId}/request`, { method: 'POST', body: { decoratorId: d.id, message: message.trim() } });
      toast(`Request sent to ${d.name}`);
      backOr(router, `/decor/${planId}`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setSending(false);
    }
  }

  if (user?.role !== 'customer') {
    return (
      <Page>
        <TopBar title="Request a decorator" onBack={goBack} />
        <EmptyState icon="lock-closed-outline" title="For home owners" text="Only the home owner can send a plan to a decorator." />
      </Page>
    );
  }

  // Opened from its web address without a plan: there is nothing to send.
  if (!planId) {
    return (
      <Page>
        <TopBar title="Request a decorator" onBack={goBack} />
        <EmptyState icon="document-text-outline" title="Choose a plan first" text="Open one of your decor plans and tap Request a decorator to send it." action="Go to my plans" onAction={() => router.replace('/decor')} />
      </Page>
    );
  }

  const loading = (planReq.loading && !plan) || (list.loading && !list.data);
  const err = planReq.error || list.error;
  const sendNote = chosen ? 'Your phone number is shared only after the decorator sends a quote.' : 'Choose a decorator above to send your plan.';

  return (
    <Page keyboard refreshing={list.refreshing} onRefresh={list.refresh}>
      <TopBar title="Request a decorator" onBack={goBack} />
      <Gutter>
        {loading ? (
          <Loading />
        ) : !plan && isNotFound(planReq.error) ? (
          <EmptyState icon="document-text-outline" title="Plan not found" text="This decor plan may have been deleted, or the link is not quite right." action="Go to my plans" onAction={() => router.replace('/decor')} />
        ) : err && !list.data ? (
          <ErrorState message={err} status={planReq.error ? planReq.errorStatus : list.errorStatus} thing={planReq.error ? 'decor plan' : undefined} onRetry={() => (planReq.error ? planReq.refresh() : list.refresh())} />
        ) : plan && (plan.request?.status === 'pending' || plan.request?.status === 'accepted') ? (
          <EmptyState
            icon="mail-outline"
            title="Already requested"
            text={`This plan is with ${plan.request.decorator?.name ?? 'a decorator'}. Cancel that request first to ask someone else.`}
            action="Back to plan"
            onAction={() => backOr(router, `/decor/${planId}`)}
          />
        ) : plan && daysUntil(plan.date) < 0 ? (
          <EmptyState icon="calendar-outline" title="Event date has passed" text="This event date has passed. Edit the date to request a decorator." action="Back to plan" onAction={() => backOr(router, `/decor/${planId}`)} />
        ) : plan ? (
          <>
            <View style={styles.planBox}>
              <PaletteStrip colors={plan.theme.palette} height={8} />
              <T variant="bodyStrong" style={{ marginTop: 10 }}>{plan.title}</T>
              <T variant="caption">{plan.eventLabel} · {formatDateTime(plan.date)} · {num(plan.guests)} guests · Estimate {pkr(plan.estimate.total)}</T>
            </View>

            <T variant="heading" style={{ marginTop: 22 }}>Choose a decorator</T>
            <T variant="caption" style={{ marginTop: 2, marginBottom: 14 }}>{!list.data?.decorators.length
                ? 'Send them your plan and ask for a quote.'
                : list.data.decorators.some((d) => d.servesCity)
                  ? `Decorators serving ${cityName(plan.city)} are listed first.`
                  : `No decorator lists ${cityName(plan.city)} yet. You can still ask if they would travel.`}
            </T>
            {!list.data?.decorators.length ? (
              <EmptyState icon="people-outline" title="No decorators available" text="No decorators are taking requests right now. Please check back soon." />
            ) : (
              list.data.decorators.map((d, i) => {
                const active = d.id === chosen;
                return (
                  <Rise key={d.id} index={i}>
                    <Tap onPress={() => setChosen(d.id)} style={[styles.card, active && styles.cardActive]} scaleTo={0.985} accessibilityRole="radio" accessibilityState={{ selected: active }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        <Avatar name={d.name} color={d.avatarColor} size={48} />
                        <View style={{ flex: 1 }}>
                          <T variant="bodyStrong">{d.name}</T>
                          <T variant="caption">
                            {d.experienceYears ? `${d.experienceYears} years experience` : 'New on the platform'}
                            {d.rate ? ` · from ${pkr(d.rate)}` : ''}
                          </T>
                        </View>
                        <Pop trigger={active}>
                          <Ionicons name={active ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={active ? colors.forest : colors.faint} />
                        </Pop>
                      </View>
                      {!!d.bio && <T variant="body" style={{ marginTop: 10 }}>{d.bio}</T>}
                      {d.skills.length > 0 && (
                        <View style={styles.wrap}>
                          {d.skills.map((s) => (
                            <Pill key={s} label={s} />
                          ))}
                        </View>
                      )}
                      <View style={[styles.wrap, { alignItems: 'center' }]}>
                        <Ionicons name="location-outline" size={14} color={colors.muted} />
                        <T variant="caption">{d.serviceAreas.length ? d.serviceAreas.map(cityName).join(', ') : cityName(d.city)}</T>
                        {d.servesCity ? (
                          <Pill label={`Serves ${cityName(plan.city)}`} icon="checkmark" bg={colors.goldSoft} fg={colors.goldText} />
                        ) : (
                          <Pill label={`Does not list ${cityName(plan.city)}`} icon="alert-circle-outline" bg={colors.surfaceAlt} fg={colors.text} />
                        )}
                      </View>
                      {d.availableDays.length > 0 && <T variant="caption" style={{ marginTop: 6 }}>Usually available {d.availableDays.join(', ')}</T>}
                    </Tap>
                  </Rise>
                );
              })
            )}

            <Input
              label="Message"
              multiline
              value={message}
              onChangeText={(t) => {
                setMessage(t);
                setError(null);
              }}
              error={error}
              maxLength={500}
              placeholder="Introduce your event and anything the decorator should know."
              style={{ marginTop: 18 }}
            />

            <T variant="caption" color={message.length >= 480 ? colors.terracotta : colors.muted} style={{ textAlign: 'right', marginTop: 4, fontVariant: ['tabular-nums'] }}>{message.length}/500</T>
            {/* Desktop: a sized button with the privacy note beside it, not a bar across the column. */}
            {wide ? (
              <View style={styles.sendRow}>
                <T variant="caption" style={{ flex: 1 }}>{sendNote}</T>
                <Button title="Send request" icon="paper-plane-outline" onPress={send} loading={sending} disabled={!chosen} style={{ minWidth: 220, paddingHorizontal: 28 }} />
              </View>
            ) : (
              <>
                <Button title="Send request" icon="paper-plane-outline" onPress={send} loading={sending} disabled={!chosen} style={{ marginTop: 14 }} />
                <T variant="caption" center style={{ marginTop: 10 }}>{sendNote}</T>
              </>
            )}
          </>
        ) : null}
      </Gutter>
    </Page>
  );
}

const styles = StyleSheet.create({
  planBox: { backgroundColor: colors.surfaceAlt, borderRadius: radius.lg, padding: 14 },
  card: { padding: 16, borderRadius: radius.lg, borderWidth: 1.2, borderColor: colors.lineStrong, backgroundColor: colors.surface, marginBottom: 12 },
  cardActive: { borderColor: colors.forest, backgroundColor: '#FBFDFB' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  sendRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 16 },
});
