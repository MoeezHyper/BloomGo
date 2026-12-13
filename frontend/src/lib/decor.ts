import type { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { colors } from '@/theme';
import { api } from './api';

type IconName = keyof typeof Ionicons.glyphMap;

export interface EventType {
  id: string;
  label: string;
  icon: IconName;
  description: string;
  budget: { min: number; max: number; default: number };
  defaults: [string, string][];
}

export interface VenueType {
  id: string;
  label: string;
  icon: IconName;
  sqFtPerGuest: number;
}

export interface Suggest {
  per: 'guests' | 'area';
  every: number;
}

export interface ElementOption {
  id: string;
  label: string;
  size: string;
  price: number;
  suggest: Suggest | null;
  // Event types this style is offered for (e.g. the Mehndi swing); null = every event.
  events?: string[] | null;
}

export interface DecorElement {
  key: string;
  group: 'stage' | 'entrance' | 'decor';
  label: string;
  icon: IconName;
  description: string;
  unit: string;
  min: number;
  max: number;
  suggest: Suggest | null;
  events: string[] | null;
  options: ElementOption[];
}

export interface Catalog {
  eventTypes: EventType[];
  venueTypes: VenueType[];
  themes: { id: string; name: string; subtitle: string; palette: string[]; mood: string; perGuest: number; flowers: { slug: string; name: string }[] }[];
  elements: DecorElement[];
}

export interface ThemeFlower {
  slug: string;
  name: string;
  localName: string;
  image: string;
  inSeason: boolean;
}

export interface ThemeSuggestion {
  id: string;
  name: string;
  subtitle: string;
  palette: string[];
  mood: string;
  perGuest: number;
  flowers: ThemeFlower[];
  score: number;
  reasons: string[];
  warnings: string[];
  recommended?: boolean;
}

export interface ThemesResult {
  month: number;
  monthName: string;
  city: { id: string; name: string };
  perGuest: number;
  themes: ThemeSuggestion[];
}

export interface Choice {
  key: string;
  option: string;
  qty: number;
}

export interface EstimateFlower extends ThemeFlower {
  stems: number;
  unitPrice: number;
  cost: number;
  uses: { key: string; label: string; stems: number }[];
}

export interface EstimateElement {
  key: string;
  label: string;
  icon: IconName;
  group: string;
  option: string;
  optionLabel: string;
  size: string;
  unit: string;
  qty: number;
  unitPrice: number;
  price: number;
  stems: number;
}

export interface Estimate {
  themeId: string;
  flowers: EstimateFlower[];
  totalStems: number;
  petals: { roseKg: number; marigoldKg: number };
  laris: { marigold: number; jasmine: number; total: number };
  elements: EstimateElement[];
  costs: { key: string; label: string; amount: number }[];
  total: number;
  budget: number;
  perGuest: number;
  fitsBudget: boolean;
  difference: number;
  budgetUsed: number;
  suggestions: { text: string; saving: number }[];
}

export interface Person {
  id: string;
  name: string;
  city: string;
  avatarColor: string;
  phone?: string;
  email?: string;
}

export type RequestStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'completed';

export interface PlanSummary {
  id: string;
  title: string;
  eventType: string;
  eventLabel: string;
  date: string;
  city: string;
  venueType: string;
  venueLabel: string;
  venueName: string;
  guests: number;
  area: number;
  budget: number;
  theme: { id: string; name: string; palette: string[] } | null;
  total: number;
  fitsBudget: boolean;
  updatedAt: string;
  customer?: Person | null;
  request?: DecorRequest | null;
}

export interface DecorRequest {
  id: string;
  planId: string;
  status: RequestStatus;
  message: string;
  quote: { amount: number; note: string } | null;
  declineReason: string;
  respondedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  customer: Person | null;
  decorator: Person | null;
  plan?: PlanSummary | Plan;
}

export interface Plan {
  id: string;
  title: string;
  eventType: string;
  eventLabel: string;
  date: string;
  city: string;
  cityName: string;
  venueType: string;
  venueLabel: string;
  venueName: string;
  guests: number;
  area: number;
  budget: number;
  themeId: string;
  theme: ThemeSuggestion;
  elements: Choice[];
  estimate: Estimate;
  notes: string;
  photos: string[];
  customer: Person | string;
  createdAt: string;
  updatedAt: string;
  request?: DecorRequest | null;
}

export interface Decorator {
  id: string;
  name: string;
  city: string;
  avatarColor: string;
  skills: string[];
  serviceAreas: string[];
  experienceYears: number;
  rate: number;
  bio: string;
  availableDays: string[];
  servesCity: boolean;
}

// ---------- Formatting ----------
export const pkr = (n: number) => `Rs ${Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
export const num = (n: number) => Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// Short PKR for tight spaces: "Rs 3.5 lakh", "Rs 45k".
export function pkrShort(n: number) {
  if (n >= 100000) return `Rs ${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)} lakh`;
  if (n >= 1000) return `Rs ${Math.round(n / 1000)}k`;
  return pkr(n);
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function formatTime(d: Date) {
  const h = d.getHours();
  const m = d.getMinutes();
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

// "Sat 20 Dec" (adds the year when it is not this year).
export function formatDay(iso: string | Date) {
  const d = new Date(iso);
  const year = d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${year}`;
}

