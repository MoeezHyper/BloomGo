// Bouquet & Gift Builder: catalog, ready-made templates, pricing and validation.
// Everything here is static, so the app, the API and the seeders share one source.
const { FLOWERS, flowerBySlug } = require('../data/flowers');
const { cityById } = require('../data/cities');
const { trimStr } = require('../utils');

// Price per stem (PKR). Imported or premium stems cost more.
const STEM_PRICE = {
  rose: 180,
  sunflower: 220,
  zinnia: 90,
  chrysanthemum: 110,
  dahlia: 220,
  'sweet-pea': 140,
  cosmos: 80,
  lily: 380,
  tulip: 450,
  gerbera: 150,
  carnation: 120,
  gladiolus: 170,
  snapdragon: 150,
  orchid: 650,
  tuberose: 130,
  anthurium: 420,
  daisy: 70,
};

const BOUQUET_FLOWERS = FLOWERS.filter((f) => f.uses.includes('bouquet')).map((f) => ({
  slug: f.slug,
  name: f.name,
  localName: f.localName,
  colors: f.colors,
  image: f.image,
  fragrant: f.fragrant,
  stemPrice: STEM_PRICE[f.slug] ?? 150,
}));
const bouquetFlower = (slug) => BOUQUET_FLOWERS.find((f) => f.slug === slug);

const GREENERY = [
  { key: 'babys-breath', name: 'Baby’s breath', hint: 'Airy white clouds between blooms', price: 350 },
  { key: 'eucalyptus', name: 'Eucalyptus', hint: 'Silver-green and softly scented', price: 450 },
  { key: 'fern', name: 'Fern', hint: 'Lush leather-leaf fronds', price: 250 },
  { key: 'jasmine', name: 'Motia strands', hint: 'Fresh jasmine buds, a desi touch', price: 300 },
];

const WRAPPINGS = [
  { key: 'kraft', name: 'Kraft paper', hint: 'Natural and rustic', price: 300 },
  { key: 'pastel', name: 'Matte pastel', hint: 'Soft blush layers', price: 450 },
  { key: 'luxe-black', name: 'Luxe black', hint: 'Black with a gold edge', price: 650 },
  { key: 'jute-lace', name: 'Jute & lace', hint: 'Woven jute, lace trim', price: 550 },
  { key: 'vase', name: 'Glass vase', hint: 'Arranged, ready to display', price: 1800 },
  { key: 'basket', name: 'Woven basket', hint: 'Cane basket with handle', price: 1400 },
];

const RIBBONS = [
  { key: 'ivory', name: 'Ivory', hex: '#F1E8D8' },
  { key: 'blush', name: 'Blush', hex: '#E8B4AC' },
  { key: 'red', name: 'Crimson', hex: '#B3303B' },
  { key: 'sage', name: 'Sage', hex: '#94AF92' },
  { key: 'gold', name: 'Gold', hex: '#C9A04F' },
  { key: 'black', name: 'Black', hex: '#25282C' },
];

const SIZES = [
  { key: 'petite', name: 'Petite', hint: 'A small, neat posy', price: 0 },
  { key: 'classic', name: 'Classic', hint: 'Generous and balanced', price: 400 },
  { key: 'grand', name: 'Grand', hint: 'Full, lavish, a statement', price: 900 },
];

const ADD_ONS = [
  { key: 'chocolates', name: 'Box of chocolates', hint: '16 assorted handmade chocolates', price: 1500 },
  { key: 'premium-card', name: 'Premium card', hint: 'Letterpress card with an envelope', price: 250 },
  { key: 'teddy', name: 'Small teddy bear', hint: 'Soft 25 cm bear', price: 1200 },
];

const CARD_STYLES = [
  { key: 'classic', name: 'Ivory classic' },
  { key: 'botanical', name: 'Botanical sage' },
  { key: 'blush', name: 'Blush script' },
];

