// Core building blocks shared across every screen.
import { Ionicons } from '@expo/vector-icons';
import { Image, type ImageProps } from 'expo-image';
import { useRouter } from 'expo-router';
import { ComponentRef, ReactNode, Ref, useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useAutoGrow } from '@/hooks/useAutoGrow';
import { imageUrl, largeImageUrl } from '@/lib/api';
import { colors, fonts, radius, softShadow } from '@/theme';
import { Fade, hoverProps, type HoverKind, PressableScale, Rise, SkeletonList, type SkeletonVariant } from './motion';

type IconName = keyof typeof Ionicons.glyphMap;

// ---------- Typography ----------
type Variant = 'display' | 'title' | 'heading' | 'subheading' | 'body' | 'bodyStrong' | 'caption' | 'eyebrow' | 'label';

// Sizes: body 15.5/23, caption 13/19 (never below 12 anywhere), eyebrow 12 caps.
// Colours: ink (15:1) for headings/values, text (9.5:1) for body, muted (5.6:1) for secondary.
// `faint` is NOT a text colour (placeholders/disabled only).
const variantStyle: Record<Variant, TextStyle> = {
  display: { fontFamily: fonts.serif, fontSize: 38, lineHeight: 44, color: colors.ink, letterSpacing: -0.5 },
  title: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 36, color: colors.ink, letterSpacing: -0.3 },
  heading: { fontFamily: fonts.serif, fontSize: 23, lineHeight: 29, color: colors.ink },
  subheading: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.ink },
  body: { fontFamily: fonts.regular, fontSize: 15.5, lineHeight: 23, color: colors.text },
  bodyStrong: { fontFamily: fonts.medium, fontSize: 15.5, lineHeight: 22, color: colors.ink },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.muted },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colors.forestSoft, letterSpacing: 1.6, textTransform: 'uppercase' },
  label: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.text },
};

// Exported so non-T text (AnimatedNumber, TextInput, custom Text) can match the scale.
export const typeStyles = variantStyle;

// Tightens vertical centring of single-line labels inside fixed-height controls on Android.
const crisp: TextStyle = Platform.OS === 'android' ? { includeFontPadding: false, textAlignVertical: 'center' } : {};

export function T({ variant = 'body', style, color, center, ...rest }: TextProps & { variant?: Variant; color?: string; center?: boolean }) {
  return <Text {...rest} style={[variantStyle[variant], color && { color }, center && { textAlign: 'center' }, style]} />;
}

// ---------- Pressable with scale feedback ----------
// Props: PressableProps + style, haptic (default true), scaleTo (default 0.97). See motion.tsx.
export const Tap = PressableScale;

// ---------- Button ----------
type ButtonKind = 'primary' | 'secondary' | 'outline' | 'ghost' | 'light' | 'outlineLight' | 'danger';

// Label contrast: primary 12.4:1, secondary 10:1, outline/ghost 11.6:1, danger 5.0:1.
const btnColors: Record<ButtonKind, { bg: string; fg: string; border?: string }> = {
  primary: { bg: colors.forest, fg: colors.white },
  secondary: { bg: colors.sage, fg: colors.forest },
  outline: { bg: 'transparent', fg: colors.forest, border: colors.forest },
  ghost: { bg: 'transparent', fg: colors.forest },
  light: { bg: colors.white, fg: colors.forest },
  outlineLight: { bg: 'rgba(255,255,255,0.08)', fg: colors.white, border: 'rgba(255,255,255,0.7)' },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
};
// Disabled buttons use solid colours instead of fading the whole control: muted on surfaceAlt
// (5.25:1) on light surfaces; a translucent white fill with onDarkMuted text on photos/forest.
const onDarkKinds: ButtonKind[] = ['light', 'outlineLight'];
// Hover feedback on the web (see HoverKind in motion.tsx).
const btnHover: Record<ButtonKind, HoverKind> = { primary: 'solid', secondary: 'solid', light: 'solid', danger: 'solid', outline: 'clear', ghost: 'clear', outlineLight: 'clearLight' };
const disabledColors = (kind: ButtonKind, c: { bg: string; fg: string; border?: string }) =>
  onDarkKinds.includes(kind)
    ? { bg: 'rgba(255,255,255,0.18)', fg: colors.onDarkMuted, border: 'rgba(255,255,255,0.4)', opacity: 1 }
    : { bg: c.bg === 'transparent' ? 'transparent' : colors.surfaceAlt, fg: colors.muted, border: c.border ? colors.lineStrong : undefined, opacity: 1 };

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  iconRight,
  loading,
  disabled,
  small,
  style,
}: {
  title: string;
  onPress?: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = disabled ? disabledColors(kind, btnColors[kind]) : { ...btnColors[kind], opacity: 1 };
  return (
    <Tap
      onPress={onPress}
      disabled={disabled || loading}
      hover={btnHover[kind]}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={[
        styles.btn,
        small && styles.btnSmall,
        { backgroundColor: c.bg, borderColor: c.border ?? 'transparent', borderWidth: c.border ? 1.2 : 0, opacity: c.opacity },
        style,
      ]}
    >
      {/* While loading the label stays (invisible) so the button keeps its size: no jump. */}
      <View style={[styles.btnInner, loading && { opacity: 0 }]}>
        {!!icon && <Ionicons name={icon} size={small ? 16 : 18} color={c.fg} />}
        <Text style={[styles.btnText, small && { fontSize: 14.5 }, { color: c.fg }]} numberOfLines={1}>{title}</Text>
        {!!iconRight && <Ionicons name={iconRight} size={small ? 15 : 17} color={c.fg} />}
      </View>
      {loading && (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <ActivityIndicator color={c.fg} />
        </View>
      )}
    </Tap>
  );
}

