// Ceremony decor reference data: event types, venues, themes, decor elements and
// flower prices. Prices are typical Islamabad/Rawalpindi market rates in PKR.

// budget.default covers the event's `defaults` for the planner's starting 150 guests with its
// best-match theme, in any city and month, so an untouched plan never starts over budget.
const EVENT_TYPES = [

  {
    id: 'mehndi',
    label: 'Mehndi',
    icon: 'color-palette-outline',
    description: 'A colourful, musical evening of genda laris, swings and dholki seating.',
    budget: { min: 80000, max: 1500000, default: 300000 },
    defaults: [['stage', 'jhoola'], ['entrance', 'lari-gate'], ['ceiling', 'lari-canopy'], ['centrepieces', 'low-bowl']],
  },
  {
    id: 'nikah',
    label: 'Nikah',
    icon: 'heart-outline',
    description: 'A calm, elegant ceremony with soft florals and a phoolon ki chadar.',
    budget: { min: 60000, max: 1000000, default: 300000 },
    defaults: [['stage', 'drapes'], ['entrance', 'fresh-arch'], ['aisle', 'petal-path'], ['petals', 'chadar'], ['centrepieces', 'low-bowl']],
  },
  {
    id: 'baraat',
    label: 'Baraat',
    icon: 'sparkles-outline',
    description: 'A grand arrival: showpiece stage, rich entrance and a petal shower.',
    budget: { min: 150000, max: 3000000, default: 600000 },
    defaults: [['stage', 'floral-wall'], ['entrance', 'fresh-arch'], ['aisle', 'lanterns'], ['petals', 'shower'], ['centrepieces', 'tall-vase']],
  },
  {
    id: 'walima',
    label: 'Walima',
    icon: 'restaurant-outline',
    description: 'A refined reception with a statement stage and graceful centrepieces.',
    budget: { min: 150000, max: 2500000, default: 600000 },
    defaults: [['stage', 'floral-wall'], ['entrance', 'pillars'], ['ceiling', 'hanging'], ['centrepieces', 'tall-vase'], ['photobooth', 'floral-frame']],
  },
  {
    id: 'engagement',
    label: 'Engagement',
    icon: 'diamond-outline',
    description: 'An intimate ring ceremony with a backdrop and a photo corner.',
    budget: { min: 40000, max: 800000, default: 250000 },
    defaults: [['stage', 'drapes'], ['entrance', 'pillars'], ['centrepieces', 'low-bowl'], ['photobooth', 'floral-frame']],
  },
  {
    id: 'birthday',
    label: 'Birthday',
    icon: 'gift-outline',
    description: 'A cheerful party at home or in a hall, with a photo wall and table flowers.',
    budget: { min: 15000, max: 300000, default: 120000 },
    defaults: [['stage', 'drapes'], ['centrepieces', 'candle-ring'], ['photobooth', 'floral-frame']],
  },
  {
    id: 'anniversary',
    label: 'Anniversary',
    icon: 'heart-circle-outline',
    description: 'A romantic dinner or family gathering with candles and roses.',
    budget: { min: 20000, max: 400000, default: 120000 },
    defaults: [['stage', 'drapes'], ['aisle', 'petal-path'], ['centrepieces', 'candle-ring']],
  },
  {
    id: 'corporate',
    label: 'Corporate event',
    icon: 'briefcase-outline',
    description: 'Launches, dinners and conferences with clean, branded greenery.',
    budget: { min: 50000, max: 1500000, default: 250000 },
    defaults: [['stage', 'drapes'], ['entrance', 'pillars'], ['centrepieces', 'tall-vase']],
  },
];

// sqFt: comfortable area per guest, used by the "suggest area" helper.
const VENUE_TYPES = [
  { id: 'indoor', label: 'Indoor hall', icon: 'business-outline', sqFtPerGuest: 10, transport: 8000 },
  { id: 'lawn', label: 'Outdoor lawn', icon: 'leaf-outline', sqFtPerGuest: 15, transport: 12000 },
  { id: 'home', label: 'Home', icon: 'home-outline', sqFtPerGuest: 8, transport: 5000 },
  { id: 'banquet', label: 'Banquet / marquee', icon: 'storefront-outline', sqFtPerGuest: 12, transport: 10000 },
];