// Delivery windows in Pakistan time (24h clock).
const WINDOWS = [
  { key: 'morning', label: 'Morning', range: '9 AM – 12 PM', start: 9, end: 12 },
  { key: 'afternoon', label: 'Afternoon', range: '12 – 4 PM', start: 12, end: 16 },
  { key: 'evening', label: 'Evening', range: '4 – 8 PM', start: 16, end: 20 },
];
const windowByKey = (k) => WINDOWS.find((w) => w.key === k);

const OCCASIONS = ['Birthday', 'Anniversary', 'Get well', 'Congratulations', 'Sympathy', 'Eid', 'Just because'];

// Delivery fee by city (PKR); florists deliver from inside each city.
const DELIVERY_FEES = {
  islamabad: 250,
  rawalpindi: 250,
  lahore: 300,
  karachi: 300,
  faisalabad: 350,
  multan: 350,
  peshawar: 350,
  hyderabad: 350,
  sialkot: 350,
  bahawalpur: 400,
  quetta: 450,
  abbottabad: 450,
  swat: 600,
  murree: 600,
  gilgit: 800,
  skardu: 800,
  gwadar: 800,
};

const LIMITS = { minStems: 3, maxStems: 60, maxLines: 6, messageMax: 250, cutoffHour: 14, daysAhead: 60 };

// ---------- Dates (Pakistan time, UTC+5, no daylight saving) ----------
const PK_OFFSET_MS = 5 * 3600 * 1000;
const pkNow = () => new Date(Date.now() + PK_OFFSET_MS);
const ymd = (d) => d.toISOString().slice(0, 10);
const todayPK = () => ymd(pkNow());
function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return ymd(d);
}
function isValidDay(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && ymd(d) === s;
}
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dayLabel(day) {
  const d = new Date(`${day}T00:00:00Z`);
  return `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}`;
}

// Same-day delivery for orders before 2 PM; a window needs 3 hours of lead time.
function schedule() {
  const now = pkNow();
  const hour = now.getUTCHours() + now.getUTCMinutes() / 60;
  const today = ymd(now);
  const sameDay = hour < LIMITS.cutoffHour;
  return {
    today,
    earliest: sameDay ? today : addDays(today, 1),
    latest: addDays(today, LIMITS.daysAhead),
    todayWindows: sameDay ? WINDOWS.filter((w) => w.end - hour >= 3).map((w) => w.key) : [],
    cutoffHour: LIMITS.cutoffHour,
  };
}

// Validates { date, window } against the current schedule. Returns an error sentence or null.
function deliveryProblem(delivery) {
  if (!delivery || typeof delivery !== 'object') return 'Choose a delivery date and time window.';
  const { date, window } = delivery;
  if (!isValidDay(date)) return 'Choose a valid delivery date.';
  if (!windowByKey(window)) return 'Choose a delivery window: morning, afternoon or evening.';
  const s = schedule();
  if (date < s.earliest) {
    return date === s.today ? 'Same-day delivery closes at 2 PM. Please choose tomorrow or later.' : 'That delivery date has already passed.';
  }
  if (date > s.latest) return `Deliveries can be scheduled up to ${LIMITS.daysAhead} days ahead.`;
  if (date === s.today && !s.todayWindows.includes(window)) return 'That window is too soon for today. Please pick a later window or another day.';
  return null;
}

// ---------- Designs ----------
const keyOf = (list, k) => list.find((x) => x.key === k);