// ---------- Icon button ----------
export function IconButton({
  icon,
  onPress,
  size = 44,
  color = colors.ink,
  bg = colors.surface,
  style,
  bordered = true,
  accessibilityLabel,
  disabled,
}: {
  icon: IconName;
  onPress?: () => void;
  size?: number;
  color?: string;
  bg?: string;
  style?: StyleProp<ViewStyle>;
  bordered?: boolean;
  accessibilityLabel?: string;
  // Announced as unavailable, no hover or press feedback, and a faint icon.
  disabled?: boolean;
}) {
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      scaleTo={0.9}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      // Every icon-only button needs a name; the icon's own name is a last resort ("receipt").
      accessibilityLabel={accessibilityLabel ?? icon.replace(/-(outline|sharp)$/, '').replace(/-/g, ' ')}
      style={[
        { width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' },
        bordered && { borderWidth: 1, borderColor: colors.line },
        disabled && { opacity: 0.55 },
        style,
      ]}
    >
      <Ionicons name={icon} size={size * 0.45} color={disabled ? colors.faint : color} />
    </Tap>
  );
}

// ---------- Text input ----------
export function Input({
  label,
  icon,
  error,
  secure,
  style,
  inputStyle,
  right,
  pill,
  ref,
  ...rest
}: TextInputProps & { label?: string; icon?: IconName; error?: string | null; secure?: boolean; right?: ReactNode; inputStyle?: StyleProp<ViewStyle>; pill?: boolean; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secure);
  // Multi-line fields grow with their text on every platform (browsers need help to).
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  useAutoGrow(field, rest.value, { enabled: !!rest.multiline, min: 72, max: 220 });
  const setField = useCallback(
    (node: ComponentRef<typeof TextInput> | null) => {
      field.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref]
  );
  return (
    <View style={style}>
      {!!label && <T variant="label" style={{ marginBottom: 8 }}>{label}</T>}
      <View
        {...hoverProps(error || rest.editable === false ? 'none' : 'field')}
        style={[
          styles.input,
          pill && { borderRadius: radius.pill, height: 48, paddingHorizontal: 18 },
          focused && styles.inputFocused,
          !!error && { borderColor: colors.danger },
          rest.multiline && { height: 'auto', minHeight: 104, alignItems: 'flex-start', paddingVertical: 14 },
          inputStyle,
        ]}
      >
        {!!icon && <Ionicons name={icon} size={19} color={focused ? colors.forest : colors.muted} style={rest.multiline ? { marginTop: 2 } : undefined} />}
        <TextInput
          ref={setField}
          placeholderTextColor={colors.placeholder}
          accessibilityLabel={label}
          {...rest}
          secureTextEntry={hidden}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[
            styles.inputText,
            rest.multiline && { textAlignVertical: 'top', alignSelf: 'stretch', minHeight: 72 },
            // Browsers draw their own focus rectangle inside the rounded field; the wrapper's
            // focused border already shows focus.
            Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
          ]}
        />
        {secure && (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
          >
            <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={19} color={colors.muted} />
          </Pressable>
        )}
        {right}
      </View>
      {!!error && (
        <View style={styles.inputError}>
          <Ionicons name="alert-circle" size={14} color={colors.danger} style={{ marginTop: 2 }} />
          <T variant="caption" color={colors.danger} style={{ flex: 1, fontFamily: fonts.medium }}>{error}</T>
        </View>
      )}
    </View>
  );
}

