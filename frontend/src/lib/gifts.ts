// Bouquet & Gift Builder: types, formatting helpers, the catalog cache and the checkout draft.
import type { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { colors } from '@/theme';
import { api } from './api';
import { cacheKey, fetchCached, readCache, writeCache } from './cache';

type IconName = keyof typeof Ionicons.glyphMap;

export type GiftStatus = 'placed' | 'preparing' | 'out_for_delivery' | 'delivered' | 'cancelled';
export type WindowKey = 'morning' | 'afternoon' | 'evening';

export interface DesignLine {
  flower: string;
  name?: string;
  color: string;
  count: number;
}

export interface Design {
  name?: string;
  lines: DesignLine[];
  greenery: string[];
  wrapping: string;
  ribbon: string;
  size: string;
}

export interface GiftCard {
  style: string;
  to: string;
  message: string;
  from: string;
}

export interface CatalogFlower {
  slug: string;
  name: string;
  localName: string;
  colors: string[];
  image: string;
  fragrant: boolean;
  stemPrice: number;
}

export interface CatalogOption {
  key: string;
  name: string;
  hint?: string;
  price: number;
}

export interface DeliveryWindow {
  key: WindowKey;
  label: string;
  range: string;
  start: number;
  end: number;
}

export interface Schedule {
  today: string;
  earliest: string;
  latest: string;
  todayWindows: WindowKey[];
  cutoffHour: number;
}

export interface Catalog {
  flowers: CatalogFlower[];
  greenery: CatalogOption[];
  wrappings: CatalogOption[];
  ribbons: { key: string; name: string; hex: string }[];
  sizes: CatalogOption[];
  addOns: CatalogOption[];
  cardStyles: { key: string; name: string }[];
  windows: DeliveryWindow[];
  occasions: string[];
  deliveryFees: Record<string, number>;
  limits: { minStems: number; maxStems: number; maxLines: number; messageMax: number; cutoffHour: number; daysAhead: number };
  schedule: Schedule;
}

export interface Template {
  slug: string;
  name: string;
  occasions: string[];
  description: string;
  design: Design;
  price: number;
  stems: number;
}

export interface QuoteItem {
  group: 'stems' | 'greenery' | 'wrapping' | 'size' | 'addon' | 'delivery';
  key: string;
  label: string;
  detail?: string;
  amount: number;
}

export interface Quote {
  items: QuoteItem[];
  stems: number;
  bouquet: number;
  addOns: number;
  deliveryFee: number;
  total: number;
  city: string | null;
}

export interface SavedDesign {
  id: string;
  name: string;
  design: Design;
  price: number;
  stems: number;
  createdAt: string;
}

export interface Person {
  id: string;
  name: string;
  phone: string;
}

export interface GiftOrder {
  id: string;
  code: string;
  title: string;
  template: string | null;
  status: GiftStatus;
  design: Design;
  addOns: string[];
  card: GiftCard | null;
  recipient: { name: string; phone: string };
  address: { line1: string; area: string; city: string; cityName: string; notes: string };
  delivery: { date: string; window: WindowKey; label: string; windowLabel: string };
  overdue: boolean;
  surprise: boolean;
  price: Quote;
  timeline: { status: GiftStatus; at: string; by: string }[];
  cancelReason: string;
  customer: Person | null;
  florist: Person | null;
  createdAt: string;
  updatedAt: string;
  can: { cancel: boolean; reschedule: boolean; editCard: boolean; advance: GiftStatus | null; advanceNote: string | null; lockNote: string | null };
}

export type OrderCounts = Record<GiftStatus | 'all', number>;

export const STATUS_META: Record<GiftStatus, { label: string; icon: IconName; bg: string; fg: string; action?: string }> = {
  placed: { label: 'Placed', icon: 'receipt-outline', bg: colors.goldSoft, fg: colors.goldText },
  preparing: { label: 'Preparing', icon: 'cut-outline', bg: colors.sageSoft, fg: colors.forestSoft, action: 'Start preparing' },
  out_for_delivery: { label: 'Out for delivery', icon: 'bicycle-outline', bg: '#E3ECF4', fg: '#2B5170', action: 'Send out for delivery' },
  delivered: { label: 'Delivered', icon: 'checkmark-circle-outline', bg: colors.sage, fg: colors.forest, action: 'Mark as delivered' },
  cancelled: { label: 'Cancelled', icon: 'close-circle-outline', bg: colors.dangerSoft, fg: colors.danger },
};

export const STEPS: GiftStatus[] = ['placed', 'preparing', 'out_for_delivery', 'delivered'];

// Petal colours for the preview, richer than the flat swatches used elsewhere.
export const PETAL: Record<string, { base: string; dark: string; light: string }> = {
  red: { base: '#C23B47', dark: '#8C1F2D', light: '#E0656E' },
  pink: { base: '#EC9DB2', dark: '#C8668A', light: '#F8CAD6' },
  white: { base: '#F8F5EE', dark: '#D6CDBC', light: '#FFFFFF' },
  yellow: { base: '#F4C53A', dark: '#C79216', light: '#FADF7C' },
  orange: { base: '#EE8A3C', dark: '#BF601D', light: '#F6B173' },
  peach: { base: '#F5BC9C', dark: '#D68C6A', light: '#FBD9C5' },
  purple: { base: '#9466B8', dark: '#653F89', light: '#BC98D6' },
  blue: { base: '#7393D3', dark: '#4B69A9', light: '#A3BAE6' },
};
export const petal = (c: string) => PETAL[c] ?? PETAL.pink;

// accent is for artwork (sprigs, the card on the bouquet); label is the readable accent for text
// on the card (>= 4.5:1 on bg).
export const CARD_LOOK: Record<string, { bg: string; edge: string; ink: string; accent: string; label: string }> = {
  classic: { bg: '#FBF7EE', edge: '#D4B676', ink: '#3A3326', accent: '#B98F3E', label: '#7D5B1C' },
  botanical: { bg: '#EEF4EA', edge: '#9BB596', ink: '#22402C', accent: '#5E8A63', label: '#3B6342' },
  blush: { bg: '#FBE9E4', edge: '#E3AFA5', ink: '#5A2E2A', accent: '#C9766A', label: '#97473C' },
};

// ---------- Formatting ----------
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const formatPKR = (n: number) => `Rs ${Math.round(n).toLocaleString('en-US')}`;

const parseDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};