// Checks and tidies a bouquet design. Returns { design } or { error }.
function normaliseDesign(input) {
  if (!input || typeof input !== 'object') return { error: 'Design your bouquet first.' };
  if (!Array.isArray(input.lines) || input.lines.length === 0) return { error: 'Add at least one flower to your bouquet.' };
  const merged = [];
  for (const raw of input.lines) {
    if (!raw || typeof raw !== 'object') return { error: 'One of the flower lines could not be read.' };
    const f = bouquetFlower(raw.flower);
    if (!f) return { error: 'One of the chosen flowers is not available for bouquets.' };
    if (!f.colors.includes(raw.color)) return { error: `${f.name} is not available in ${raw.color || 'that colour'}. Choose ${f.colors.join(', ')}.` };
    const count = Number(raw.count);
    if (!Number.isInteger(count) || count < 1) return { error: `Choose how many ${f.name.toLowerCase()} stems you want.` };
    const same = merged.find((l) => l.flower === f.slug && l.color === raw.color);
    if (same) same.count += count;
    else merged.push({ flower: f.slug, name: f.name, color: raw.color, count });
  }
  if (merged.length > LIMITS.maxLines) return { error: `A bouquet can mix up to ${LIMITS.maxLines} flower and colour choices.` };
  const stems = merged.reduce((n, l) => n + l.count, 0);
  if (stems < LIMITS.minStems) return { error: `A bouquet needs at least ${LIMITS.minStems} stems.` };
  if (stems > LIMITS.maxStems) return { error: `A bouquet can have at most ${LIMITS.maxStems} stems (you have ${stems}).` };

  const greenery = Array.isArray(input.greenery) ? [...new Set(input.greenery)] : [];
  if (greenery.some((g) => !keyOf(GREENERY, g))) return { error: 'Choose greenery from the list.' };
  if (!keyOf(WRAPPINGS, input.wrapping)) return { error: 'Choose a wrapping for your bouquet.' };
  if (!RIBBONS.some((r) => r.key === input.ribbon)) return { error: 'Choose a ribbon colour.' };
  if (!keyOf(SIZES, input.size)) return { error: 'Choose a size: petite, classic or grand.' };

  return {
    design: { name: trimStr(input.name, 40), lines: merged, greenery, wrapping: input.wrapping, ribbon: input.ribbon, size: input.size },
  };
}

const stemCount = (design) => design.lines.reduce((n, l) => n + l.count, 0);

// Itemised price. design must already be normalised.
function priceDesign(design, { city, addOns = [] } = {}) {
  const items = [];
  for (const l of design.lines) {
    const f = bouquetFlower(l.flower);
    items.push({ group: 'stems', key: `${l.flower}:${l.color}`, label: `${f.name}, ${l.color}`, detail: `${l.count} × Rs ${f.stemPrice}`, amount: l.count * f.stemPrice });
  }
  for (const g of design.greenery) {
    const o = keyOf(GREENERY, g);
    items.push({ group: 'greenery', key: g, label: o.name, amount: o.price });
  }
  const w = keyOf(WRAPPINGS, design.wrapping);
  items.push({ group: 'wrapping', key: w.key, label: w.name, amount: w.price });
  const s = keyOf(SIZES, design.size);
  items.push({ group: 'size', key: s.key, label: `${s.name} size`, amount: s.price });
  const bouquet = items.reduce((n, i) => n + i.amount, 0);

  let addOnTotal = 0;
  for (const k of addOns) {
    const a = keyOf(ADD_ONS, k);
    items.push({ group: 'addon', key: a.key, label: a.name, amount: a.price });
    addOnTotal += a.price;
  }
  let deliveryFee = 0;
  if (city) {
    deliveryFee = DELIVERY_FEES[city] ?? 400;
    items.push({ group: 'delivery', key: city, label: `Delivery to ${cityById(city)?.name ?? city}`, amount: deliveryFee });
  }
  return { items, stems: stemCount(design), bouquet, addOns: addOnTotal, deliveryFee, total: bouquet + addOnTotal + deliveryFee, city: city || null };
}

function addOnsProblem(addOns, hasCard) {
  if (addOns === undefined || addOns === null) return { addOns: [] };
  if (!Array.isArray(addOns)) return { error: 'Add-ons could not be read.' };
  const list = [...new Set(addOns)];
  if (list.some((k) => !keyOf(ADD_ONS, k))) return { error: 'Choose add-ons from the list.' };
  if (list.includes('premium-card') && !hasCard) return { error: 'Add a card message to use the premium card.' };
  return { addOns: list };
}