// ---------- Chip ----------
export function Chip({
  label,
  active,
  onPress,
  icon,
  swatch,
  style,
  tone = 'forest',
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: IconName;
  swatch?: string;
  style?: StyleProp<ViewStyle>;
  tone?: 'forest' | 'sage';
}) {
  const activeBg = tone === 'forest' ? colors.forest : colors.sage;
  const activeFg = tone === 'forest' ? colors.white : colors.forest;
  return (
    <Tap
      onPress={onPress}
      scaleTo={0.94}
      hover={onPress ? 'chip' : 'none'}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={label}
      // Announced as "selected" on Android/iOS and as aria-pressed in browsers (see webAria).
      accessibilityState={{ selected: !!active }}
      style={[
        styles.chip,
        { backgroundColor: active ? activeBg : colors.surface, borderColor: active ? activeBg : colors.lineStrong },
        style,
      ]}
    >
      {!!swatch && <View style={[styles.swatch, { backgroundColor: swatch }]} />}
      {!!icon && <Ionicons name={icon} size={15} color={active ? activeFg : colors.text} />}
      <Text style={[styles.chipText, { color: active ? activeFg : colors.text }, active && { fontFamily: fonts.semibold }]} numberOfLines={1}>{label}</Text>
    </Tap>
  );
}

// ---------- Pill / badge ----------
export function Pill({ label, icon, bg = colors.sageSoft, fg = colors.forest, style }: { label: string; icon?: IconName; bg?: string; fg?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }, style]}>
      {!!icon && <Ionicons name={icon} size={12} color={fg} />}
      <Text style={[styles.pillText, { color: fg }]}>{label}</Text>
    </View>
  );
}

// ---------- Card ----------
export function Card({ children, style, onPress, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; padded?: boolean }) {
  const s = [styles.card, padded && { padding: 18 }, style];
  return onPress ? (
    <Tap onPress={onPress} style={s} scaleTo={0.98} hover="lift" accessibilityRole="button">
      {children}
    </Tap>
  ) : (
    <View style={s}>{children}</View>
  );
}

// ---------- Section header ----------
export function SectionHeader({ eyebrow, title, action, onAction, style }: { eyebrow?: string; title: string; action?: string; onAction?: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 14 }, style]}>
      <View style={{ flex: 1 }}>
        {!!eyebrow && <T variant="eyebrow" style={{ marginBottom: 6 }}>{eyebrow}</T>}
        <T variant="heading">{title}</T>
      </View>
      {action && (
        <Pressable
          onPress={onAction}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={action}
          {...hoverProps('clear')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, paddingHorizontal: 6, marginRight: -6, borderRadius: 8 }}
        >
          <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.forest }}>{action}</Text>
          <Ionicons name="arrow-forward" size={15} color={colors.forest} style={{ transform: [{ rotate: '-45deg' }] }} />
        </Pressable>
      )}
    </View>
  );
}

// ---------- Avatar ----------
export function Avatar({ name, color = colors.blush, size = 44 }: { name: string; color?: string; size?: number }) {
  const letters = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: fonts.semibold, fontSize: size * 0.34, color: colors.forest }}>{letters}</Text>
    </View>
  );
}

// ---------- Fade-in on mount (legacy name; same as motion.tsx <Rise>) ----------
export function FadeIn({ children, delay = 0, style, distance = 12, skip }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle>; distance?: number; skip?: boolean }) {
  return (
    <Rise delay={delay} distance={distance} style={style} skip={skip}>
      {children}
    </Rise>
  );
}

// ---------- Remote image with caching defaults ----------
// <Img src={flower.image} style={{ width: 120, height: 120, borderRadius: 16 }} />
// src: relative API path ("/images/...", "/uploads/...") or full URL; or pass `source` as usual.
// large: the 1920px version of a flower or garden photo, for banners and full-width heroes.
// Defaults: cachePolicy "memory-disk", 200 ms cross-fade, contentFit "cover", recyclingKey = url.
export function Img({ src, large, source, cachePolicy = 'memory-disk', transition = 200, contentFit = 'cover', ...rest }: ImageProps & { src?: string | null; large?: boolean }) {
  const uri = src !== undefined ? (large ? largeImageUrl(src) : imageUrl(src)) : undefined;
  return (
    <Image
      {...rest}
      source={uri ? { uri } : source}
      recyclingKey={rest.recyclingKey ?? uri}
      cachePolicy={cachePolicy}
      transition={transition}
      contentFit={contentFit}
    />
  );
}

