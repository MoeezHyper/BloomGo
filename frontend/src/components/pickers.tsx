import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useToast } from '@/context/ToastContext';
import { api } from '@/lib/api';
import { CITIES, cityName } from '@/lib/constants';
import { colors, fonts, motion, radius, space } from '@/theme';
import { Sheet } from './layout';
import { Animated, EASE_OUT, presets, useReducedMotion } from './motion';
import { Chip, T, Tap } from './ui';

type IconName = keyof typeof Ionicons.glyphMap;

// Big selectable tile (garden setup, role selection).
export function OptionCard({
  icon,
  title,
  hint,
  active,
  onPress,
  tint = colors.sageSoft,
  style,
}: {
  icon: IconName;
  title: string;
  hint?: string;
  active?: boolean;
  onPress?: () => void;
  tint?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Tap
      onPress={onPress}
      scaleTo={0.96}
      hover="chip"
      style={[styles.option, active && styles.optionActive, style]}
      accessibilityRole="button"
      accessibilityLabel={hint ? `${title}, ${hint}` : title}
      accessibilityState={{ selected: !!active }}
    >
      <View style={[styles.optionIcon, { backgroundColor: active ? colors.forest : tint }]}>
        <Ionicons name={icon} size={20} color={active ? colors.white : colors.forest} />
      </View>
      <T variant="bodyStrong" style={{ marginTop: 10 }}>{title}</T>
      {!!hint && <T variant="caption">{hint}</T>}
      {active && (
        <Animated.View entering={presets.enter} style={styles.check}>
          <Ionicons name="checkmark" size={13} color={colors.white} />
        </Animated.View>
      )}
    </Tap>
  );
}

// Tappable field that opens the city sheet, with "use my location".
export function CityField({ value, onChange, label = 'City', style }: { value: string; onChange: (id: string) => void; label?: string; style?: StyleProp<ViewStyle> }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={style}>
      {!!label && <T variant="label" style={{ marginBottom: 8 }}>{label}</T>}
      <Tap
        onPress={() => setOpen(true)}
        style={styles.field}
        scaleTo={0.99}
        hover="field"
        accessibilityRole="button"
        accessibilityLabel={`${label || 'City'}: ${cityName(value)}. Change`}
      >
        <Ionicons name="location-outline" size={19} color={colors.forest} />
        <T variant="bodyStrong" style={{ flex: 1 }}>{cityName(value)}</T>
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </Tap>
      <CitySheet visible={open} value={value} onClose={() => setOpen(false)} onSelect={(id) => { onChange(id); setOpen(false); }} />
    </View>
  );
}

export function CitySheet({ visible, value, onClose, onSelect }: { visible: boolean; value: string; onClose: () => void; onSelect: (id: string) => void }) {
  const toast = useToast();
  const [locating, setLocating] = useState(false);
  // Shown inside the sheet: toasts render underneath the modal.
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);

  async function currentPosition() {
    // Emulators and indoor phones can wait forever for a fresh fix, so prefer
    // a recent known position and cap the fresh request at 10 seconds.
    const last = await Location.getLastKnownPositionAsync({ maxAge: 15 * 60 * 1000 });
    if (last) return last;
    return Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Couldn’t get a GPS fix. Please pick your city below.')), 10000)),
    ]);
  }

  async function useLocation() {
    setLocating(true);
    setNote(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setNote({ text: 'Location permission was not granted. Please pick your city below.', error: true });
        return;
      }
      const pos = await currentPosition();
      const r = await api<{ city: { id: string; name: string }; distanceKm: number; supported: boolean }>('/seasonal/nearest', {
        query: { lat: pos.coords.latitude, lon: pos.coords.longitude },
      });
      if (!r.supported) {
        setNote({ text: `You seem to be outside Pakistan (${r.distanceKm} km from ${r.city.name}). Please pick a city.`, error: true });
        return;
      }
      toast(`Location found: ${r.city.name}`);
      onSelect(r.city.id);
    } catch (e: any) {
      setNote({ text: e.message || 'Could not get your location.', error: true });
    } finally {
      setLocating(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Choose your city">
      <Tap onPress={useLocation} style={styles.locate} scaleTo={0.98} disabled={locating} accessibilityRole="button" accessibilityState={{ busy: locating }}>
        {locating ? <ActivityIndicator color={colors.forest} /> : <Ionicons name="navigate" size={18} color={colors.forest} />}
        <T variant="bodyStrong" color={colors.forest}>Use my current location</T>
      </Tap>
      {note && (
        <View style={styles.note}>
          <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
          <T variant="caption" color={colors.danger} style={{ flex: 1 }}>{note.text}</T>
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
        {CITIES.map((c) => {
          const active = c.id === value;
          return (
            <Tap
              key={c.id}
              onPress={() => onSelect(c.id)}
              scaleTo={0.95}
              hover="chip"
              style={[styles.cityChip, active && { backgroundColor: colors.forest, borderColor: colors.forest }]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <T style={{ fontFamily: active ? fonts.semibold : fonts.medium, fontSize: 14.5 }} color={active ? colors.white : colors.ink}>{c.name}</T>
            </Tap>
          );
        })}
      </View>
    </Sheet>
  );
}

// Compact segmented control. The white "thumb" slides to the chosen option.
export function Segmented<K extends string>({ options, value, onChange, style }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const [w, setW] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.key === value));
  const seg = w > 0 ? (w - SEG_PAD * 2) / options.length : 0;
  const x = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (!seg) return;
    const to = index * seg;
    // Jump into place on first layout; slide on later changes.
    if (!placed.current || reduced) {
      x.value = to;
      placed.current = true;
    } else {
      x.value = withTiming(to, { duration: motion.base, easing: EASE_OUT });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, seg, reduced]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View style={[styles.seg, style]} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist">
      {seg > 0 && <Animated.View pointerEvents="none" style={[styles.segThumb, { width: seg }, thumb]} />}
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Tap
            key={o.key}
            onPress={() => onChange(o.key)}
            scaleTo={0.97}
            hover={active ? 'none' : 'clear'}
            style={[styles.segItem, active && seg === 0 && styles.segActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={o.label}
          >
            <T style={{ fontFamily: active ? fonts.semibold : fonts.medium, fontSize: 13.5 }} color={active ? colors.forest : colors.muted} numberOfLines={1}>
              {o.label}
            </T>
          </Tap>
        );
      })}
    </View>
  );
}

