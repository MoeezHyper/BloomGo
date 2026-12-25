import { Ionicons } from '@expo/vector-icons';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Animated, EASE_OUT, presets, Rise, useReducedMotion } from '@/components/motion';
import { Chip, IconButton, Img, T, Tap } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useAutoGrow } from '@/hooks/useAutoGrow';
import { useKeyboardLift } from '@/hooks/useKeyboardLift';
import { api } from '@/lib/api';
import { prefetch } from '@/lib/cache';
import { colors, fonts, motion, radius, space, TAB_BAR_SPACE } from '@/theme';
import { useWide } from '@/hooks/useWide';

type FlowerRef = { slug: string; name: string; localName: string; image: string };
// A page of the app the reply is about, e.g. { label: 'Book a gardener', href: '/services/book' }.
type ReplyLink = { label: string; href: string };
// What the chat is about so far (flower, city). Sent back with every question.
type ChatContext = { flowerSlug?: string; city?: string };
type Msg = { id: string; from: 'bot' | 'user'; text: string; flowers?: FlowerRef[]; links?: ReplyLink[]; error?: boolean };
type ChatReply = { reply: string; suggestions?: string[]; flowers?: FlowerRef[]; links?: ReplyLink[]; context?: ChatContext };

const STARTERS = [
  { icon: 'calendar-outline' as const, text: 'What should I plant this month?' },
  { icon: 'water-outline' as const, text: 'How often should I water roses?' },
  { icon: 'leaf-outline' as const, text: 'Why are my leaves turning yellow?' },
  { icon: 'paw-outline' as const, text: 'Which flowers are safe for pets?' },
];

// One bouncing dot of the typing indicator (UI-thread loop; static when reduce-motion is on).
function Dot({ i }: { i: number }) {
  const reduced = useReducedMotion();
  const v = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    v.value = withDelay(
      i * 140,
      withRepeat(withSequence(withTiming(1, { duration: 300, easing: EASE_OUT }), withTiming(0, { duration: 300 }), withTiming(0, { duration: 220 })), -1, false)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);
  const style = useAnimatedStyle(() => ({ opacity: reduced ? 0.7 : 0.35 + 0.65 * v.value, transform: [{ translateY: -4 * v.value }] }));
  return <Animated.View style={[styles.dot, style]} />;
}

function TypingDots() {
  return (
    <Animated.View
      entering={presets.enter}
      exiting={presets.exit}
      style={[styles.bot, styles.typing]}
      accessibilityLabel="Flora is typing"
      accessibilityLiveRegion="polite"
    >
      <Dot i={0} />
      <Dot i={1} />
      <Dot i={2} />
    </Animated.View>
  );
}

// New chat bubbles fade in and lift into place (once, when they are added).
const bubbleIn = FadeInDown.duration(motion.slow).easing(EASE_OUT);

