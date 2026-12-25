import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ComponentRef, ReactNode, useCallback, useRef } from 'react';
import { Keyboard, KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWide } from '@/hooks/useWide';
import { colors, fonts, space } from '@/theme';
import { Fade, Rise } from './motion';
import { IconButton, T } from './ui';

// Room kept under a focused field for its hint or error line.
const FIELD_ROOM = 72;

// Shared frame for sign-in, sign-up and recovery: a quiet top bar, a serif headline, then the form.
// `aside` sits at the right of the top bar (e.g. a step indicator); `footer` is pinned to the bottom.
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  aside,
  onBack,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  aside?: ReactNode;
  onBack?: () => void;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const compact = useWindowDimensions().width < 380;
  // Desktop browsers (beside the garden picture, see WebShell): a narrower column with the
  // form centred vertically instead of hugging the top of a tall, mostly empty panel.
  const wide = useWide();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/welcome')));

  // Edge-to-edge Android does not resize the window for the keyboard, so once the
  // view has shrunk, scroll the focused field (and the line under it) into view.
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const sub = Keyboard.addListener('keyboardDidShow', (e) => {
        const visibleBottom = e.endCoordinates.screenY;
        clearTimeout(timer);
        timer = setTimeout(() => {
          const input = TextInput.State.currentlyFocusedInput();
          const content = scrollRef.current?.getInnerViewRef();
          if (!input || !content) return;
          input.measureInWindow((_x, y, _w, h) => {
            if (y + h + FIELD_ROOM <= visibleBottom) return;
            input.measureLayout(content, (_cx, cy, _cw, ch) => {
              scrollRef.current?.scrollTo({ y: cy + ch + FIELD_ROOM - visibleBottom, animated: true });
            });
          });
        }, 120);
      });
      return () => {
        clearTimeout(timer);
        sub.remove();
      };
    }, [])
  );

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.content,
            wide && styles.contentWide,
            { paddingTop: insets.top + (wide ? space.xxxl : space.sm), paddingBottom: insets.bottom + (wide ? space.xxxl : space.xl) },
          ]}
        >
          <View style={[styles.topBar, compact && { marginBottom: space.xxl }, wide && styles.topBarWide]}>
            <IconButton icon="chevron-back" size={44} bg={colors.surface} onPress={back} accessibilityLabel="Go back" />
            {aside && <Fade delay={120}>{aside}</Fade>}
          </View>
          <View style={wide && styles.bodyWide}>
            {/* Entrance: headline, then subtitle, then the form, each a short rise. Runs once per mount
                (each sign-up step is its own screen, so this doubles as the step transition). */}
            <Rise distance={10}>
              <T style={[styles.title, compact && styles.titleCompact, wide && styles.titleWide]} accessibilityRole="header">{title}</T>
            </Rise>
            {!!subtitle && (
              <Rise delay={60} distance={8}>
                <T variant="body" color={colors.muted} style={styles.subtitle}>{subtitle}</T>
              </Rise>
            )}
            <Rise delay={130} distance={12} style={{ marginTop: space.xxxl }}>
              {children}
            </Rise>
          </View>
          {footer && (
            <Fade delay={260} style={wide ? styles.footerWide : styles.footer}>
              {footer}
            </Fade>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <View pointerEvents="none" style={[styles.statusBar, { height: insets.top }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.bg },
  content: { flexGrow: 1, paddingHorizontal: space.page },
  topBar: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.xxxl },
  title: { fontFamily: fonts.serif, fontSize: 34, lineHeight: 40, color: colors.ink, letterSpacing: -0.4 },
  titleCompact: { fontSize: 30, lineHeight: 36 },
  subtitle: { marginTop: space.sm },
  footer: { flexGrow: 1, justifyContent: 'flex-end', paddingTop: space.xxxl },
  contentWide: { paddingHorizontal: 0, width: '100%', maxWidth: 440, alignSelf: 'center' },
  topBarWide: { marginBottom: 0 },
  bodyWide: { flexGrow: 1, justifyContent: 'center', paddingVertical: space.xxxl },
  titleWide: { fontSize: 40, lineHeight: 46 },
  footerWide: { paddingTop: space.xl },
});
