// Date + time picker and budget slider for the decor planner (no native modules).
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { formatDateTime, formatTime, MONTH_NAMES, pkr, pkrShort } from '@/lib/decor';
import { colors, fonts, radius } from '@/theme';
import { Sheet } from '../layout';
import { Crossfade } from '../motion';
import { Button, Chip, T, Tap } from '../ui';

const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const SLOTS = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
const MAX_DAYS_AHEAD = 730;
const HOUR = 3600000;

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

export function DateTimeField({ value, onChange, error, label = 'Date and time', style }: { value: string; onChange: (iso: string) => void; error?: string | null; label?: string; style?: StyleProp<ViewStyle> }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={style}>
      <T variant="label" style={{ marginBottom: 8 }}>{label}</T>
      <Tap onPress={() => setOpen(true)} style={[styles.field, !!error && { borderColor: colors.danger }]} scaleTo={0.99} hover="field" accessibilityRole="button" accessibilityLabel={`${label}: ${value ? formatDateTime(value) : "not set"}. Change`}>
        <Ionicons name="calendar-outline" size={19} color={colors.forest} />
        <T variant="bodyStrong" style={{ flex: 1 }} color={value ? colors.ink : colors.faint}>{value ? formatDateTime(value) : 'Choose a date'}</T>
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </Tap>
      {!!error && <T variant="caption" color={colors.danger} style={{ marginTop: 6 }}>{error}</T>}
      {open && <DateTimeSheet value={value} onClose={() => setOpen(false)} onDone={(iso) => { onChange(iso); setOpen(false); }} />}
    </View>
  );
}

function DateTimeSheet({ value, onClose, onDone }: { value: string; onClose: () => void; onDone: (iso: string) => void }) {
  const now = new Date();
  const today = startOfDay(now);
  // Start times that have already passed are not offered today; after the last one, nor is today.
  const slotsFor = (d: Date) => SLOTS.filter((h) => d.getTime() + h * HOUR > now.getTime());
  const firstDay = slotsFor(today).length ? today : new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const last = new Date(today.getTime() + MAX_DAYS_AHEAD * 86400000);
  const initial = value ? new Date(value) : null;
  const [picked, setPicked] = useState<Date | null>(initial && initial >= firstDay ? startOfDay(initial) : null);
  const [wanted, setHour] = useState(initial ? initial.getHours() : 19);
  const open = picked ? slotsFor(picked) : SLOTS;
  // Today with a time that has passed: move to the next one still open.
  const hour = picked && picked.getTime() + wanted * HOUR <= now.getTime() ? open[0]! : wanted;
  const [month, setMonth] = useState(() => {
    const base = picked ?? firstDay;

    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const lead = (first.getDay() + 6) % 7;
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const out: (Date | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= days; d++) out.push(new Date(month.getFullYear(), month.getMonth(), d));
    while (out.length % 7) out.push(null);
    return out;
  }, [month]);

  const canPrev = month > new Date(today.getFullYear(), today.getMonth(), 1);
  const canNext = month < new Date(last.getFullYear(), last.getMonth(), 1);
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const result = picked ? new Date(picked.getFullYear(), picked.getMonth(), picked.getDate(), hour) : null;

  return (
    <Sheet
      visible
      onClose={onClose}
      title="Event date"
      footer={<Button title={result ? `Set ${formatDateTime(result)}` : 'Pick a day'} disabled={!result} onPress={() => result && onDone(result.toISOString())} />}
    >
      <View style={styles.monthHead}>
        <Tap onPress={() => canPrev && shift(-1)} style={[styles.navBtn, !canPrev && styles.navOff]} disabled={!canPrev} scaleTo={0.9} accessibilityRole="button" accessibilityLabel="Previous month">
          <Ionicons name="chevron-back" size={18} color={canPrev ? colors.forest : colors.faint} />
        </Tap>
        <Crossfade contentKey={month.getTime()}>
          <T variant="subheading">{MONTH_NAMES[month.getMonth()]} {month.getFullYear()}</T>
        </Crossfade>
        <Tap onPress={() => canNext && shift(1)} style={[styles.navBtn, !canNext && styles.navOff]} disabled={!canNext} scaleTo={0.9} accessibilityRole="button" accessibilityLabel="Next month">
          <Ionicons name="chevron-forward" size={18} color={canNext ? colors.forest : colors.faint} />
        </Tap>
      </View>
      <Crossfade contentKey={month.getTime()} style={styles.grid}>
        {WEEK.map((w) => (
          <Text key={w} style={styles.weekday}>{w}</Text>
        ))}
        {cells.map((d, i) => {
          if (!d) return <View key={`e${i}`} style={styles.cell} />;
          const disabled = d < firstDay || d > last;
          const active = picked?.getTime() === d.getTime();
          const isToday = d.getTime() === today.getTime();
          return (
            <Tap key={d.toISOString()} disabled={disabled} onPress={() => setPicked(d)} scaleTo={0.9} style={styles.cell} haptic={!disabled} accessibilityRole="button" accessibilityLabel={`${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}${isToday ? ', today' : ''}`} accessibilityState={{ selected: active, disabled }}>
              <View style={[styles.day, active && { backgroundColor: colors.forest }, isToday && !active && { borderWidth: 1.2, borderColor: colors.forest }]}>
                <Text style={[styles.dayText, disabled && { color: colors.faint }, active && { color: colors.white, fontFamily: fonts.semibold }]}>{d.getDate()}</Text>
              </View>
            </Tap>
          );
        })}
      </Crossfade>
      <T variant="label" style={{ marginTop: 18, marginBottom: 10 }}>Start time</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {open.map((h) => {

          const d = new Date(2000, 0, 1, h);
          return <Chip key={h} label={formatTime(d)} active={hour === h} onPress={() => setHour(h)} />;
        })}
      </View>
    </Sheet>
  );
}

