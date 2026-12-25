import { Ionicons } from '@expo/vector-icons';
import { ComponentRef, ReactNode, useEffect, useRef } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Fade, Skeleton } from '@/components/motion';
import { Button, T, Tap } from '@/components/ui';
import { useFetch } from '@/hooks/useFetch';
import { useWide } from '@/hooks/useWide';
import { prefetch } from '@/lib/cache';
import { dateParts, dayLabel, DayInfo, SLOT_REASON, SlotInfo } from '@/lib/bookings';
import { colors, fonts, radius } from '@/theme';
import { Note, SelectPop } from './parts';

// `serviceId` and `addOns` (comma separated) say how long a new visit takes, so only times it fits are free.
type Target = { gardenerId?: string; bookingId?: string; city?: string; serviceId?: string; addOns?: string };
// One day tile plus the gap after it (styles.day width + strip gap).
const DAY_STEP = 74;

// 21-day strip plus the time slots of the chosen day. Disabled days and slots say why.
export function DateSlotPicker({
  target,
  date,
  slot,
  onChange,
  inset = 0,
}: {
  target: Target;
  date: string | null;
  slot: string | null;
  onChange: (date: string | null, slot: string | null) => void;
  inset?: number;
}) {
  const days = useFetch<{ noGardeners: boolean; days: DayInfo[] }>('/bookings/days', target);
  // A mouse wheel can't scroll a sideways strip and web hides its scrollbar, so wide browser
  // windows lay the 21 days out in rows instead.
  const wide = useWide();

  if (days.loading && !days.data) return <PickerSkeleton inset={inset} />;
  if (days.error && !days.data) {
    return (
      <View style={{ paddingHorizontal: inset }}>
        <Note tone="error" text={days.error} />
        <Button title="Try again" kind="secondary" small onPress={days.refresh} style={{ alignSelf: 'flex-start', marginTop: 12 }} />
      </View>
    );
  }
  if (days.data?.noGardeners) {
    return (
      <View style={{ paddingHorizontal: inset }}>
        <Note tone="error" text="No gardeners serve this city yet. Please try another address or check back soon." />
      </View>
    );
  }
  const list = days.data?.days ?? [];

  return (
    <View>
      <DayStrip wide={wide} inset={inset} selected={list.findIndex((d) => d.date === date)}>
        {list.map((d) => {
          const p = dateParts(d.date);
          const disabled = d.off || d.free === 0;
          const on = d.date === date;
          const note = d.passed ? 'Passed' : d.off ? 'Off' : d.free === 0 ? 'Full' : `${d.free} free`;
          return (
            // Only the day being picked pops; the one being deselected stays still.
            <SelectPop key={d.date} on={on} scale={1.06}>
              <Tap
                disabled={disabled}
                // Start loading this day's times as the finger goes down.
                onPressIn={() => prefetch('/bookings/slots', { ...target, date: d.date })}
                onPress={() => onChange(d.date, null)}
                scaleTo={0.94}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled }}
                accessibilityLabel={`${dayLabel(d.date)}, ${disabled ? (d.passed ? 'passed' : d.off ? 'day off' : 'fully booked') : d.discount ? `${d.free} free ${d.free === 1 ? 'slot' : 'slots'}, 10% off` : `${d.free} free ${d.free === 1 ? 'slot' : 'slots'}`}`}
                style={[styles.day, on && styles.dayOn, disabled && styles.dayOff]}
              >
                <Text style={[styles.dayWeek, on && { color: colors.onDarkMuted }, disabled && { color: colors.faint }]}>{p.weekday}</Text>
                <Text style={[styles.dayNum, on && { color: colors.onDark }, disabled && { color: colors.faint }]}>{p.d}</Text>
                <Text style={[styles.dayMonth, on && { color: colors.onDarkMuted }, disabled && { color: colors.faint }]}>{p.month}</Text>
                {/* Why a day can't be picked is still worth reading, so it stays muted rather than faint. */}
                <Text style={[styles.dayNote, on && { color: colors.sage }, disabled && { color: colors.muted, fontFamily: fonts.medium }]} numberOfLines={1}>
                  {note}
                </Text>
                {/* Every tile keeps this line, so they stay the same height. */}
                <Text style={[styles.dayDeal, on && { color: colors.goldSoft }]} numberOfLines={1}>{d.discount && !disabled ? '10% off' : '\u00A0'}</Text>
              </Tap>
            </SelectPop>
          );
        })}
      </DayStrip>

      <View style={{ paddingHorizontal: inset, marginTop: 20 }}>
        {!date ? (
          <View style={styles.hint}>
            <Ionicons name="calendar-outline" size={18} color={colors.muted} />
            <T variant="caption" color={colors.text} style={{ flex: 1 }}>Choose a day to see the free time slots. Monday to Thursday visits are 10% off.</T>
          </View>
        ) : (
          // Keyed by day: a new day mounts fresh (cached times show at once, others load), so the
          // previous day's times never flash.
          <DaySlots key={date} target={target} date={date} slot={slot} onChange={onChange} />
        )}
      </View>
    </View>
  );
}

