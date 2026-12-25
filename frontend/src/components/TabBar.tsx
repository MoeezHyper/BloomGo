import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { FadeIn, interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Animated, EASE_OUT, useReducedMotion, webAria } from '@/components/motion';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useWide } from '@/hooks/useWide';
import { colors, fonts, shadow } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;
export type TabIcons = Record<string, [IconName, IconName]>;

const DURATION = 260;
const labelIn = FadeIn.duration(200).delay(70).easing(EASE_OUT);

// One tab. The active tab widens into a forest pill (width, colour and padding ease together)
// and its label fades in. Runs on the UI thread, no bounce.
function TabItem({ focused, label, icons, onPress }: { focused: boolean; label: string; icons: [IconName, IconName]; onPress: () => void }) {
  const reduced = useReducedMotion();
  const p = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    const to = focused ? 1 : 0;
    p.value = reduced ? to : withTiming(to, { duration: DURATION, easing: EASE_OUT });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, reduced]);
  const grow = useAnimatedStyle(() => ({ flex: 1 + 1.2 * p.value }));
  const pill = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(p.value, [0, 1], ['rgba(24,59,39,0)', colors.forest]),
    paddingHorizontal: 10 + 6 * p.value,
  }));
  return (
    <Animated.View style={[styles.item, grow]}>
      <Pressable
        onPress={onPress}
        hitSlop={4}
        style={styles.press}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: focused }}
        {...webAria('tab', { selected: focused })}
      >
        <Animated.View style={[styles.pill, pill]}>
          {/* Inactive icons use muted (6:1 on white) so every tab is easy to find. */}
          <Ionicons name={focused ? icons[1] : icons[0]} size={21} color={focused ? colors.white : colors.muted} />
          {focused && (
            <Animated.Text entering={reduced ? undefined : labelIn} style={styles.label} numberOfLines={1}>
              {label}
            </Animated.Text>
          )}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

// Floating tab bar used by every role's tab layout.
export function makeTabBar(icons: TabIcons) {
  return function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
    const insets = useSafeAreaInsets();
    const keyboard = useKeyboardVisible();
    // Wide browser windows navigate with the sidebar (components/WebShell).
    const wide = useWide();
    if (keyboard || wide) return null;
    return (
      <View style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) + 4 }]} pointerEvents="box-none">
        <View style={styles.bar} accessibilityRole="tablist">
          {state.routes.map((route, index) => {
            const options = descriptors[route.key]?.options;
            if (!icons[route.name] || (options as any)?.href === null) return null;
            const focused = state.index === index;
            const label = (options?.title as string) ?? route.name;
            return (
              <TabItem
                key={route.key}
                focused={focused}
                label={label}
                icons={icons[route.name]!}
                onPress={() => {
                  const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                  if (!focused && !event.defaultPrevented) {
                    Haptics.selectionAsync().catch(() => {});
                    navigateToTab(route.key);
                  }
                }}
              />
            );
          })}
        </View>
      </View>
    );
  };
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 66,
    borderRadius: 33,
    paddingHorizontal: 8,
    width: '100%',
    maxWidth: 520,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow,
  },
  item: { alignItems: 'center', justifyContent: 'center' },
  press: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 46, borderRadius: 23, overflow: 'hidden' },
  label: { color: colors.white, fontFamily: fonts.semibold, fontSize: 13.5, includeFontPadding: false },
});