// "Sat 20 Dec, 10:00 AM"
export const formatDateTime = (iso: string | Date) => `${formatDay(iso)}, ${formatTime(new Date(iso))}`;

export function daysUntil(iso: string | Date) {
  const a = new Date(iso);
  a.setHours(0, 0, 0, 0);
  const b = new Date();
  b.setHours(0, 0, 0, 0);
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

export function relativeDay(iso: string | Date) {
  const n = daysUntil(iso);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1) return `In ${n} days`;
  return `${-n} days ago`;
}

export function timeAgo(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export const STATUS_META: Record<RequestStatus, { label: string; customerLabel: string; icon: IconName; bg: string; fg: string }> = {
  pending: { label: 'New request', customerLabel: 'Awaiting reply', icon: 'time-outline', bg: colors.goldSoft, fg: colors.goldText },
  accepted: { label: 'Quoted', customerLabel: 'Quote received', icon: 'pricetag-outline', bg: colors.sage, fg: colors.forest },
  declined: { label: 'Declined', customerLabel: 'Declined', icon: 'close-circle-outline', bg: colors.dangerSoft, fg: colors.danger },
  cancelled: { label: 'Cancelled', customerLabel: 'Cancelled', icon: 'remove-circle-outline', bg: colors.surfaceAlt, fg: colors.muted },
  completed: { label: 'Completed', customerLabel: 'Completed', icon: 'checkmark-done-outline', bg: colors.forest, fg: colors.white },
};

// ---------- Wizard helpers ----------
export interface Draft {
  eventType: string;
  date: string;
  city: string;
  venueType: string;
  venueName: string;
  guests: number;
  area: number;
  budget: number;
  themeId: string;
  elements: Choice[];
  title: string;
  notes: string;
}

export function suggestQty(el: DecorElement, opt: ElementOption | undefined, guests: number, area: number) {
  const s = opt?.suggest ?? el.suggest;
  if (!s) return el.min;
  const base = s.per === 'guests' ? guests : area;
  return Math.max(el.min, Math.min(el.max, Math.ceil(base / s.every)));
}

export function suggestArea(guests: number, venue?: VenueType) {
  const per = venue?.sqFtPerGuest ?? 10;
  return Math.max(200, Math.min(100000, Math.round((guests * per) / 100) * 100));
}

// Event-specific elements and styles (the Mehndi swing is only offered for a mehndi).
export const elementFits = (el: DecorElement, eventType: string) => !el.events || el.events.includes(eventType);
export const optionFits = (o: ElementOption, eventType: string) => !o.events || o.events.includes(eventType);
export const optionsFor = (el: DecorElement, eventType: string) => el.options.filter((o) => optionFits(o, eventType));

// Drops elements and styles the event type doesn't offer (e.g. an older plan saved before a
// style became event-specific): an unavailable style moves to the first one that fits.
export function fitChoices(cat: Catalog, eventType: string, choices: Choice[]): Choice[] {
  const out: Choice[] = [];
  for (const c of choices) {
    const el = cat.elements.find((e) => e.key === c.key);
    if (!el || !elementFits(el, eventType)) continue;
    const opts = optionsFor(el, eventType);
    if (!opts.length) continue;
    out.push(opts.some((o) => o.id === c.option) ? c : { ...c, option: opts[0]!.id });
  }
  return out;
}

// Starting elements for an event type, sized for the guests and area.
export function defaultChoices(cat: Catalog, eventType: string, guests: number, area: number): Choice[] {
  const ev = cat.eventTypes.find((e) => e.id === eventType);
  if (!ev) return [];
  return ev.defaults
    .map(([key, option]) => {
      const el = cat.elements.find((e) => e.key === key);
      if (!el) return null;
      return { key, option, qty: suggestQty(el, el.options.find((o) => o.id === option), guests, area) };
    })
    .filter((c): c is Choice => !!c);
}

export function planToDraft(p: Plan): Draft {
  return {
    eventType: p.eventType,
    date: p.date,
    city: p.city,
    venueType: p.venueType,
    venueName: p.venueName,
    guests: p.guests,
    area: p.area,
    budget: p.budget,
    themeId: p.themeId,
    elements: p.elements.map(({ key, option, qty }) => ({ key, option, qty })),
    title: p.title,
    notes: p.notes,
  };
}

// The catalog rarely changes: load it once per app session.
let catalogCache: Catalog | null = null;
let catalogPromise: Promise<Catalog> | null = null;

export function loadCatalog() {
  if (catalogCache) return Promise.resolve(catalogCache);
  catalogPromise ??= api<Catalog>('/decor/catalog')
    .then((c) => (catalogCache = c))
    .finally(() => {
      catalogPromise = null;
    });
  return catalogPromise;
}

// Warm the catalog (e.g. on the decor home) so the planner opens without a spinner.
export const prefetchCatalog = () => {
  loadCatalog().catch(() => {});
};

export function useCatalog() {
  const [catalog, setCatalog] = useState<Catalog | null>(catalogCache);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (catalog) return;
    let live = true;
    loadCatalog()
      .then((c) => live && setCatalog(c))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [catalog, attempt]);
  return {
    catalog,
    error,
    retry: () => {
      setError(null);
      setAttempt((a) => a + 1);
    },
  };
}