// perGuest: decor spend per guest at which the theme looks complete.
// fit: how well it suits each event type (0-1). venues: where it shines.
const THEMES = [
  {
    id: 'gul-e-rana',
    name: 'Classic Gul-e-Rana',
    subtitle: 'Red and gold',
    palette: ['#9E1B32', '#C8414B', '#D4A85A', '#F5EBD7', '#5A1020'],
    flowers: ['rose', 'carnation', 'tuberose', 'marigold'],
    mood: 'Deep red roses with gold accents: traditional, warm and unmistakably festive.',
    perGuest: 1900,
    fit: { nikah: 0.85, baraat: 1, walima: 0.6, mehndi: 0.55, engagement: 0.75, anniversary: 0.9, birthday: 0.35, corporate: 0.2 },
    venues: ['banquet', 'indoor'],
  },
  {
    id: 'mughal-marigold',
    name: 'Mughal marigold and jasmine',
    subtitle: 'Genda and motia',
    palette: ['#EC8B45', '#F1C94B', '#F4F1EA', '#2F6B3A', '#C86E53'],
    flowers: ['marigold', 'jasmine', 'rose', 'calendula'],
    mood: 'Genda laris, motia strings and jharokha arches for a joyful, old-Lahore feel.',
    perGuest: 1000,
    fit: { mehndi: 1, baraat: 0.65, nikah: 0.55, walima: 0.3, engagement: 0.5, birthday: 0.4, anniversary: 0.35, corporate: 0.25 },
    venues: ['lawn', 'home'],
  },
  {
    id: 'pastel-garden',
    name: 'Pastel garden romance',
    subtitle: 'Blush, peach and sage',
    palette: ['#F7DDD6', '#EBA3B5', '#F5C2A2', '#DFEADE', '#FFFFFF'],
    flowers: ['rose', 'carnation', 'sweet-pea', 'gerbera', 'daisy'],
    mood: 'Soft blush roses and airy sweet peas, like an English garden at golden hour.',
    perGuest: 1500,
    fit: { walima: 1, engagement: 1, nikah: 0.9, anniversary: 0.8, birthday: 0.6, mehndi: 0.35, baraat: 0.45, corporate: 0.4 },
    venues: ['lawn', 'banquet'],
  },
  {
    id: 'all-white',
    name: 'All-white minimal',
    subtitle: 'Ivory and soft green',
    palette: ['#FFFFFF', '#F4F1EA', '#E7E0D3', '#9CAF88', '#C9C2B5'],
    flowers: ['tuberose', 'jasmine', 'lily', 'rose', 'orchid'],
    mood: 'Clean lines, ivory blooms and fragrance: calm, modern and timeless.',
    perGuest: 2300,
    fit: { nikah: 1, walima: 0.9, corporate: 0.8, engagement: 0.7, anniversary: 0.6, baraat: 0.5, birthday: 0.3, mehndi: 0.15 },
    venues: ['banquet', 'indoor'],
  },
  {
    id: 'boho-pampas',
    name: 'Boho pampas and blush',
    subtitle: 'Dried grasses and dusty pink',
    palette: ['#E8C8B8', '#D9A68F', '#C8A27A', '#F3E6C8', '#8C6E54'],
    flowers: ['rose', 'cosmos', 'dahlia', 'carnation'],
    mood: 'Pampas plumes, dusty roses and rattan for a relaxed, photogenic setting.',
    perGuest: 1400,
    fit: { engagement: 1, birthday: 0.8, anniversary: 0.8, mehndi: 0.6, walima: 0.5, nikah: 0.45, corporate: 0.4, baraat: 0.2 },
    venues: ['lawn', 'home'],
  },
  {
    id: 'royal-purple',
    name: 'Royal purple and orchid',
    subtitle: 'Plum, lilac and gold',
    palette: ['#4B2A6B', '#8F6BB0', '#C9B3DC', '#D4A85A', '#F4F1EA'],
    flowers: ['orchid', 'lavender', 'lily', 'carnation'],
    mood: 'Cascading orchids and plum velvet: a regal, evening-glamour look.',
    perGuest: 2600,
    fit: { baraat: 0.9, walima: 0.85, engagement: 0.7, corporate: 0.55, anniversary: 0.6, nikah: 0.4, birthday: 0.4, mehndi: 0.2 },
    venues: ['banquet', 'indoor'],
  },
  {
    id: 'sunflower-rustic',
    name: 'Sunflower rustic',
    subtitle: 'Golden yellow and wood',
    palette: ['#F1C94B', '#E0A526', '#8C6E54', '#556B2F', '#F3E6C8'],
    flowers: ['sunflower', 'gerbera', 'zinnia', 'calendula', 'daisy'],
    mood: 'Sunflowers in jute and wooden crates: bright, friendly and easy on the budget.',
    perGuest: 900,
    fit: { birthday: 1, corporate: 0.7, mehndi: 0.7, anniversary: 0.55, engagement: 0.5, walima: 0.25, nikah: 0.2, baraat: 0.15 },
    venues: ['lawn', 'home'],
  },
  {
    id: 'modern-greenery',
    name: 'Modern greenery',
    subtitle: 'Foliage-led, forest and white',
    palette: ['#183B27', '#28543B', '#9CAF88', '#DFEADE', '#FFFFFF'],
    flowers: ['peace-lily', 'anthurium', 'tuberose', 'lily'],
    mood: 'Lush foliage walls with a few white blooms: fresh, architectural and calm.',
    perGuest: 1200,
    fit: { corporate: 1, walima: 0.7, engagement: 0.6, birthday: 0.6, anniversary: 0.5, nikah: 0.5, baraat: 0.3, mehndi: 0.25 },
    venues: ['indoor', 'banquet', 'home'],
  },
  {
    id: 'coral-sunset',
    name: 'Coral sunset',
    subtitle: 'Coral, peach and saffron',
    palette: ['#F08A5D', '#F5C2A2', '#EBA3B5', '#F1C94B', '#FFF4E8'],
    flowers: ['gerbera', 'dahlia', 'rose', 'zinnia'],
    mood: 'Warm coral and saffron tones that glow under fairy lights.',
    perGuest: 1200,
    fit: { mehndi: 0.85, birthday: 0.8, engagement: 0.7, anniversary: 0.6, walima: 0.45, corporate: 0.4, baraat: 0.4, nikah: 0.3 },
    venues: ['lawn', 'home', 'indoor'],
  },
];

