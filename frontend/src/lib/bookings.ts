// Garden Service Booking: shared types, labels and formatting.
import type { Ionicons } from '@expo/vector-icons';
import { cacheKey, prefetch, type Query, readCache, writeCache } from '@/lib/cache';
import { colors } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

export type BookingStatus = 'requested' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled' | 'declined';
export type GardenSize = 'small' | 'medium' | 'large';

export interface ServiceItem {
  id: string;
  name: string;
  description: string;
  icon: IconName;
  basePrice: number;
  durationHours: number;
  includes: string[];
  spaces: string[];
  sizes: GardenSize[];
}

export interface SlotDef {
  id: string;
  start: number;
  end: number;
  label: string;
  startLabel: string;
}

export interface SizeDef {
  id: GardenSize;
  label: string;
  hint: string;
  multiplier: number;
}

export interface AddOn {
  id: string;
  name: string;
  description: string;
  price: number;
  icon: IconName;
}

export interface Catalog {
  services: ServiceItem[];
  slots: SlotDef[];
  sizes: SizeDef[];
  addOns: AddOn[];
  windowDays: number;
  discountDays: string[];
  changeCutoffHours: number;
}

export interface GardenerOption {
  id: string;
  name: string;
  avatarColor: string;
  city: string;
  experienceYears: number;
  rate: number;
  skills: string[];
  availableDays: string[];
  serviceAreas: string[];
  hours: string;
  bio: string;
  completedJobs: number;
  upcomingJobs: number;
}

export interface DayInfo {
  date: string;
  weekday: string;
  free: number;
  off: boolean;
  passed?: boolean;
  discount: boolean;
}

export type SlotReason = 'past' | 'off' | 'yours' | 'booked' | 'full' | 'current' | null;

export interface SlotInfo {
  id: string;
  label: string;
  startLabel: string;
  available: boolean;
  reason: SlotReason;
}

export interface PriceLine {
  key: string;
  label: string;
  detail: string;
  amount: number;
}

export interface Estimate {
  lines: PriceLine[];
  subtotal: number;
  visitFee: number;
  discount: number;
  total: number;
  currency: 'PKR';
}

export interface Person {
  id: string;
  name: string;
  avatarColor: string;
  phone: string;
}

export interface BookingEvent {
  type: string;
  at: string;
  byRole: string;
  byName: string;
  note: string;
}

export interface Booking {
  id: string;
  ref: string;
  status: BookingStatus;
  open: boolean;
  service: { id: string; name: string; icon: IconName; durationHours: number };
  date: string;
  weekday: string;
  slot: string;
  slotLabel: string;
  when: string;
  startAt: string;
  endAt: string;
  city: string;
  address: { label: string; line1: string; area: string; city: string; notes: string };
  size: GardenSize;
  addOns: string[];
  notes: string;
  photos: string[];
  price: Estimate;
  cancelReason: string;
  declineReason: string;
  history: BookingEvent[];
  customer: Person | null;
  gardener: (Person & { experienceYears: number; rate: number }) | null;
  can: { cancel: boolean; reschedule: boolean; accept: boolean; decline: boolean; start: boolean; complete: boolean };
  createdAt: string;
  updatedAt: string;
}

export const ACTIVE_STATUSES: BookingStatus[] = ['requested', 'confirmed', 'in_progress'];
export const isActive = (b: Booking) => ACTIVE_STATUSES.includes(b.status);

export const STATUS_META: Record<BookingStatus, { label: string; icon: IconName; bg: string; fg: string }> = {
  requested: { label: 'Requested', icon: 'hourglass-outline', bg: colors.goldSoft, fg: colors.goldText },
  confirmed: { label: 'Confirmed', icon: 'checkmark-circle-outline', bg: colors.sage, fg: colors.forest },
  in_progress: { label: 'In progress', icon: 'leaf-outline', bg: '#DCE9F2', fg: '#2D5C7C' },
  completed: { label: 'Completed', icon: 'ribbon-outline', bg: colors.forest, fg: colors.white },
  cancelled: { label: 'Cancelled', icon: 'close-circle-outline', bg: colors.dangerSoft, fg: colors.danger },
  declined: { label: 'Declined', icon: 'remove-circle-outline', bg: colors.dangerSoft, fg: colors.danger },
};

export const EVENT_META: Record<string, { label: string; icon: IconName }> = {
  created: { label: 'Booking requested', icon: 'paper-plane-outline' },
  confirmed: { label: 'Confirmed', icon: 'checkmark-circle-outline' },
  declined: { label: 'Declined', icon: 'remove-circle-outline' },
  rescheduled: { label: 'Rescheduled', icon: 'swap-horizontal-outline' },
  in_progress: { label: 'Visit started', icon: 'leaf-outline' },
  completed: { label: 'Visit completed', icon: 'ribbon-outline' },
  cancelled: { label: 'Cancelled', icon: 'close-circle-outline' },
};

export const SIZE_LABEL: Record<GardenSize, string> = { small: 'Small', medium: 'Medium', large: 'Large' };

export const SLOT_REASON: Record<Exclude<SlotReason, null>, string> = {
  past: 'Passed',
  off: 'Day off',
  yours: 'Your visit',
  booked: 'Booked',
  full: 'Fully booked',
  current: 'Current time',
};

export const CANCEL_REASONS = ['My plans changed', 'Booked by mistake', 'Found another gardener', 'The weather looks bad', 'The price is too high'];
export const DECLINE_REASONS = ['Fully booked that day', 'Too far from my area', 'Not a service I offer', 'Need more details first'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// "Rs 4,500"
export function formatPKR(n: number) {
  const sign = n < 0 ? '−' : '';
  return `${sign}Rs ${String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

// 'YYYY-MM-DD' dates are calendar days in Pakistan time; read them without time zones.
export function dateParts(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return { y, m, d, weekday, month: MONTHS[m - 1] };
}

// "Sat 20 Dec"
export function dayLabel(date: string) {
  const p = dateParts(date);
  return `${p.weekday} ${p.d} ${p.month}`;
}

// "Sat 20 Dec, 10:32 AM" for timestamps, in the phone's time.
export function stampLabel(iso: string) {
  const t = new Date(iso);
  const h = t.getHours();
  const time = `${h % 12 || 12}:${String(t.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  return `${WEEKDAYS[t.getDay()]} ${t.getDate()} ${MONTHS[t.getMonth()]}, ${time}`;
}

// "Today", "Tomorrow", "In 5 days" relative to the visit date.
export function relativeDay(date: string, today = todayPk()) {
  const diff = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1) return `In ${diff} days`;
  return `${-diff} days ago`;
}

// Today's date in Pakistan time (UTC+5).
export const todayPk = () => new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);

// When a slot starting at `hour` (Pakistan time) on `date` begins, in ms since the epoch.
export const slotStartMs = (date: string, hour: number) => Date.parse(`${date}T00:00:00Z`) + (hour - 5) * 3600000;

export const roleWord = (role: string) => (role === 'customer' ? 'Home owner' : role === 'gardener' ? 'Gardener' : role === 'admin' ? 'Admin' : 'System');

// Called on press-in of a booking row, so the detail screen opens with data already there.
// If the list the row came from is fresh (< 15 s, nothing changed since), the row itself is the
// detail (same server view), so it seeds the cache. Otherwise the detail request starts early.
export function warmBooking(b: Booking, listQuery?: Query) {
  const path = `/bookings/${b.id}`;
  const key = cacheKey(path);
  if (!readCache(key) && readCache(cacheKey('/bookings', listQuery))?.fresh) writeCache(key, { booking: b });
  else prefetch(path);
}