// ---------- States ----------
// <Loading />                     3 shimmering card placeholders (default)
// <Loading variant="grid" />      also "rows" | "detail" | "spinner"; `count` to change how many
// <Loading label="Working…" />    spinner + message (for actions/processing, not list loads)
export function Loading({ label, variant, count }: { label?: string; variant?: SkeletonVariant | 'spinner'; count?: number }) {
  if (variant === 'spinner' || (label && !variant)) {
    return (
      <Fade delay={80} style={{ paddingVertical: 56, alignItems: 'center', gap: 14 }}>
        <ActivityIndicator color={colors.forest} size="large" />
        {!!label && <T variant="label" color={colors.muted}>{label}</T>}
      </Fade>
    );
  }
  return <SkeletonList variant={variant ?? 'cards'} count={count} style={{ paddingTop: 4 }} />;
}

export function EmptyState({ icon = 'leaf-outline', title, text, action, onAction, actionIcon, secondary, onSecondary }: { icon?: IconName; title: string; text?: string; action?: string; onAction?: () => void; actionIcon?: IconName; secondary?: string; onSecondary?: () => void }) {
  return (
    <Rise style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={30} color={colors.forest} />
      </View>
      <T variant="heading" center>{title}</T>
      {!!text && <T variant="body" center color={colors.muted} style={{ marginTop: 6, maxWidth: 440 }}>{text}</T>}
      {(!!action || !!secondary) && (
        <View style={styles.emptyActions}>
          {!!secondary && <Button title={secondary} onPress={onSecondary} small kind="outline" />}
          {!!action && <Button title={action} onPress={onAction} small icon={actionIcon} />}
        </View>
      )}
    </Rise>
  );
}

// A record that doesn't exist (deleted, or a mistyped / out-of-date link). Retrying can never
// help, so it offers a way out instead: back to the previous page, or home.
// <NotFoundState thing="booking" />  ->  "This booking doesn't exist"
export function NotFoundState({ thing, title, text, action, onAction }: { thing?: string; title?: string; text?: string; action?: string; onAction?: () => void }) {
  const router = useRouter();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <EmptyState
      icon="search-outline"
      title={title ?? (thing ? `This ${thing} doesn’t exist` : 'We couldn’t find that')}
      text={text ?? 'It may have been removed, or the link is old.'}
      action={action ?? 'Go back'}
      actionIcon={action ? undefined : 'arrow-back'}
      onAction={onAction ?? goBack}
    />
  );
}

// Server replies for missing records ("Booking not found.", "This plan could not be found.").
const NOT_FOUND_RE = /\b(not found|could not be found|couldn[’']t be found|doesn[’']t exist|no longer exists)\b/i;

// Failed load. Network/server problems offer "Try again". A 404 (pass `status` from useFetch's
// errorStatus, or `notFound`) shows the not-found state instead; replies that say "not found"
// are recognised even without a status. `thing` names the record: "booking", "decor plan".
export function ErrorState({ message, onRetry, status, notFound, thing }: { message: string; onRetry?: () => void; status?: number | null; notFound?: boolean; thing?: string }) {
  if (notFound || status === 404 || ((status == null || status === 400) && NOT_FOUND_RE.test(message))) return <NotFoundState thing={thing} />;
  const offline = status === 0;
  return (
    <EmptyState
      icon={offline ? 'cloud-offline-outline' : 'alert-circle-outline'}
      title={offline ? 'Couldn’t connect' : status === 403 ? 'You can’t open this' : 'Couldn’t load this'}
      text={message}
      action={onRetry && status !== 403 ? 'Try again' : undefined}
      actionIcon="refresh"
      onAction={onRetry}
    />
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: 1, backgroundColor: colors.line }, style]} />;
}

const styles = StyleSheet.create({
  btn: {
    height: 54,
    borderRadius: radius.md,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnSmall: { height: 42, paddingHorizontal: 16, borderRadius: 12 },
  btnInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, flexShrink: 1, minWidth: 0 },
  btnText: { fontFamily: fonts.semibold, fontSize: 16, letterSpacing: 0.1, ...crisp },
  input: {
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
  inputFocused: { borderColor: colors.forest, backgroundColor: '#FFFFFF' },
  inputText: { minWidth: 0, flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.ink, paddingVertical: 0, ...crisp },
  inputError: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 6 },
  chip: {
    height: 38,
    paddingHorizontal: 15,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipText: { fontFamily: fonts.medium, fontSize: 14, ...crisp },
  swatch: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, alignSelf: 'flex-start' },
  pillText: { fontFamily: fonts.semibold, fontSize: 12.5, letterSpacing: 0.1, ...crisp },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, ...softShadow },
  empty: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24 },
  // A soft halo around the icon: sage disc inside a paler ring.
  emptyIcon: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.sage, borderWidth: 8, borderColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  emptyActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 18 },
});