function DayStrip({ wide, inset, selected, children }: { wide: boolean; inset: number; selected: number; children: ReactNode }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  // Coming back to this step (Back, Edit on the review, a taken slot) opens the strip at the
  // chosen day rather than at today, where it could be out of sight.
  const scrolled = useRef(false);
  const reveal = () => {
    if (scrolled.current) return;
    scrolled.current = true;
    if (selected < 1) return;
    const show = () => ref.current?.scrollTo({ x: Math.max(0, selected * DAY_STEP - DAY_STEP), animated: false });
    // Android reports the content size just before the strip can scroll that far.
    if (Platform.OS === 'web') show();
    else setTimeout(show, 50);
  };
  if (wide) return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: inset, paddingVertical: 4 }}>{children}</View>;
  return (
    <ScrollView ref={ref} onContentSizeChange={reveal} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: inset, paddingVertical: 4 }}>
      {children}
    </ScrollView>
  );
}

// The time slots of one day.
function DaySlots({ target, date, slot, onChange }: { target: Target; date: string; slot: string | null; onChange: (date: string | null, slot: string | null) => void }) {
  const slots = useFetch<{ slots: SlotInfo[]; noGardeners: boolean }>('/bookings/slots', { ...target, date });

  // If the chosen slot was taken meanwhile, clear it.
  useEffect(() => {
    if (slot && slots.data && !slots.data.slots.find((s) => s.id === slot)?.available) onChange(date, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots.data]);

  if (slots.loading && !slots.data) return <SlotSkeleton />;
  if (slots.error && !slots.data) {
    return (
      <>
        <Note tone="error" text={slots.error} />
        <Button title="Try again" kind="secondary" small onPress={slots.refresh} style={{ alignSelf: 'flex-start', marginTop: 12 }} />
      </>
    );
  }
  return (
    <Fade>
      <T variant="label" color={colors.ink} style={{ marginBottom: 10, fontFamily: fonts.semibold }}>Time on {dayLabel(date)}</T>
      <View style={styles.grid}>
        {(slots.data?.slots ?? []).map((s) => {
          const on = s.id === slot;
          return (
            <Tap
              key={s.id}
              disabled={!s.available}
              onPress={() => onChange(date, s.id)}
              scaleTo={0.96}
              accessibilityRole="button"
              accessibilityState={{ selected: on, disabled: !s.available }}
              style={[styles.slot, on && styles.slotOn, !s.available && styles.slotOff]}
            >
              <SelectPop on={on}>
                <Ionicons name={on ? 'checkmark-circle' : s.available ? 'time-outline' : 'remove-circle-outline'} size={18} color={on ? colors.onDark : s.available ? colors.forest : colors.faint} />
              </SelectPop>
              <View style={{ flex: 1 }}>
                <Text style={[styles.slotText, on && { color: colors.onDark }, !s.available && { color: colors.muted, fontFamily: fonts.medium }]}>{s.label}</Text>
                <Text style={[styles.slotSub, on && { color: colors.onDarkMuted }]}>{s.reason ? SLOT_REASON[s.reason] : 'Available'}</Text>
              </View>
            </Tap>
          );
        })}
      </View>
    </Fade>
  );
}

// Shimmering day strip + slot grid while the first days load.
function PickerSkeleton({ inset }: { inset: number }) {
  return (
    <Fade delay={60}>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: inset, paddingVertical: 4, overflow: 'hidden' }}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} width={66} height={120} radius={radius.md} />
        ))}
      </View>
      <View style={{ paddingHorizontal: inset, marginTop: 20 }}>
        <Skeleton width="100%" height={52} radius={radius.md} />
      </View>
    </Fade>
  );
}

function SlotSkeleton() {
  return (
    <Fade delay={60}>
      <Skeleton width={150} height={14} style={{ marginBottom: 14 }} />
      <View style={styles.grid}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} width="48.5%" height={62} radius={radius.md} />
        ))}
      </View>
    </Fade>
  );
}

const styles = StyleSheet.create({
  day: { width: 66, paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface, alignItems: 'center' },
  dayOn: { backgroundColor: colors.forest, borderColor: colors.forest },
  dayOff: { backgroundColor: colors.surfaceAlt, borderColor: colors.surfaceAlt },
  dayWeek: { fontFamily: fonts.semibold, fontSize: 12, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  dayNum: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 30, color: colors.ink },
  dayMonth: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted },
  dayNote: { fontFamily: fonts.semibold, fontSize: 12, color: colors.forestSoft, marginTop: 4 },
  dayDeal: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colors.goldText },
  hint: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 14, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  slot: { width: '48.5%', flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  slotOn: { backgroundColor: colors.forest, borderColor: colors.forest },
  slotOff: { backgroundColor: colors.surfaceAlt, borderColor: colors.surfaceAlt },
  slotText: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.ink },
  slotSub: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
});