const SEG_PAD = 4;

// Edge-to-edge horizontal row of filter chips. The gutter padding lives inside the scroll
// content (so the last chip is never clipped), and the selected chip is scrolled fully into
// view, including when `value` changes from outside (e.g. a deep link from Home).
export function ChipRow<K extends string>({ options, value, onChange, style }: { options: readonly K[]; value: K; onChange: (k: K) => void; style?: StyleProp<ViewStyle> }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const boxes = useRef<Partial<Record<K, { x: number; w: number }>>>({});
  const offset = useRef(0);
  const viewW = useRef(0);
  const reveal = (k: K, animated = true) => {
    const b = boxes.current[k];
    if (!b || !viewW.current) return;
    const pad = space.gutter;
    if (b.x - pad < offset.current) ref.current?.scrollTo({ x: Math.max(0, b.x - pad), animated });
    else if (b.x + b.w + pad > offset.current + viewW.current) ref.current?.scrollTo({ x: b.x + b.w + pad - viewW.current, animated });
  };
  useEffect(() => {
    reveal(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={style}
      contentContainerStyle={styles.chipRow}
      onLayout={(e) => (viewW.current = e.nativeEvent.layout.width)}
      onScroll={(e) => (offset.current = e.nativeEvent.contentOffset.x)}
      scrollEventThrottle={32}
    >
      {options.map((o) => {
        const active = o === value;
        return (
          <View
            key={o}
            onLayout={(e) => {
              boxes.current[o] = { x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width };
              if (active) reveal(o, false);
            }}
          >
            {/* Re-keyed on selection so Android re-measures the label in its semibold weight. */}
            <Chip key={active ? `${o}-on` : o} label={o} active={active} onPress={() => onChange(o)} />
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  option: { flex: 1, padding: 14, borderRadius: radius.lg, borderWidth: 1.2, borderColor: colors.lineStrong, backgroundColor: colors.surface, minHeight: 112 },
  optionActive: { borderColor: colors.forest, backgroundColor: '#F7FAF5' },
  optionIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  check: { position: 'absolute', top: 12, right: 12, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' },
  field: { height: 54, borderRadius: radius.md, borderWidth: 1.2, borderColor: colors.inputBorder, backgroundColor: colors.surface, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.dangerSoft, marginBottom: 12 },
  locate: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderRadius: radius.md, backgroundColor: colors.sageSoft, marginBottom: 12 },
  cityChip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  chipRow: { paddingHorizontal: space.gutter, gap: 8, paddingVertical: 4 },
  seg: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 14, padding: SEG_PAD },
  segItem: { flex: 1, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  // Static fallback before the first layout pass.
  segActive: { backgroundColor: colors.surface },
  segThumb: {
    position: 'absolute',
    top: SEG_PAD,
    bottom: SEG_PAD,
    left: SEG_PAD,
    borderRadius: 11,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: '#1F3D2B',
    shadowOpacity: 0.07,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    // No Android elevation: it would lift the thumb above the labels.
  },
});