// Budget slider on a log scale, so both Rs 20k birthdays and Rs 20 lakh baraats are easy to set.
function stepFor(v: number) {
  if (v < 100000) return 5000;
  if (v < 1000000) return 10000;
  return 50000;
}

export function BudgetSlider({ min, max, value, onChange }: { min: number; max: number; value: number; onChange: (v: number) => void }) {
  const [width, setWidth] = useState(0);
  const startX = useRef(0);
  const live = useRef({ width, min, max, onChange });
  live.current = { width, min, max, onChange };

  const toValue = (x: number) => {
    const { width: w, min: lo, max: hi } = live.current;
    const t = Math.max(0, Math.min(1, x / Math.max(1, w)));
    const raw = lo * Math.pow(hi / lo, t);
    const step = stepFor(raw);
    return Math.max(lo, Math.min(hi, Math.round(raw / step) * step));
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          startX.current = e.nativeEvent.locationX;
          live.current.onChange(toValue(startX.current));
        },
        onPanResponderMove: (_e, g) => live.current.onChange(toValue(startX.current + g.dx)),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const t = Math.log(Math.max(min, Math.min(max, value)) / min) / Math.log(max / min);
  const THUMB = 26;
  // Screen readers and the keyboard move the budget one step at a time.
  const nudge = (dir: 1 | -1) => onChange(Math.max(min, Math.min(max, value + dir * stepFor(dir < 0 ? value - 1 : value))));
  const keys = Platform.OS === 'web' && {
    tabIndex: 0 as const,
    onKeyDown: (e: any) => {
      const dir = ['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowDown'].includes(e.key) ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      nudge(dir);
    },
  };
  return (
    <View>
      <View
        style={styles.sliderWrap}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Budget"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={pkr(value)}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        {...keys}
        {...pan.panHandlers}
      >
        <View pointerEvents="none" style={styles.sliderTrack}>
          <View style={[styles.sliderFill, { width: `${t * 100}%` }]} />
        </View>
        <View pointerEvents="none" style={[styles.thumb, { left: Math.max(0, t * width - THUMB / 2), width: THUMB, height: THUMB, borderRadius: THUMB / 2 }]} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <T variant="caption">{pkrShort(min)}</T>
        <T variant="caption">{pkrShort(max)}</T>
      </View>
    </View>
  );
}

export function budgetPresets(min: number, max: number, def: number) {
  const round = (v: number) => Math.round(v / stepFor(v)) * stepFor(v);
  const list = [round(min * 1.5), round(def * 0.6), def, round(def * 1.6), round(Math.min(max, def * 2.6))];
  return [...new Set(list.filter((v) => v >= min && v <= max))].sort((a, b) => a - b);
}

export function BudgetPresets({ presets, value, onChange }: { presets: number[]; value: number; onChange: (v: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {presets.map((p) => (
        <Chip key={p} label={pkrShort(p)} active={p === value} onPress={() => onChange(p)} tone="sage" />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    height: 54,
    borderRadius: radius.md,
    borderWidth: 1.2,
    borderColor: colors.inputBorder,
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  monthHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  navBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  navOff: { borderColor: colors.line, backgroundColor: colors.surfaceAlt },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 12, color: colors.muted, paddingVertical: 6 },
  cell: { width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
  sliderWrap: { height: 40, justifyContent: 'center' },
  sliderTrack: { height: 6, borderRadius: 3, backgroundColor: colors.lineStrong, overflow: 'hidden' },
  sliderFill: { height: 6, backgroundColor: colors.forest },
  thumb: { position: 'absolute', top: 7, backgroundColor: colors.surface, borderWidth: 3, borderColor: colors.forest },
});
