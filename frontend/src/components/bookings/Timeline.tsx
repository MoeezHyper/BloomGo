import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { Pop, Rise } from '@/components/motion';
import { T } from '@/components/ui';
import { Booking, BookingEvent, EVENT_META, roleWord, stampLabel } from '@/lib/bookings';
import { colors, fonts } from '@/theme';

const FLOW = [
  { key: 'requested', label: 'Requested', event: 'created' },
  { key: 'confirmed', label: 'Confirmed', event: 'confirmed' },
  { key: 'in_progress', label: 'In progress', event: 'in_progress' },
  { key: 'completed', label: 'Completed', event: 'completed' },
] as const;

const lastEvent = (history: BookingEvent[], type: string) => [...history].reverse().find((h) => h.type === type);

// Requested -> Confirmed -> In progress -> Completed, or ending in Cancelled / Declined.
export function StatusTimeline({ booking: b }: { booking: Booking }) {
  const stopped = b.status === 'cancelled' || b.status === 'declined';
  const reached = FLOW.filter((s) => s.key === 'requested' || lastEvent(b.history, s.event));
  const steps = stopped
    ? [...reached.map((s) => ({ ...s, done: true })), { key: b.status, label: b.status === 'cancelled' ? 'Cancelled' : 'Declined', event: b.status, done: true }]
    : FLOW.map((s, i) => ({ ...s, done: i <= FLOW.findIndex((f) => f.key === b.status) }));
  const currentIndex = stopped ? steps.length - 1 : FLOW.findIndex((f) => f.key === b.status);

  return (
    <View>
      {steps.map((s, i) => {
        const ev = lastEvent(b.history, s.event);
        const isStop = stopped && i === steps.length - 1;
        const current = i === currentIndex;
        const tone = isStop ? colors.danger : colors.forest;
        return (
          // Steps reveal top-down once; a step that becomes done later (accept, start, complete) pops its dot.
          <Rise key={s.key} index={i} distance={6} style={{ flexDirection: 'row', gap: 14 }}>
            <View style={{ alignItems: 'center', width: 26 }}>
              <Pop trigger={s.done} scale={1.18}>
                <View style={[styles.dot, s.done ? { backgroundColor: tone, borderColor: tone } : null, current && !isStop && styles.current]}>
                  {s.done && <Ionicons name={isStop ? 'close' : 'checkmark'} size={14} color={colors.white} />}
                </View>
              </Pop>
              {i < steps.length - 1 && <View style={[styles.line, steps[i + 1].done && { backgroundColor: colors.forest }]} />}
            </View>
            <View style={{ flex: 1, paddingBottom: i < steps.length - 1 ? 18 : 0 }}>
              <T style={[styles.label, !s.done && { color: colors.muted, fontFamily: fonts.medium }, isStop && { color: colors.danger }]}>{s.label}</T>
              {ev && s.done ? (
                <T variant="caption">{stampLabel(ev.at)}{ev.byName && ev.type !== 'created' ? ` · ${ev.byName}` : ''}</T>
              ) : (
                !s.done && <T variant="caption">{s.key === 'confirmed' ? (b.open ? 'Waiting for a gardener to accept' : 'Waiting for the gardener') : 'Not yet'}</T>
              )}
              {s.key === 'completed' && s.done && !!ev?.note && <T variant="caption" color={colors.text} style={{ marginTop: 4, fontStyle: 'italic' }}>“{ev.note}”</T>}
              {isStop && !!(b.cancelReason || b.declineReason) && <T variant="caption" color={colors.text} style={{ marginTop: 4, fontStyle: 'italic' }}>“{b.cancelReason || b.declineReason}”</T>}
            </View>
          </Rise>
        );
      })}
    </View>
  );
}

// Every change, newest first (including reschedules).
export function ActivityLog({ history }: { history: BookingEvent[] }) {
  // Stable keys from the oldest event up (duplicates get a counter), then newest first.
  const seen = new Map<string, number>();
  const items = history
    .map((h) => {
      const base = `${h.type}-${h.at}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      return { ...h, key: n ? `${base}-${n}` : base };
    })
    .reverse();
  return (
    <View style={{ gap: 14 }}>
      {items.map((h, i) => {
        const m = EVENT_META[h.type] ?? { label: h.type, icon: 'ellipse-outline' as const };
        // Keyed by event, so a new entry (after an action) rises in at the top and the rest stay put.
        return (
          <Rise key={h.key} index={i} distance={6} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={styles.logIcon}>
              <Ionicons name={m.icon} size={15} color={colors.forest} />
            </View>
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">{m.label}</T>
              <T variant="caption">{stampLabel(h.at)} · {h.byRole === 'system' ? 'Automatic' : `${h.byName} (${roleWord(h.byRole).toLowerCase()})`}</T>
              {!!h.note && <T variant="caption" color={colors.text} style={{ marginTop: 3 }}>{h.note}</T>}
            </View>
          </Rise>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.lineStrong, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  current: { shadowColor: colors.forest, shadowOpacity: 0.3, shadowRadius: 6, elevation: 3 },
  line: { flex: 1, width: 2, backgroundColor: colors.line, marginVertical: 2 },
  label: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  logIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
});
