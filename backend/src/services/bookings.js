// Garden Service Booking: service catalog, time slots and price estimates.
// Dates are plain 'YYYY-MM-DD' strings in Pakistan time (PKT, UTC+5, no DST).
const { cityById } = require('../data/cities');

const PKT_OFFSET_MS = 5 * 3600000;
const DAY_MS = 86400000;
const BOOKING_WINDOW_DAYS = 21;
const LEAD_MS = 60 * 60000; // a slot must start at least an hour from now
const CHANGE_CUTOFF_MS = 12 * 3600000; // reschedule / cancel until 12 hours before
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const SERVICES = [
  {
    id: 'lawn-mowing',
    name: 'Lawn mowing & edging',
    description: 'A neat, even lawn with crisp edges along beds and paths.',
    icon: 'cut-outline',
    basePrice: 2500,
    durationHours: 2,
    includes: ['Mowing to the right height for the season', 'Edging along beds and paths', 'Clippings raked and bagged'],
    spaces: ['lawn'],
    sizes: ['small', 'medium', 'large'],
  },
  {
    id: 'pruning',
    name: 'Pruning & hedge trimming',
    description: 'Shape hedges, shrubs and climbers for healthier growth and more flowers.',
    icon: 'git-branch-outline',
    basePrice: 3000,
    durationHours: 3,
    includes: ['Hedge shaping', 'Dead and crossing branches removed', 'Climbers tied in', 'Tools cleaned between plants'],
    spaces: ['lawn', 'rooftop', 'balcony'],
    sizes: ['small', 'medium', 'large'],
  },
  {
    id: 'seasonal-planting',
    name: 'Seasonal planting',
    description: 'Fresh seasonal flowers planted in beds or pots, chosen for your city and sunlight.',
    icon: 'flower-outline',
    basePrice: 3500,
    durationHours: 3,
    includes: ['Bed or pot preparation', 'Planting of seasonal flowers', 'Compost mixed in', 'First watering and care tips'],
    spaces: ['lawn', 'balcony', 'rooftop', 'indoor'],
    sizes: ['small', 'medium', 'large'],
  },
  {
    id: 'pest-control',
    name: 'Pest & disease control',
    description: 'Find and treat aphids, mealybugs, fungus and leaf spot with plant-safe methods.',
    icon: 'bug-outline',
    basePrice: 2800,
    durationHours: 2,
    includes: ['Plant-by-plant inspection', 'Organic or low-toxicity treatment', 'Affected leaves removed', 'Follow-up advice'],
    spaces: ['lawn', 'balcony', 'rooftop', 'indoor'],
    sizes: ['small', 'medium', 'large'],
  },
  {
    id: 'garden-makeover',
    name: 'Garden setup / makeover',
    description: 'Plan and build a new garden or refresh a tired one with new beds and planting.',
    icon: 'color-palette-outline',
    basePrice: 12000,
    durationHours: 6,
    includes: ['Layout plan on the day', 'Soil preparation and new beds', 'Planting of shrubs and flowers', 'Mulching and clean-up'],
    spaces: ['lawn', 'rooftop'],
    sizes: ['medium', 'large'],
  },
  {
    id: 'balcony-setup',
    name: 'Balcony & rooftop garden setup',
    description: 'Containers, potting mix and plants arranged for small, sunny or windy spaces.',
    icon: 'business-outline',
    basePrice: 6500,
    durationHours: 4,
    includes: ['Pot and planter arrangement', 'Quality potting mix', 'Plants suited to your sunlight', 'Simple watering plan'],
    spaces: ['balcony', 'rooftop'],
    sizes: ['small', 'medium', 'large'],
  },
  {
    id: 'monthly-maintenance',
    name: 'Monthly maintenance visit',
    description: 'A regular visit to weed, feed, deadhead and keep everything looking its best.',
    icon: 'calendar-outline',
    basePrice: 3200,
    durationHours: 3,
    includes: ['Weeding and deadheading', 'Light pruning', 'Feeding where needed', 'Health check of every plant'],
    spaces: ['lawn', 'balcony', 'rooftop', 'indoor'],
    sizes: ['small', 'medium', 'large'],
  },
  {
    id: 'indoor-care',
    name: 'Indoor plant care',
    description: 'Repotting, cleaning and care for houseplants so they thrive indoors.',
    icon: 'home-outline',
    basePrice: 2200,
    durationHours: 2,
    includes: ['Repotting of root-bound plants', 'Leaf cleaning', 'Light and watering advice', 'Pest check'],
    spaces: ['indoor', 'balcony'],
    sizes: ['small', 'medium'],
  },
];

const SLOTS = [
  { id: '08-10', start: 8, end: 10, label: '8 – 10 AM', startLabel: '8:00 AM' },
  { id: '10-12', start: 10, end: 12, label: '10 AM – 12 PM', startLabel: '10:00 AM' },
  { id: '12-14', start: 12, end: 14, label: '12 – 2 PM', startLabel: '12:00 PM' },
  { id: '14-16', start: 14, end: 16, label: '2 – 4 PM', startLabel: '2:00 PM' },
  { id: '16-18', start: 16, end: 18, label: '4 – 6 PM', startLabel: '4:00 PM' },
];