export default function AssistantScreen() {
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ flower?: string; ask?: string; t?: string }>();
  const keyboard = useKeyboardLift();
  const reduced = useReducedMotion();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [context, setContext] = useState<ChatContext>({});
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Whether the newest message is in view, so the chat only follows it when it was.
  const atEnd = useRef(true);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const web = Platform.OS === 'web';
  useAutoGrow(inputRef, input, { min: 44, max: 110 });
  // Bumped by "Start a new chat": a reply to the old chat is then ignored.
  const chat = useRef(0);

  async function send(text: string, ctx = context) {
    const message = text.trim();
    if (!message || busy) return;
    const mine = chat.current;
    setInput('');
    // On a desktop the cursor stays in the box so the next question can be typed straight away.
    if (wide) inputRef.current?.focus();
    setSuggestions([]);
    setMessages((m) => [...m, { id: `u${Date.now()}`, from: 'user', text: message }]);
    setBusy(true);
    try {
      // A short pause makes the reply feel considered rather than instant.
      const [r] = await Promise.all([api<ChatReply>('/chat', { method: 'POST', body: { message, context: ctx } }), new Promise((res) => setTimeout(res, 550))]);
      if (chat.current !== mine) return;
      setMessages((m) => [...m, { id: `b${Date.now()}`, from: 'bot', text: r.reply, flowers: r.flowers, links: r.links }]);
      setSuggestions(r.suggestions ?? []);
      setContext(r.context ?? {});
    } catch (e: any) {
      if (chat.current !== mine) return;
      setMessages((m) => [...m, { id: `e${Date.now()}`, from: 'bot', text: e.message || 'Something went wrong. Please try again.', error: true }]);
    } finally {
      if (chat.current === mine) setBusy(false);
    }
  }

  function newChat() {
    chat.current += 1;
    setMessages([]);
    setSuggestions([]);
    setContext({});
    setBusy(false);
  }

  // Opened from a flower page: ask about that flower straight away.
  useEffect(() => {
    if (params.ask) send(params.ask, { ...context, flowerSlug: params.flower });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.t]);

  useEffect(() => {
    atEnd.current = true;
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [messages, busy]);

  const flowerRoute = (slug: string) => router.push(`/flower/${slug}`);
  // With the keyboard open the tab bar hides, and the message box sits just above the keys.
  const bottomPad = keyboard.open ? keyboard.lift + 10 : wide ? 20 : TAB_BAR_SPACE - 18 + insets.bottom;
  const canSend = !!input.trim() && !busy;

  return (
    <View onLayout={keyboard.onLayout} style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Desktop: the divider spans the content column only, lined up with the cards below. */}
      <View style={[styles.header, { paddingTop: insets.top + (wide ? 24 : 10) }, wide && { marginHorizontal: space.gutter, paddingHorizontal: 0 }]}>
        <View style={styles.avatar}>
          <Ionicons name="leaf" size={20} color={colors.white} />
          <View style={styles.online} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="heading" style={{ fontSize: 22, lineHeight: 26 }}>Flora</T>
          <T variant="caption">Your plant-care assistant</T>
        </View>
        {messages.length > 0 && (
          <IconButton
            icon="refresh"
            size={40}
            accessibilityLabel="Start a new chat"
            onPress={newChat}
          />
        )}
      </View>

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.gutter, paddingBottom: 16, gap: 12, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={({ nativeEvent: e }) => {
          atEnd.current = e.contentOffset.y + e.layoutMeasurement.height >= e.contentSize.height - 40;
        }}
        // The keyboard, a longer question or the suggestions take room from the chat: stay on the newest message.
        onLayout={() => {
          if (atEnd.current && messages.length) setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 30);
        }}
      >
        {messages.length === 0 && (
          <Rise style={{ flex: 1, justifyContent: 'center', paddingVertical: 20 }}>
            <View style={styles.introIcon}>
              <Ionicons name="chatbubbles-outline" size={30} color={colors.forest} />
            </View>
            <T variant="display" center style={{ fontSize: 34, lineHeight: 40 }}>
              Salam{user ? `, ${user.name.split(' ')[0]}` : ''}.{'\n'}How can I help?
            </T>
            <T variant="body" center color={colors.muted} style={{ marginTop: 10, paddingHorizontal: 10 }}>
              Ask about watering, sunlight, pests, or what to plant this season. I know every flower in the library.
            </T>
            {/* Desktop: a 2 x 2 grid of starters instead of four stretched rows. */}
            <View style={wide ? styles.starterGrid : { gap: 10, marginTop: 26 }}>
              {STARTERS.map((s, i) => (
                <Rise key={s.text} index={i} delay={150} style={wide ? styles.starterCell : undefined}>
                  <Tap onPress={() => send(s.text)} style={[styles.starter, wide && { flex: 1 }]} scaleTo={0.98} hover="lift" accessibilityRole="button">
                    <View style={styles.starterIcon}>
                      <Ionicons name={s.icon} size={17} color={colors.forest} />
                    </View>
                    <T variant="bodyStrong" style={{ flex: 1, fontSize: 14.5 }}>{s.text}</T>
                    <Ionicons name="arrow-forward" size={16} color={colors.muted} />
                  </Tap>
                </Rise>
              ))}
            </View>
          </Rise>
        )}

        {messages.map((m) => (
          <Animated.View key={m.id} entering={reduced ? undefined : bubbleIn} style={{ alignItems: m.from === 'user' ? 'flex-end' : 'flex-start' }}>
            <View style={[m.from === 'user' ? styles.user : m.error ? [styles.bot, styles.errorBubble] : styles.bot, wide && styles.bubbleWide]}>
              {m.error && (
                <View style={styles.errorHead}>
                  <Ionicons name="alert-circle" size={15} color={colors.danger} />
                  <T variant="label" color={colors.danger} style={{ fontFamily: fonts.semibold }}>Couldn’t get an answer</T>
                </View>
              )}
              <T style={styles.msgText} color={m.from === 'user' ? colors.white : colors.ink}>
                {m.text}
              </T>
            </View>
            {m.flowers && m.flowers.length > 0 && (
              <ChipStrip wide={wide} style={{ marginTop: 8, alignSelf: 'stretch' }}>
                {m.flowers.map((f, i) => (
                  <Rise key={f.slug} index={i} delay={120}>
                    <Tap
                      onPressIn={() => prefetch(`/flowers/${f.slug}`)}
                      onPress={() => flowerRoute(f.slug)}
                      style={styles.flowerChip}
                      scaleTo={0.95}
                      accessibilityRole="button"
                      accessibilityLabel={`${f.name}, view care guide`}
                    >
                      <Img src={f.image} style={styles.flowerThumb} />
                      <View>
                        <T style={{ fontFamily: fonts.semibold, fontSize: 14 }} color={colors.ink}>{f.name}</T>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 1 }}>
                          <T variant="caption" style={{ fontSize: 12.5, color: colors.forestSoft, fontFamily: fonts.medium }}>View care guide</T>
                          <Ionicons name="chevron-forward" size={12} color={colors.forestSoft} />
                        </View>
                      </View>
                    </Tap>
                  </Rise>
                ))}
              </ChipStrip>
            )}
            {m.links && m.links.length > 0 && (
              <View style={styles.links}>
                {m.links.map((l) => (
                  <Tap key={l.href + l.label} onPress={() => router.push(l.href as Href)} style={styles.link} scaleTo={0.95} hover="chip" accessibilityRole="link" accessibilityLabel={l.label}>
                    <T style={styles.linkText} color={colors.forest}>{l.label}</T>
                    <Ionicons name="arrow-forward" size={15} color={colors.forest} />
                  </Tap>
                ))}
              </View>
            )}
          </Animated.View>
        ))}
        {busy && <TypingDots />}
      </ScrollView>

      <View style={{ paddingBottom: bottomPad }}>
        {suggestions.length > 0 && !busy && (wide ? (
          // A mouse wheel can't scroll a sideways row, so desktop wraps the suggestions.
          <Animated.View entering={presets.enter} style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.gutter, gap: 8, paddingBottom: 10 }}>
            {suggestions.map((s) => (
              <Chip key={s} label={s} onPress={() => send(s)} style={{ backgroundColor: colors.sageSoft, borderColor: colors.sage }} />
            ))}
          </Animated.View>
        ) : (
          <Animated.ScrollView entering={presets.enter} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap: 8, paddingBottom: 10 }} keyboardShouldPersistTaps="handled">
            {suggestions.map((s) => (
              <Chip key={s} label={s} onPress={() => send(s)} style={{ backgroundColor: colors.sageSoft, borderColor: colors.sage }} />
            ))}
          </Animated.ScrollView>
        ))}
        <View style={styles.inputBar}>
          <TextInput
            ref={inputRef}
            value={input}
            onChangeText={setInput}
            placeholder="Ask about any plant…"
            placeholderTextColor={colors.placeholder}
            style={[styles.input, web && styles.inputWeb]}
            onSubmitEditing={() => send(input)}
            // Web: one line to start, Enter sends without dropping focus, Shift+Enter adds a line.
            {...(web && {
              rows: 1,
              onKeyPress: (e: any) => {
                const k = e.nativeEvent;
                if (k.key === 'Enter' && !k.shiftKey && !k.isComposing) {
                  e.preventDefault();
                  send(input);
                }
              },
            })}
            returnKeyType="send"
            // Matches the server's cap, so a long question is never cut short without warning.
            maxLength={500}
            multiline
            blurOnSubmit
            accessibilityLabel="Message Flora"
          />
          {/* Disabled = quiet tile + faint icon (no see-through fade). */}
          <Tap
            onPress={() => send(input)}
            disabled={!canSend}
            style={[styles.send, !canSend && styles.sendOff]}
            scaleTo={0.88}
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: !canSend }}
          >
            <Ionicons name="arrow-up" size={20} color={canSend ? colors.white : colors.faint} />
          </Tap>
        </View>
      </View>
    </View>
  );
}

