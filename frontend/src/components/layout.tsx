import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, type ScrollViewInstance, ScrollViewProps, StyleProp, StyleSheet, TextInput, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space, TAB_BAR_SPACE } from '@/theme';
import { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Animated, EASE_OUT, useReducedMotion } from './motion';
import { IconButton, T, Tap } from './ui';

type IconName = keyof typeof Ionicons.glyphMap;

// Scrollable page with safe-area padding and optional pull-to-refresh.
export function Page({
  children,
  tabBar,
  refreshing,
  onRefresh,
  contentStyle,
  edgeTop = true,
  keyboard,
  overlay,
  ...rest
}: ScrollViewProps & {
  children: ReactNode;
  tabBar?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  edgeTop?: boolean;
  keyboard?: boolean;
  overlay?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const [kb, setKb] = useState(0);
  const kbTop = useRef(0);
  // Android draws edge to edge, so the window doesn't shrink for the keyboard:
  // add room below the content and lift the focused field above the keyboard.
  useEffect(() => {
    if (!keyboard || Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      kbTop.current = e.endCoordinates.screenY;
      setKb(e.endCoordinates.height);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [keyboard]);
  useEffect(() => {
    if (!kb) return;
    // Runs once the extra bottom room is laid out, so the scroll isn't clamped.
    const t = setTimeout(() => {
      // measure() gives screen coordinates, the same space as the keyboard's screenY.
      TextInput.State.currentlyFocusedInput()?.measure((_x, _y, _w, h, _px, y) => {
        // Leave room for the field's border and the hint or counter under it.
        const over = y + Math.min(h, 140) + 56 - kbTop.current;
        if (over > 0) scrollRef.current?.scrollTo({ y: offset.current + over, animated: true });
      });
    }, 80);
    return () => clearTimeout(t);
  }, [kb]);
  const scroll = (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={[
        { paddingTop: edgeTop ? insets.top + 8 : 0, paddingBottom: (tabBar ? TAB_BAR_SPACE : 32) + insets.bottom },
        contentStyle,
        kb > 0 && { paddingBottom: kb + 32 },
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.forest} colors={[colors.forest]} progressViewOffset={insets.top} /> : undefined}
      scrollEventThrottle={16}
      {...rest}
      onScroll={(e) => {
        offset.current = e.nativeEvent.contentOffset.y;
        rest.onScroll?.(e);
      }}
    >
      {children}
    </ScrollView>
  );
  // Keeps scrolled content from running under the transparent status bar.
  const scrim = edgeTop ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: colors.bg, opacity: 0.96 }} /> : null;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={keyboard && Platform.OS === 'ios' ? 'padding' : undefined} enabled={!!keyboard}>
      {scroll}
      {scrim}
      {overlay}
    </KeyboardAvoidingView>
  );
}

export const Gutter = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ paddingHorizontal: space.gutter }, style]}>{children}</View>
);

// Stack screen header: round back button, optional centred title and right slot.
export function TopBar({ title, right, onBack, light }: { title?: string; right?: ReactNode; onBack?: () => void; light?: boolean }) {
  const router = useRouter();
  return (
    <View style={styles.topbar}>
      <IconButton
        icon="chevron-back"
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        bg={light ? 'rgba(255,255,255,0.92)' : colors.surface}
      />
      {title ? (
        <T variant="subheading" style={{ flex: 1, textAlign: 'center', fontSize: 17 }} numberOfLines={1}>
          {title}
        </T>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

// Bottom sheet built on Modal. Opening: the backdrop fades in and the sheet glides up 48px.
// Closing: the reverse, quicker (180ms), then the Modal is hidden. The content shown while
// closing is the last content from while it was open, so callers can clear their state in
// onClose without the sheet emptying mid-animation. Reduce motion: appears and disappears.
const SHEET_OPEN_MS = 300;
const SHEET_CLOSE_MS = 180;
const EASE_IN = Easing.in(Easing.quad);

export function Sheet({ visible, onClose, title, children, footer }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const p = useSharedValue(0);
  const shown = useRef({ title, children, footer });
  if (visible) shown.current = { title, children, footer };

  useEffect(() => {
    if (visible) {
      setMounted(true);
      p.value = reduced ? 1 : withTiming(1, { duration: SHEET_OPEN_MS, easing: EASE_OUT });
      return;
    }
    if (reduced) {
      p.value = 0;
      setMounted(false);
      return;
    }
    p.value = withTiming(0, { duration: SHEET_CLOSE_MS, easing: EASE_IN });
    const t = setTimeout(() => setMounted(false), SHEET_CLOSE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduced]);

  const backdrop = useAnimatedStyle(() => ({ opacity: p.value }));
  const sheet = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value * 1.6), transform: [{ translateY: (1 - p.value) * 48 }] }));
  const c = shown.current;
  if (!mounted && !visible) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(12,26,17,0.45)' }, backdrop]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={visible ? onClose : undefined} accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View pointerEvents={visible ? 'auto' : 'none'} style={[styles.sheet, { paddingBottom: insets.bottom + 16 }, sheet]}>
          <View style={styles.grabber} />
          {c.title && (
            <View style={styles.sheetHead}>
              <T variant="heading">{c.title}</T>
              <IconButton icon="close" size={38} onPress={onClose} />
            </View>
          )}
          <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
            {c.children}
          </ScrollView>
          {c.footer && <View style={{ paddingHorizontal: space.gutter, paddingTop: 12 }}>{c.footer}</View>}
        </Animated.View>
      </View>
    </Modal>
  );
}

// Row used in settings-style lists.
export function ListRow({
  icon,
  title,
  subtitle,
  onPress,
  right,
  tint = colors.sageSoft,
  danger,
  last,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
  tint?: string;
  danger?: boolean;
  last?: boolean;
}) {
  return (
    <Tap onPress={onPress} scaleTo={0.985} style={[styles.row, !last && styles.rowBorder]}>
      <View style={[styles.rowIcon, { backgroundColor: danger ? colors.dangerSoft : tint }]}>
        <Ionicons name={icon} size={19} color={danger ? colors.danger : colors.forest} />
      </View>
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong" color={danger ? colors.danger : colors.ink}>{title}</T>
        {subtitle && <T variant="caption" numberOfLines={1}>{subtitle}</T>}
      </View>
      {right ?? (onPress && <Ionicons name="chevron-forward" size={18} color={colors.faint} />)}
    </Tap>
  );
}

const styles = StyleSheet.create({
  topbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.gutter, paddingBottom: 12, gap: 12 },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 10 },
  grabber: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 8 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter, paddingVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
  rowIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
