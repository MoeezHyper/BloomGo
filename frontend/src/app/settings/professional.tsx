import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { Gutter, Page, TopBar } from '@/components/layout';
import { Button, Chip, FadeIn, Input, T } from '@/components/ui';
import { CharCount } from '@/components/settings/SettingsCard';
import { useAuth } from '@/context/AuthContext';
import { useWide } from '@/hooks/useWide';
import { useToast } from '@/context/ToastContext';
import { api } from '@/lib/api';
import { CITIES } from '@/lib/constants';
import type { User } from '@/lib/types';
import { colors, fonts } from '@/theme';

const SKILLS = {
  gardener: ['Lawn care', 'Planting', 'Pruning', 'Pest control', 'Soil & fertiliser', 'Landscaping', 'Irrigation', 'Indoor plants', 'Rooftop gardens'],
  decorator: ['Mehndi & Nikah decor', 'Stage design', 'Entrance arches', 'Petal work', 'Table centrepieces', 'Birthday decor', 'Corporate events', 'Car decoration'],
};
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// Server limits (backend/src/routes/profile.js).
const MAX = { hours: 40, bio: 400, years: 60, rate: 1000000 };
const digits = (v: string) => v.replace(/\D/g, '');
// Islamabad (the default city) first; the shared CITIES order is left alone for other screens.
const AREA_CITIES = [...CITIES.filter((c) => c.id === 'islamabad'), ...CITIES.filter((c) => c.id !== 'islamabad')];

function SectionTitle({ title, count, hint }: { title: string; count: number; hint?: string }) {
  return (
    <View style={{ marginTop: 26, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <T variant="subheading">{title}</T>
        {count > 0 && <T variant="label" color={colors.forestSoft}>{count} selected</T>}
      </View>
      {hint && <T variant="caption" style={{ marginTop: 2 }}>{hint}</T>}
    </View>
  );
}

export default function ProfessionalProfile() {
  const router = useRouter();
  const toast = useToast();
  const { user, setUser } = useAuth();
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const wide = useWide();
  const p = user?.professional;
  const kind = user?.role === 'decorator' ? 'decorator' : 'gardener';
  const [skills, setSkills] = useState<string[]>(p?.skills ?? []);
  const [areas, setAreas] = useState<string[]>(p?.serviceAreas ?? [user?.city ?? 'islamabad']);
  const [days, setDays] = useState<string[]>(p?.availableDays ?? []);
  const [hours, setHours] = useState(p?.hours ?? '');
  const [years, setYears] = useState(p?.experienceYears ? String(p.experienceYears) : '');
  const [rate, setRate] = useState(p?.rate ? String(p.rate) : '');
  const [bio, setBio] = useState(p?.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [yearsError, setYearsError] = useState<string | null>(null);
  const rateError = Number(rate) > MAX.rate ? 'Enter up to Rs 1,000,000.' : null;
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  // Opened directly (reload or deep link on web) there is no screen to go back to, so go home.
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function save() {
    if (saving) return;
    if (Number(years) > MAX.years) return setYearsError(`Enter a number from 0 to ${MAX.years}.`);
    if (rateError) return toast(kind === 'gardener' ? 'Your hourly rate can be up to Rs 1,000,000.' : 'Your starting price can be up to Rs 1,000,000.', 'error');
    setSaving(true);
    try {
      const r = await api<{ user: User }>('/profile/professional', {
        method: 'PUT',
        body: { skills, serviceAreas: areas, availableDays: days, hours: hours.trim(), experienceYears: Number(years) || 0, rate: Number(rate) || 0, bio: bio.trim() },
      });
      setUser(r.user);
      toast('Professional profile saved');
      leave();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const hoursField = (style: StyleProp<ViewStyle>) => (
    <View style={style}>
      <Input label="Working hours" icon="time-outline" placeholder="e.g. 9:00 AM – 5:00 PM" value={hours} onChangeText={setHours} maxLength={MAX.hours} />
      <T variant="caption" style={{ marginTop: 6 }}>
        {kind === 'gardener' ? 'Write a start and end time. Visits run between 8 AM and 6 PM and are only booked within your hours. Leave it empty if any time suits you.' : 'Write a start and end time, or “Flexible”.'}
      </T>
    </View>
  );

  return (
    <Page keyboard>
      <TopBar
        title={onboarding ? undefined : 'Professional profile'}
        right={onboarding ? <Pressable onPress={leave} hitSlop={10} accessibilityRole="button"><T style={{ fontFamily: fonts.semibold, fontSize: 15 }} color={colors.forest}>Skip</T></Pressable> : undefined}
      />
      <Gutter>
        <FadeIn>
          <T variant="eyebrow">{kind === 'gardener' ? 'Gardener profile' : 'Decorator profile'}</T>
          <T variant="title" style={{ marginTop: 6 }}>{onboarding ? 'Show customers what you do best.' : 'Your services'}</T>
          <T variant="body" color={colors.muted} style={{ marginTop: 6 }}>A complete profile helps you get matched with the right jobs.</T>
        </FadeIn>

        <SectionTitle title="Skills" count={skills.length} hint="Pick everything you offer." />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {SKILLS[kind].map((s) => (
            <Chip key={s} label={s} active={skills.includes(s)} onPress={() => toggle(skills, setSkills, s)} tone="sage" />
          ))}
        </View>

        <SectionTitle title="Available days" count={days.length} />
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {DAYS.map((d) => (
            <Chip key={d} label={d} active={days.includes(d)} onPress={() => toggle(days, setDays, d)} style={{ flex: 1, paddingHorizontal: 0, justifyContent: 'center' }} />
          ))}
        </View>

        <View style={{ flexDirection: 'row', gap: 12, marginTop: 20 }}>
          <Input
            label="Experience (years)"
            icon="ribbon-outline"
            value={years}
            onChangeText={(v) => {
              setYears(digits(v));
              if (yearsError) setYearsError(null);
            }}
            error={yearsError}
            placeholder="e.g. 5"
            maxLength={2}
            keyboardType="number-pad"
            style={{ flex: 1 }}
            inputStyle={styles.half}
          />
          <Input
            label={kind === 'gardener' ? 'Hourly rate (Rs)' : 'Starting price (Rs)'}
            icon="cash-outline"
            value={rate}
            onChangeText={(v) => setRate(digits(v))}
            error={rateError}
            placeholder={kind === 'gardener' ? 'e.g. 2500' : 'e.g. 25000'}
            maxLength={7}
            keyboardType="number-pad"
            style={{ flex: 1 }}
            inputStyle={styles.half}
          />
          {wide && hoursField({ flex: 1.4 })}
        </View>
        {!wide && hoursField({ marginTop: 16 })}

        <SectionTitle title="Service areas" count={areas.length} hint="Cities where you take jobs." />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {AREA_CITIES.map((c) => (
            <Chip key={c.id} label={c.name} active={areas.includes(c.id)} onPress={() => toggle(areas, setAreas, c.id)} tone="sage" />
          ))}
        </View>

        <Input label="About you" icon="chatbox-ellipses-outline" placeholder="Tell customers about your experience and style…" value={bio} onChangeText={setBio} maxLength={MAX.bio} multiline style={{ marginTop: 22 }} />
        <CharCount value={bio} max={MAX.bio} />

        <Button title="Save profile" onPress={save} loading={saving} style={[{ marginTop: 28 }, wide && { alignSelf: 'flex-end', minWidth: 220 }]} />
      </Gutter>
    </Page>
  );
}

const styles = StyleSheet.create({
  // Browsers give a text field a minimum width, which would push the page sideways on a phone.
  half: { overflow: 'hidden' },
});