const SIZES = [
  { id: 'small', label: 'Small', hint: 'Balcony, a few pots or up to 5 marla', multiplier: 1 },
  { id: 'medium', label: 'Medium', hint: 'Small lawn or rooftop, 5–10 marla', multiplier: 1.35 },
  { id: 'large', label: 'Large', hint: 'Big lawn or 1 kanal and above', multiplier: 1.8 },
];

const ADD_ONS = [
  { id: 'green-waste', name: 'Green waste removal', description: 'Cuttings and old soil taken away', price: 800, icon: 'trash-outline' },
  { id: 'organic-fertiliser', name: 'Organic fertiliser', description: 'Compost and slow-release organic feed', price: 1200, icon: 'leaf-outline' },
  { id: 'extra-hour', name: 'Extra hour', description: 'One more hour of the gardener’s time', price: 1000, icon: 'time-outline' },
];

const VISIT_FEES = { islamabad: 400, rawalpindi: 400, lahore: 500, karachi: 600 };
const DEFAULT_VISIT_FEE = 700;
const WEEKDAY_DISCOUNT = 0.1; // Mon–Thu
const DISCOUNT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu'];

const serviceById = (id) => SERVICES.find((s) => s.id === id);
const slotById = (id) => SLOTS.find((s) => s.id === id);
const sizeById = (id) => SIZES.find((s) => s.id === id);
const addOnById = (id) => ADD_ONS.find((a) => a.id === id);

// ---- Time ----
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const todayPk = (now = Date.now()) => new Date(now + PKT_OFFSET_MS).toISOString().slice(0, 10);
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const weekdayOf = (date) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
const isValidDate = (date) => typeof date === 'string' && DATE_RE.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && addDays(date, 0) === date;

function slotTimes(date, slotId) {
  const slot = slotById(slotId);
  const midnight = Date.parse(`${date}T00:00:00Z`) - PKT_OFFSET_MS;
  return { startAt: new Date(midnight + slot.start * 3600000), endAt: new Date(midnight + slot.end * 3600000) };
}

function bookingWindow(now = Date.now()) {
  const first = todayPk(now);
  return { first, last: addDays(first, BOOKING_WINDOW_DAYS - 1) };
}

const inWindow = (date, now = Date.now()) => {
  const { first, last } = bookingWindow(now);
  return date >= first && date <= last;
};

const isTooSoon = (date, slotId, now = Date.now()) => slotTimes(date, slotId).startAt.getTime() - now < LEAD_MS;

// A gardener with no days set is treated as available every day.
const worksOn = (gardener, date) => {
  const days = gardener?.professional?.availableDays || [];
  return days.length === 0 || days.includes(weekdayOf(date));
};

// Gardeners that serve a city: listed service areas, or their own city when none are set.
const servesCity = (gardener, city) => {
  const areas = gardener?.professional?.serviceAreas || [];
  return areas.length ? areas.includes(city) : gardener.city === city;
};

// "Sat 20 Dec, 10:00 AM"
function whenLabel(date, slotId) {
  const d = new Date(`${date}T00:00:00Z`);
  const month = d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
  return `${weekdayOf(date)} ${d.getUTCDate()} ${month}, ${slotById(slotId)?.startLabel ?? ''}`;
}

// ---- Price ----
const roundTo10 = (n) => Math.round(n / 10) * 10;
const formatPKR = (n) => `Rs ${Math.round(n).toLocaleString('en-US')}`;

// Server-side estimate shown line by line in the app and stored on the booking.
function estimate({ service, size, addOns = [], city, date, gardener }) {
  const sz = sizeById(size);
  const lines = [];
  const base = roundTo10(service.basePrice * sz.multiplier);
  lines.push({ key: 'base', label: service.name, detail: `${formatPKR(service.basePrice)} × ${sz.label.toLowerCase()} space (${sz.multiplier}×)`, amount: base });
  for (const id of addOns) {
    const a = addOnById(id);
    if (!a) continue;
    const price = id === 'extra-hour' && gardener?.professional?.rate ? gardener.professional.rate : a.price;
    lines.push({ key: id, label: a.name, detail: id === 'extra-hour' && gardener?.professional?.rate ? `At ${gardener.name.split(' ')[0]}’s hourly rate` : a.description, amount: price });
  }
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const cityName = cityById(city)?.name ?? 'your city';
  const visitFee = VISIT_FEES[city] ?? DEFAULT_VISIT_FEE;
  lines.push({ key: 'visit', label: 'Visit fee', detail: `Travel within ${cityName}`, amount: visitFee });
  let discount = 0;
  if (date && DISCOUNT_DAYS.includes(weekdayOf(date))) {
    discount = roundTo10(subtotal * WEEKDAY_DISCOUNT);
    lines.push({ key: 'discount', label: 'Weekday discount', detail: '10% off Monday to Thursday visits', amount: -discount });
  }
  return { lines, subtotal, visitFee, discount, total: subtotal + visitFee - discount, currency: 'PKR' };
}

module.exports = {
  SERVICES,
  SLOTS,
  SIZES,
  ADD_ONS,
  WEEKDAYS,
  BOOKING_WINDOW_DAYS,
  CHANGE_CUTOFF_MS,
  DISCOUNT_DAYS,
  serviceById,
  slotById,
  sizeById,
  addOnById,
  todayPk,
  addDays,
  weekdayOf,
  isValidDate,
  slotTimes,
  bookingWindow,
  inWindow,
  isTooSoon,
  worksOn,
  servesCity,
  whenLabel,
  estimate,
  formatPKR,
};
