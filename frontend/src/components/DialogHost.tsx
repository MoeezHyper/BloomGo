// The app's own alert dialog (browsers and Android, see lib/alert): a centred card with the title,
// message and the same buttons (cancel, default, destructive). Mounted once in the root layout.
// Requests queue up and show one at a time. It is a Modal so it opens above any open sheet.
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { type DialogButton, type DialogRequest, setDialogHost } from '@/lib/alert';
import { colors, radius, shadow } from '@/theme';
import { Button, T } from './ui';

// How long after an answer a further click still counts as part of the same double tap.
const DOUBLE_TAP_MS = 300;

export function DialogHost() {
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  const ids = useRef(new WeakMap<DialogRequest, number>());
  const lastId = useRef(0);
  useEffect(() => {
    setDialogHost((d) => {
      ids.current.set(d, ++lastId.current);
      setQueue((q) => [...q, d]);
    });
    return () => setDialogHost(null);
  }, []);
  const current = queue[0];
  // Phones: the buttons share the card's width.
  const narrow = useWindowDimensions().width < 480;
  // Each dialog is answered once, however fast its buttons are tapped.
  const answered = useRef<DialogRequest | null>(null);
  // A double click on the button that opened the dialog must not land on the backdrop and close it.
  const openedAt = useRef(0);
  useEffect(() => {
    if (!current) return;
    openedAt.current = Date.now();
    if (Platform.OS !== 'web') Keyboard.dismiss();
  }, [current]);

  // Browsers: the second click of a double tap on a dialog's button must not press whatever was
  // behind the dialog (or a button of the next queued one). Clicks made by code (isTrusted false,
  // e.g. opening the file picker from an answer) always go through.
  const answeredAt = useRef(-Infinity);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onClick = (e: MouseEvent) => {
      if (!e.isTrusted || e.timeStamp - answeredAt.current > DOUBLE_TAP_MS) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, []);

  // Escape closes a cancelable dialog, like tapping outside it. Handled here (capture phase,
  // then stopped) rather than by the Modal, so only the top dialog closes: not a sheet under it,
  // and not the next queued dialog as well.
  useEffect(() => {
    if (!current || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (current.cancelable) dismiss();
    };
    window.addEventListener('keyup', onKey, true);
    return () => window.removeEventListener('keyup', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  if (!current) return null;

  function answer(b?: DialogButton) {
    if (answered.current === current) return;
    answered.current = current;
    // The same clock as an event's timeStamp, so a busy page doesn't stretch or shorten the window.
    if (Platform.OS === 'web') answeredAt.current = performance.now();
    setQueue((q) => q.filter((d) => d !== current));
    b?.onPress?.();
  }
  function dismiss() {
    answer(current.buttons.find((b) => b.style === 'cancel'));
  }

  // Cancel first (left), the main action last (right), as on desktop dialogs.
  const ordered = [...current.buttons.filter((b) => b.style === 'cancel'), ...current.buttons.filter((b) => b.style !== 'cancel')];
  return (
    // Android: a new window for every dialog, so each opens above whatever is showing by then, and
    // the Back button cancels it. (Browsers: Escape, handled above.)
    <Modal
      key={Platform.OS === 'android' ? ids.current.get(current) : undefined}
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={Platform.OS === 'android' ? () => { if (current.cancelable) dismiss(); } : undefined}
    >
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityRole="alert" aria-modal>
          <T variant="heading" style={{ fontSize: 22 }}>{current.title}</T>
          {!!current.message && <T variant="body" style={{ marginTop: 8 }}>{current.message}</T>}
          <View style={styles.actions}>
            {ordered.map((b, i) => (
              <Button
                key={`${b.text}-${i}`}
                small
                title={b.text ?? 'OK'}
                kind={b.style === 'destructive' ? 'danger' : b.style === 'cancel' ? 'outline' : 'primary'}
                onPress={() => answer(b)}
                style={[{ minWidth: 110 }, narrow && { flexGrow: 1 }]}
              />
            ))}
          </View>
        </View>
        {/* After the card so the browser's focus trap starts on the card's buttons, not here. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (current.cancelable && Date.now() - openedAt.current > 350) dismiss(); }} accessibilityLabel="Close dialog" focusable={false} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(12,26,17,0.45)' },
  card: { zIndex: 1, width: '100%', maxWidth: 440, backgroundColor: colors.bg, borderRadius: radius.xl, padding: 24, ...shadow },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10, marginTop: 22 },
});
