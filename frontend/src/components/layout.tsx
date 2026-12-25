import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, type ScrollViewInstance, ScrollViewProps, StyleProp, StyleSheet, TextInput, useWindowDimensions, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space, TAB_BAR_SPACE } from '@/theme';
import { useKeyboardLift } from '@/hooks/useKeyboardLift';
import { useWide } from '@/hooks/useWide';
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
  const wide = useWide();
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
      // Reported without the navigation bar under the keyboard, which the page also runs behind.
      setKb(Math.max(1, e.endCoordinates.height + insets.bottom));
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [keyboard, insets.bottom]);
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
        { paddingBottom: (tabBar && !wide ? TAB_BAR_SPACE : wide ? 40 : 32) + insets.bottom, paddingTop: edgeTop ? insets.top + (wide ? 24 : 8) : 0 },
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
  const scrim = edgeTop ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: colors.bg }} /> : null;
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
// Sections the desktop sidebar opens directly: there is nothing to go back to on a wide screen.
const SIDEBAR_ROOTS = ['/services', '/decor', '/gifts', '/favorites', '/calendar'];

export function TopBar({ title, right, onBack, light }: { title?: string; right?: ReactNode; onBack?: () => void; light?: boolean }) {
  const router = useRouter();
  const wide = useWide();
  const pathname = usePathname();
  const hideBack = wide && !onBack && SIDEBAR_ROOTS.includes(pathname);
  // Desktop section pages: the sidebar shows where you are and the page has its own big heading,
  // so a lone small title floating above it is only noise. Keep any page actions on the right.
  if (hideBack && !right) return <View style={{ height: 16 }} />;
  return (
    <View style={[styles.topbar, wide && styles.topbarWide]}>
      {hideBack ? null : (
        <IconButton
          icon="chevron-back"
          onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
          bg={light ? 'rgba(255,255,255,0.92)' : colors.surface}
          accessibilityLabel="Go back"
        />
      )}
      {title && !hideBack ? (
        // Desktop: the title sits beside the back button, like a breadcrumb. Phones: centred.
        <T
          variant="subheading"
          style={wide ? { flex: 1, fontSize: 18 } : { flex: 1, textAlign: 'center', fontSize: 17 }}
          numberOfLines={1}
          accessibilityRole="header"
        >
          {title}
        </T>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      <View style={{ minWidth: wide ? 0 : 44, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' }}>{right}</View>
    </View>
  );
}

// Bottom sheet built on Modal, kept above the on-screen keyboard. Opening: the backdrop fades in and the sheet glides up 48px.
// Closing: the reverse, quicker (180ms), then the Modal is hidden. The content shown while
// closing is the last content from while it was open, so callers can clear their state in
// onClose without the sheet emptying mid-animation. Reduce motion: appears and disappears.
const SHEET_OPEN_MS = 300;
const SHEET_CLOSE_MS = 180;
const EASE_IN = Easing.in(Easing.quad);

export function Sheet({ visible, onClose, title, children, footer }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  // Wide browser windows show the sheet as a centred dialog.
  const wide = useWide();
  // On a short desktop window the dialog (title, list and footer) must still fit on screen.
  const { height: winH } = useWindowDimensions();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollY = useRef(0);
  const scrollH = useRef(0);
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const { open: kbOpen, lift, viewH, onLayout } = useKeyboardLift(visible || mounted);
  const p = useSharedValue(0);
  const shown = useRef({ title, children, footer });
  // A double click on the opener would otherwise land on the backdrop and close the sheet at once.
  const openedAt = useRef(0);
  if (visible) shown.current = { title, children, footer };

  useEffect(() => {
    if (visible) {
      openedAt.current = Date.now();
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

  // The keyboard goes away when the sheet opens (or the page's field would bring it back once the
  // sheet is gone) and when it closes or is removed.
  useEffect(() => {
    if (!visible || Platform.OS === 'web') return;
    Keyboard.dismiss();
    return () => Keyboard.dismiss();
  }, [visible]);

  // Once the sheet has shrunk for the keyboard, bring the field being typed in back into view.
  useEffect(() => {
    if (!kbOpen) return;
    const t = setTimeout(() => {
      const content = scrollRef.current?.getInnerViewRef();
      if (!content) return;
      TextInput.State.currentlyFocusedInput()?.measureLayout(content, (_x, y, _w, h) => {
        const over = y + h + 24 - (scrollY.current + scrollH.current);
        // A field taller than the space left keeps its first line in view.
        if (over > 0) scrollRef.current?.scrollTo({ y: Math.min(scrollY.current + over, Math.max(0, y - 36)), animated: true });
      });
    }, 80);
    return () => clearTimeout(t);
  }, [kbOpen, lift, viewH]);

  const backdrop = useAnimatedStyle(() => ({ opacity: p.value }));
  const sheet = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value * 1.6), transform: [{ translateY: (1 - p.value) * 48 }] }));
  const c = shown.current;
  if (!mounted && !visible) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View
        onLayout={onLayout}
        style={[{ flex: 1, justifyContent: 'flex-end', paddingTop: insets.top + 12, paddingBottom: lift }, wide && { justifyContent: 'center', alignItems: 'center', padding: 32 }]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(12,26,17,0.45)' }, backdrop]}>
          {/* Not a Tab stop: the close button is the keyboard way out (Escape works too). */}
          <Pressable style={StyleSheet.absoluteFill} onPress={visible ? () => { if (Date.now() - openedAt.current > 350) onClose(); } : undefined} accessibilityLabel="Close" focusable={false} />
        </Animated.View>
        <Animated.View pointerEvents={visible ? 'auto' : 'none'} style={[styles.sheet, { paddingBottom: (kbOpen ? 0 : insets.bottom) + 16 }, wide && styles.sheetWide, sheet]}>
          {!wide && <View style={styles.grabber} />}
          {c.title && (
            <View style={styles.sheetHead}>
              <T variant="heading">{c.title}</T>
              <IconButton icon="close" size={38} onPress={onClose} accessibilityLabel="Close" />
            </View>
          )}
          <ScrollView
            ref={scrollRef}
            style={{ flexGrow: 0, maxHeight: wide ? Math.max(240, Math.min(600, winH - 240)) : 520 }}
            contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: 8 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={32}
            onScroll={(e) => (scrollY.current = e.nativeEvent.contentOffset.y)}
            onLayout={(e) => (scrollH.current = e.nativeEvent.layout.height)}
          >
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
    <Tap
      onPress={onPress}
      scaleTo={0.985}
      hover={onPress ? 'row' : 'none'}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      style={[styles.row, !last && styles.rowBorder]}
    >
      <View style={[styles.rowIcon, { backgroundColor: danger ? colors.dangerSoft : tint }]}>
        <Ionicons name={icon} size={19} color={danger ? colors.danger : colors.forest} />
      </View>
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong" color={danger ? colors.danger : colors.ink}>{title}</T>
        {!!subtitle && <T variant="caption" numberOfLines={1}>{subtitle}</T>}
      </View>
      {right ?? (onPress && <Ionicons name="chevron-forward" size={18} color={colors.faint} />)}
    </Tap>
  );
}

const styles = StyleSheet.create({
  topbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.gutter, paddingBottom: 12, gap: 12 },
  topbarWide: { gap: 14, paddingBottom: 16 },
  // Shrinks (the content scrolls) when the keyboard or a short screen leaves less room.
  sheet: { flexShrink: 1, backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 10 },
  sheetWide: { width: '100%', maxWidth: 560, borderRadius: radius.xl, paddingTop: 16 },
  grabber: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 8 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter, paddingVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
  rowIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