// Card: null (no card) or { style, to, message, from }.
function normaliseCard(input) {
  if (input === null || input === undefined || input === false) return { card: null };
  if (typeof input !== 'object') return { error: 'The card could not be read.' };
  if (!CARD_STYLES.some((c) => c.key === input.style)) return { error: 'Choose a card style.' };
  const to = trimStr(input.to, 200);
  const from = trimStr(input.from, 200);
  const message = typeof input.message === 'string' ? input.message.trim() : '';
  if (!to) return { error: 'Add who the card is for.' };
  if (to.length > 60) return { error: 'The card recipient name is too long (60 characters max).' };
  if (!message) return { error: 'Write a short message for the card.' };
  if (message.length > LIMITS.messageMax) return { error: `The card message can be up to ${LIMITS.messageMax} characters (it has ${message.length}).` };
  if (!from) return { error: 'Add who the card is from.' };
  if (from.length > 60) return { error: 'The sender name is too long (60 characters max).' };
  return { card: { style: input.style, to, message, from } };
}

// ---------- Ready-made templates ----------
const T = (slug, name, occasions, description, design) => ({ slug, name, occasions, description, design });
const TEMPLATE_DEFS = [
  T('classic-red-roses', 'Classic dozen red roses', ['Anniversary', 'Birthday', 'Just because'], 'Twelve long-stem red roses with clouds of baby’s breath, wrapped in luxe black and tied with crimson.', {
    lines: [{ flower: 'rose', color: 'red', count: 12 }],
    greenery: ['babys-breath'],
    wrapping: 'luxe-black',
    ribbon: 'red',
    size: 'classic',
  }),
  T('blush-garden', 'Blush garden', ['Birthday', 'Congratulations', 'Just because'], 'Pink roses, peach carnations and white cosmos with eucalyptus, in layered matte blush paper.', {
    lines: [
      { flower: 'rose', color: 'pink', count: 7 },
      { flower: 'carnation', color: 'peach', count: 6 },
      { flower: 'cosmos', color: 'white', count: 5 },
    ],
    greenery: ['eucalyptus'],
    wrapping: 'pastel',
    ribbon: 'blush',
    size: 'classic',
  }),
  T('sunshine-sunflowers', 'Sunshine sunflowers', ['Get well', 'Congratulations', 'Birthday'], 'Bright sunflowers with orange gerberas and white daisies in rustic kraft. Instant good mood.', {
    lines: [
      { flower: 'sunflower', color: 'yellow', count: 5 },
      { flower: 'gerbera', color: 'orange', count: 4 },
      { flower: 'daisy', color: 'white', count: 6 },
    ],
    greenery: ['fern'],
    wrapping: 'kraft',
    ribbon: 'sage',
    size: 'classic',
  }),
  T('jasmine-rose-desi', 'Jasmine & rose desi', ['Eid', 'Anniversary'], 'Deep red roses and fragrant tuberose (rajnigandha) laced with motia strands, in jute and lace with a gold bow.', {
    lines: [
      { flower: 'rose', color: 'red', count: 10 },
      { flower: 'tuberose', color: 'white', count: 5 },
    ],
    greenery: ['jasmine'],
    wrapping: 'jute-lace',
    ribbon: 'gold',
    size: 'classic',
  }),
  T('pure-white-elegance', 'Pure white elegance', ['Sympathy', 'Get well'], 'White lilies, roses and chrysanthemums with eucalyptus and fern, arranged in a clear glass vase.', {
    lines: [
      { flower: 'lily', color: 'white', count: 5 },
      { flower: 'rose', color: 'white', count: 8 },
      { flower: 'chrysanthemum', color: 'white', count: 5 },
    ],
    greenery: ['eucalyptus', 'fern'],
    wrapping: 'vase',
    ribbon: 'ivory',
    size: 'grand',
  }),
  T('tulip-spring', 'Tulip spring', ['Birthday', 'Just because', 'Congratulations'], 'A spring mix of pink, yellow and white tulips with eucalyptus, wrapped in soft blush paper.', {
    lines: [
      { flower: 'tulip', color: 'pink', count: 5 },
      { flower: 'tulip', color: 'yellow', count: 4 },
      { flower: 'tulip', color: 'white', count: 4 },
    ],
    greenery: ['eucalyptus'],
    wrapping: 'pastel',
    ribbon: 'ivory',
    size: 'classic',
  }),
  T('orchid-luxe', 'Orchid luxe', ['Anniversary', 'Congratulations'], 'Purple orchids with pink lilies and white roses in luxe black paper and a gold ribbon. Made to impress.', {
    lines: [
      { flower: 'orchid', color: 'purple', count: 6 },
      { flower: 'lily', color: 'pink', count: 3 },
      { flower: 'rose', color: 'white', count: 6 },
    ],
    greenery: ['eucalyptus'],
    wrapping: 'luxe-black',
    ribbon: 'gold',
    size: 'grand',
  }),
  T('mixed-seasonal', 'Mixed seasonal', ['Eid', 'Birthday', 'Just because'], 'The florist’s pick of winter blooms: chrysanthemums, dahlias, gerberas and zinnias in a woven basket.', {
    lines: [
      { flower: 'chrysanthemum', color: 'yellow', count: 5 },
      { flower: 'dahlia', color: 'pink', count: 4 },
      { flower: 'gerbera', color: 'pink', count: 4 },
      { flower: 'zinnia', color: 'orange', count: 5 },
    ],
    greenery: ['fern', 'babys-breath'],
    wrapping: 'basket',
    ribbon: 'sage',
    size: 'grand',
  }),
  T('sweet-little-posy', 'Sweet little posy', ['Get well', 'Just because', 'Birthday'], 'A petite hand-tied posy of pink carnations and white daisies with baby’s breath. Small, sweet and thoughtful.', {
    lines: [
      { flower: 'carnation', color: 'pink', count: 5 },
      { flower: 'daisy', color: 'white', count: 4 },
    ],
    greenery: ['babys-breath'],
    wrapping: 'kraft',
    ribbon: 'blush',
    size: 'petite',
  }),
];