// Each option's `use` is per unit of quantity: stems in the theme's flower mix,
// rose/marigold petals (kg) and garlands (laris). `price` is the structure,
// fabric and props cost per unit; flowers are priced separately.
// suggest: how the wizard pre-fills the quantity ({ per: 'guests'|'area', every }).
const ELEMENTS = [
  {
    key: 'stage',
    group: 'stage',
    label: 'Stage backdrop',
    icon: 'easel-outline',
    description: 'The focal point for photos and the couple.',
    unit: 'stage',
    min: 1,
    max: 2,
    options: [
      { id: 'floral-wall', label: 'Full floral wall', size: '16 x 8 ft', price: 95000, use: { stems: 700 } },
      { id: 'arch-frame', label: 'Arch frame with florals', size: '12 x 9 ft', price: 55000, use: { stems: 380 } },
      { id: 'drapes', label: 'Drapes with floral accents', size: '14 ft wide', price: 30000, use: { stems: 150 } },
      // events: only offered for these event types (null/absent = every event).
      { id: 'jhoola', label: 'Mehndi swing (jhoola) set', size: 'Swing + 10 ft backdrop', price: 38000, use: { stems: 120, garlands: 30 }, events: ['mehndi'] },
    ],
  },
  {
    key: 'entrance',
    group: 'entrance',
    label: 'Entrance arch / gate',
    icon: 'enter-outline',
    description: 'First impressions as guests arrive.',
    unit: 'entrance',
    min: 1,
    max: 3,
    options: [
      { id: 'fresh-arch', label: 'Fresh-flower arch', size: '8 ft arch', price: 28000, use: { stems: 220 } },
      { id: 'lari-gate', label: 'Genda lari gate', size: '10 ft gate', price: 14000, use: { garlands: 45, marigoldKg: 1 } },
      { id: 'pillars', label: 'Floral pillars (pair)', size: '6 ft each', price: 18000, use: { stems: 120 } },
    ],
  },
  {
    key: 'aisle',
    group: 'entrance',
    label: 'Aisle / walkway',
    icon: 'walk-outline',
    description: 'Lines the path from the entrance to the stage.',
    unit: '10 ft',
    min: 1,
    max: 20,
    suggest: { per: 'area', every: 400 },
    options: [
      { id: 'petal-path', label: 'Rose petal path', size: 'per 10 ft', price: 2500, use: { roseKg: 2 } },
      { id: 'lanterns', label: 'Lanterns and flower stands', size: 'per 10 ft (pair)', price: 5000, use: { stems: 40 } },
      { id: 'lari-walk', label: 'Genda lari walkway canopy', size: 'per 10 ft', price: 4000, use: { garlands: 12 } },
    ],
  },
  {
    key: 'ceiling',
    group: 'decor',
    label: 'Ceiling florals / drapes',
    icon: 'cloud-outline',
    description: 'Softens the room and frames the space overhead.',
    unit: '100 sq ft',
    min: 1,
    max: 60,
    suggest: { per: 'area', every: 250 },
    options: [
      { id: 'drape', label: 'Fabric drapes and fairy lights', size: 'per 100 sq ft', price: 3500, use: {} },
      { id: 'hanging', label: 'Hanging floral clusters', size: 'per 100 sq ft', price: 4500, use: { stems: 30 } },
      { id: 'lari-canopy', label: 'Genda lari canopy', size: 'per 100 sq ft', price: 3000, use: { garlands: 10 } },
    ],
  },
  {
    key: 'centrepieces',
    group: 'decor',
    label: 'Table centrepieces',
    icon: 'flower-outline',
    description: 'One arrangement per guest table (about 8 seats).',
    unit: 'table',
    min: 1,
    max: 150,
    suggest: { per: 'guests', every: 8 },
    options: [
      { id: 'low-bowl', label: 'Low bowl arrangement', size: '12 in bowl', price: 900, use: { stems: 10 } },
      { id: 'tall-vase', label: 'Tall glass vase', size: '24 in vase', price: 1800, use: { stems: 15 } },
      { id: 'candle-ring', label: 'Candles and petal ring', size: '3 candles', price: 700, use: { stems: 5, roseKg: 0.15 } },
    ],
  },
  {
    key: 'photobooth',
    group: 'decor',
    label: 'Photo booth',
    icon: 'camera-outline',
    description: 'A styled corner for guest photos.',
    unit: 'booth',
    min: 1,
    max: 2,
    options: [
      { id: 'floral-frame', label: 'Floral frame and props', size: '8 x 8 ft', price: 12000, use: { stems: 100 } },
      { id: 'neon-wall', label: 'Neon sign on a flower wall', size: '8 x 8 ft', price: 22000, use: { stems: 180 } },
    ],
  },
  {
    key: 'petals',
    group: 'decor',
    label: 'Phoolon ki chadar and petals',
    icon: 'rose-outline',
    description: 'The bride’s floral canopy and a welcome shower of petals.',
    unit: 'set',
    min: 1,
    max: 20,
    events: ['nikah', 'baraat'],
    options: [
      { id: 'chadar', label: 'Phoolon ki chadar', size: 'Canopy with 4 poles', price: 6000, use: { stems: 60, garlands: 8 } },
      { id: 'shower', label: 'Petal shower baskets', size: 'per basket (1.5 kg)', price: 1200, use: { roseKg: 1, marigoldKg: 0.5 }, suggest: { per: 'guests', every: 60 } },
    ],
  },
];