// Flower links under a reply: a sideways strip on phones, wrapped rows on a desktop.
function ChipStrip({ wide, style, children }: { wide: boolean; style?: object; children: React.ReactNode }) {
  if (wide) return <View style={[style, { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }]}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={style} contentContainerStyle={{ gap: 8 }}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: space.gutter, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.bg },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' },
  online: { position: 'absolute', bottom: 1, right: 1, width: 12, height: 12, borderRadius: 6, backgroundColor: '#7BC47F', borderWidth: 2, borderColor: colors.bg },
  introIcon: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 18 },
  starter: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  starterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 28 },
  starterCell: { flexGrow: 1, flexBasis: '45%' },
  // Desktop: keep replies at a comfortable reading width in the wide column.
  bubbleWide: { maxWidth: 640 },
  starterIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.sageSoft, alignItems: 'center', justifyContent: 'center' },
  bot: { maxWidth: '88%', backgroundColor: colors.surface, borderRadius: 20, borderTopLeftRadius: 6, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1, borderColor: colors.line },
  user: { maxWidth: '80%', backgroundColor: colors.forest, borderRadius: 20, borderTopRightRadius: 6, paddingHorizontal: 16, paddingVertical: 12 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.forestSoft },
  typing: { flexDirection: 'row', gap: 6, paddingVertical: 17, alignSelf: 'flex-start' },
  msgText: { fontFamily: fonts.regular, fontSize: 15.5, lineHeight: 23 },
  errorBubble: { backgroundColor: colors.dangerSoft, borderColor: colors.dangerSoft },
  errorHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  sendOff: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.line },
  flowerChip: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 6, paddingRight: 14, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  flowerThumb: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.surfaceAlt },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 42, paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1.2, borderColor: colors.forest },
  linkText: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginHorizontal: space.gutter, padding: 6, paddingLeft: 18, borderRadius: 28, backgroundColor: colors.surface, borderWidth: 1.2, borderColor: colors.lineStrong },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.ink, maxHeight: 110, paddingVertical: 11 },
  // The rounded bar already frames the field; the browser's focus rectangle would sit inside it.
  inputWeb: { outlineStyle: 'none' } as object,
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' },
});