const TEMPLATES = TEMPLATE_DEFS.map((t) => {
  const { design, error } = normaliseDesign({ ...t.design, name: t.name });
  if (error) throw new Error(`Template ${t.slug}: ${error}`);
  const p = priceDesign(design);
  return { ...t, design, price: p.bouquet, stems: p.stems };
});
const templateBySlug = (slug) => TEMPLATES.find((t) => t.slug === slug);

// True when two normalised designs make the same bouquet (the name is ignored).
function sameDesign(a, b) {
  const sig = (d) =>
    JSON.stringify({
      lines: [...d.lines].map((l) => `${l.flower}:${l.color}:${l.count}`).sort(),
      greenery: [...d.greenery].sort(),
      wrapping: d.wrapping,
      ribbon: d.ribbon,
      size: d.size,
    });
  return sig(a) === sig(b);
}

function catalog() {
  return {
    flowers: BOUQUET_FLOWERS,
    greenery: GREENERY,
    wrappings: WRAPPINGS,
    ribbons: RIBBONS,
    sizes: SIZES,
    addOns: ADD_ONS,
    cardStyles: CARD_STYLES,
    windows: WINDOWS,
    occasions: OCCASIONS,
    deliveryFees: DELIVERY_FEES,
    limits: LIMITS,
    schedule: schedule(),
  };
}

module.exports = {
  ADD_ONS,
  CARD_STYLES,
  LIMITS,
  OCCASIONS,
  TEMPLATES,
  WINDOWS,
  addDays,
  addOnsProblem,
  catalog,
  dayLabel,
  deliveryProblem,
  flowerBySlug,
  isValidDay,
  normaliseCard,
  normaliseDesign,
  priceDesign,
  sameDesign,
  schedule,
  templateBySlug,
  todayPK,
  windowByKey,
};