// Price per stem (PKR). Out-of-season flowers are cold-stored or flown in.
const STEM_PRICE = {
  rose: 45, carnation: 55, tuberose: 30, marigold: 12, jasmine: 25, calendula: 18, 'sweet-pea': 50, gerbera: 60, daisy: 25,
  lily: 220, orchid: 350, cosmos: 25, dahlia: 90, lavender: 40, sunflower: 110, zinnia: 25, 'peace-lily': 250, anthurium: 200, tulip: 400,
};
const DEFAULT_STEM_PRICE = 50;
const OFF_SEASON_MARKUP = 1.35;
const ROSE_PETALS_PER_KG = 1200;
const MARIGOLD_PETALS_PER_KG = 400;
const GARLAND_PRICE = { marigold: 250, jasmine: 450, rose: 600 };

const eventById = (id) => EVENT_TYPES.find((e) => e.id === id);
const venueById = (id) => VENUE_TYPES.find((v) => v.id === id);
const themeById = (id) => THEMES.find((t) => t.id === id);
const elementByKey = (key) => ELEMENTS.find((e) => e.key === key);
// True when an element option can be used for this event type (some, like the Mehndi swing, are event-specific).
const optionFits = (option, eventId) => !option.events || option.events.includes(eventId);

module.exports = {
  EVENT_TYPES,
  VENUE_TYPES,
  THEMES,
  ELEMENTS,
  STEM_PRICE,
  DEFAULT_STEM_PRICE,
  OFF_SEASON_MARKUP,
  ROSE_PETALS_PER_KG,
  MARIGOLD_PETALS_PER_KG,
  GARLAND_PRICE,
  eventById,
  venueById,
  themeById,
  elementByKey,
  optionFits,
};
