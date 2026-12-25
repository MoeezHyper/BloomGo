import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Sheet } from '@/components/layout';
import { Rise } from '@/components/motion';
import { Button, Chip, Input, T } from '@/components/ui';
import { api } from '@/lib/api';
import { Booking, dayLabel } from '@/lib/bookings';
import { invalidate } from '@/lib/cache';
import { colors } from '@/theme';
import { showAlert } from '@/lib/alert';
import { DateSlotPicker } from './DateSlotPicker';
import { Note } from './parts';

// Asks for a reason (preset chips or free text), confirms, then calls `submit`.
export function ReasonSheet({
  visible,
  onClose,
  title,
  intro,
  presets,
  action,
  confirmTitle,
  confirmText,
  note,
  submit,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  intro: string;
  presets: string[];
  action: string;
  confirmTitle: string;
  confirmText: string;
  note?: string;
  submit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setReason('');
      setError(null);
    }
  }, [visible]);

  function confirm() {
    const r = reason.trim();
    if (r.length < 3) return setError('Please choose or write a short reason.');
    setError(null);
    showAlert(confirmTitle, confirmText, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: action,
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await submit(r);
          } catch (e: any) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  return (
    <Sheet visible={visible} onClose={onClose} title={title} footer={<Button title={action} kind="danger" icon="close-circle-outline" loading={busy} onPress={confirm} />}>
      <T variant="body" color={colors.text}>{intro}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
        {presets.map((p) => (
          <Chip key={p} label={p} active={reason === p} onPress={() => setReason(p)} />
        ))}
      </View>
      <Input
        label="Reason"
        placeholder="Or write your own"
        value={reason}
        onChangeText={(v) => {
          setReason(v);
          if (error) setError(null);
        }}
        maxLength={300}
        multiline
        error={error}
        style={{ marginTop: 18 }}
      />
      {note && <Note text={note} style={{ marginTop: 14 }} />}
    </Sheet>
  );
}

// Pick a new free slot for an existing booking.
export function RescheduleSheet({ visible, onClose, booking, onDone }: { visible: boolean; onClose: () => void; booking: Booking; onDone: (b: Booking) => void }) {
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setDate(null);
      setSlot(null);
      setError(null);
    }
  }, [visible]);

  async function save() {
    if (!date || !slot) return setError('Please choose a new day and time.');
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ booking: Booking }>(`/bookings/${booking.id}/reschedule`, { method: 'POST', body: { date, slot } });
      onDone(r.booking);
    } catch (e: any) {
      // The time was taken (or the booking changed) meanwhile: load the free times again.
      if (e.status === 409) {
        setSlot(null);
        invalidate('/bookings');
      }
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Reschedule visit"
      footer={<Button title={date && slot ? `Move to ${dayLabel(date)}` : 'Choose a new time'} icon="swap-horizontal-outline" loading={busy} disabled={!date || !slot} onPress={save} />}
    >
      <T variant="body" color={colors.text} style={{ marginBottom: 16 }}>
        Currently <T variant="bodyStrong">{booking.when}</T>. {booking.gardener ? `Showing ${booking.gardener.name.split(' ')[0]}’s free times.` : 'Showing times when a gardener nearby is free.'}
      </T>
      <View style={{ marginHorizontal: -20 }}>
        {visible && (
          <DateSlotPicker
            target={{ bookingId: booking.id }}
            date={date}
            slot={slot}
            inset={20}
            onChange={(d, s) => {
              setDate(d);
              setSlot(s);
              setError(null);
            }}
          />
        )}
      </View>
      {error && (
        <Rise key={error} distance={6}>
          <Note tone="error" text={error} style={{ marginTop: 14 }} />
        </Rise>
      )}
      <Note
        text={`The price is updated for the new day (Monday to Thursday visits are 10% off).${booking.gardener && booking.status === 'confirmed' ? ` ${booking.gardener.name.split(' ')[0]} will be asked to confirm the new time.` : ''}`}
        style={{ marginTop: 14 }}
      />
    </Sheet>
  );
}

// Closes a visit: an optional note for the home owner (what was done, care tips), then done.
// The note is kept in the booking's activity. 300 characters, as the server allows.
export function CompleteSheet({ visible, onClose, booking, onDone }: { visible: boolean; onClose: () => void; booking: Booking; onDone: (b: Booking) => void }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setNote('');
      setError(null);
    }
  }, [visible]);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ booking: Booking }>(`/bookings/${booking.id}/complete`, { method: 'POST', body: { note: note.trim() } });
      onDone(r.booking);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Complete visit" footer={<Button title="Mark as completed" icon="ribbon-outline" loading={busy} onPress={save} />}>
      <T variant="body" color={colors.text}>
        {booking.service.name} for {booking.customer?.name.split(' ')[0] ?? 'the home owner'}. This closes the booking and moves it to your completed visits.
      </T>
      <Input
        label="Note for the home owner (optional)"
        placeholder="What was done, and any care tips for the coming weeks"
        value={note}
        onChangeText={(v) => {
          setNote(v);
          if (error) setError(null);
        }}
        maxLength={300}
        multiline
        error={error}
        style={{ marginTop: 18 }}
      />
      <T variant="caption" style={{ textAlign: 'right', marginTop: 4, fontVariant: ['tabular-nums'] }}>{note.length}/300</T>
    </Sheet>
  );
}