export function addDays(day: string, n: number) {
  const d = parseDay(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// "Sat 20 Dec" from "2026-12-20".
export function formatDay(day: string) {
  const d = parseDay(day);
  return `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}`;
}

export const dayParts = (day: string) => {
  const d = parseDay(day);
  return { weekday: WD[d.getUTCDay()]!, date: d.getUTCDate(), month: MO[d.getUTCMonth()]! };
};

// "Today", "Tomorrow" or "Sat 20 Dec".
export function relativeDay(day: string, today?: string) {
  if (today) {
    if (day === today) return 'Today';
    if (day === addDays(today, 1)) return 'Tomorrow';
  }
  return formatDay(day);
}

// "Sat 20 Dec, 10:00 AM" in the device's time.
export function formatDateTime(iso: string) {
  const d = new Date(iso);
  const h = d.getHours();
  const time = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}, ${time}`;
}

export const stemTotal = (design: Design) => design.lines.reduce((n, l) => n + l.count, 0);

// True when two designs make the same bouquet, as the server sees it (the name is ignored).
export function sameDesign(a: Design, b: Design) {
  const sig = (d: Design) => {
    const stems: Record<string, number> = {};
    for (const l of d.lines) stems[`${l.flower}:${l.color}`] = (stems[`${l.flower}:${l.color}`] ?? 0) + l.count;
    return JSON.stringify({
      lines: Object.entries(stems).map(([k, n]) => `${k}:${n}`).sort(),
      greenery: [...new Set(d.greenery)].sort(),
      wrapping: d.wrapping,
      ribbon: d.ribbon,
      size: d.size,
    });
  };
  return sig(a) === sig(b);
}

export const capitalise = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

function plural(word: string, n: number) {
  if (n === 1 || word.endsWith('s')) return word;
  return /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`;
}

export const flowerName = (l: DesignLine, catalog?: Catalog | null) =>
  l.name ?? catalog?.flowers.find((f) => f.slug === l.flower)?.name ?? capitalise(l.flower.replace('-', ' '));

// "12 red roses"
export const lineLabel = (l: DesignLine, catalog?: Catalog | null) => `${l.count} ${l.color} ${plural(flowerName(l, catalog).toLowerCase(), l.count)}`;

// ---------- Catalog (public; cached for the session) ----------
// Shown straight away from memory on every screen, and re-checked at most once a minute
// (the delivery schedule in it moves with the clock). Concurrent loads share one request.
const CATALOG_FRESH_MS = 60_000;
let catalogCache: Catalog | null = null;
let catalogAt = 0;
let catalogLoad: Promise<Catalog> | null = null;

function fetchGiftCatalog(force = false): Promise<Catalog> {
  if (!force && catalogCache && Date.now() - catalogAt < CATALOG_FRESH_MS) return Promise.resolve(catalogCache);
  catalogLoad ??= api<Catalog>('/gifts/catalog')
    .then((c) => {
      catalogCache = c;
      catalogAt = Date.now();
      return c;
    })
    .finally(() => {
      catalogLoad = null;
    });
  return catalogLoad;
}

export const prefetchGiftCatalog = () => {
  fetchGiftCatalog().catch(() => {});
};

export function useGiftCatalog() {
  const [catalog, setCatalog] = useState<Catalog | null>(catalogCache);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async (force = false) => {
    try {
      const c = await fetchGiftCatalog(force);
      setCatalog((prev) => (prev === c ? prev : c));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const reload = useCallback(() => load(true), [load]);
  return { catalog, error, reload };
}

// ---------- Cache helpers ----------
// Use a fresh copy this session just loaded (a press-in prefetch, or the list a template came
// from), else fetch. Stale entries (older than 15 s, or after a save) always go to the server.
export function loadCachedFirst<T>(path: string): Promise<T> {
  const hit = readCache<T>(cacheKey(path));
  return hit?.fresh ? Promise.resolve(hit.data) : fetchCached<T>(path);
}

// A template in the list is the same object the detail route returns, so seed its detail entry:
// the template screen then opens with no loading state.
export function seedTemplate(t: Template) {
  const key = cacheKey(`/gifts/templates/${t.slug}`);
  if (!readCache(key)) writeCache(key, { template: t });
}

// ---------- Checkout draft (passed from the builder or a template to checkout) ----------
export interface GiftDraft {
  design: Design;
  template?: string | null;
  title: string;
}

let draft: GiftDraft | null = null;
export const setGiftDraft = (d: GiftDraft | null) => {
  draft = d;
};
export const getGiftDraft = () => draft;

export const DEFAULT_DESIGN: Design = {
  lines: [
    { flower: 'rose', color: 'pink', count: 7 },
    { flower: 'carnation', color: 'white', count: 5 },
  ],
  greenery: ['eucalyptus'],
  wrapping: 'pastel',
  ribbon: 'blush',
  size: 'classic',
};
