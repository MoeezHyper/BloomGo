// Rule-based plant-care assistant built on the flower knowledge base.
// It detects which flower the user means (or remembers it from context) and
// what they want to know, then answers from the care guide for their city.
const { FLOWERS, flowerBySlug } = require('../data/flowers');
const { CITIES, ZONES, cityById } = require('../data/cities');
const { pkMonth } = require('../utils');
const { flowerCalendar, formatMonths, MONTH_NAMES, seasonFor } = require('./seasons');
const { recommend, growsIndoors, indoorTiming } = require('./recommender');
const { SERVICES, CHANGE_CUTOFF_MS } = require('./bookings');

// A trailing * means "prefix match" (fertili* -> fertiliser/fertilizer); other
// single words must match whole, so "pet" does not fire on "petunia".
const INTENTS = [
  { id: 'greeting', words: ['hi', 'hello', 'hey', 'salam', 'assalam*', 'aoa', 'good morning', 'good evening'] },
  { id: 'thanks', words: ['thanks', 'thank you', 'shukriya', 'great', 'awesome'] },
  { id: 'recommend', words: ['recommend*', 'suggest*', 'which flower', 'which plant', 'best plant*', 'good plant*', 'what should i plant', 'what should i grow', 'what to plant', 'what to grow', 'best flower*', 'good flower*', 'what can i grow', 'what can i plant', 'ideas'] },
  { id: 'pets', words: ['pet', 'pets', 'cat', 'cats', 'dog', 'dogs', 'toxic', 'poison*', 'safe for', 'child', 'children', 'kids'] },
  { id: 'season', words: ['when', 'kab', 'season*', 'month*', 'plant now', 'time to', 'mausam', 'bloom', 'blooms', 'blooming', 'flowering time', 'sow', 'sowing'] },
  { id: 'problem', words: ['yellow*', 'brown*', 'spot*', 'wilt*', 'droop*', 'dying', 'dies', 'dead', 'unhealthy', 'not growing', 'fall off', 'falling', 'rot', 'rotting', 'mildew', 'not flowering', 'no flower*', 'no bloom*', 'drop*', 'curl*', 'leggy', 'sick', 'problem*', 'issue*', 'disease*', 'fung*', 'white powder'] },
  { id: 'pests', words: ['pest*', 'bug*', 'insect*', 'aphid*', 'mealy*', 'mite*', 'whitefl*', 'keeda', 'ants', 'caterpillar*', 'thrips'] },
  { id: 'water', words: ['water*', 'pani', 'how often', 'thirsty', 'irrigat*'] },
  { id: 'light', words: ['sun', 'sunlight', 'sunny', 'light', 'shade', 'dhoop', 'window', 'bright'] },
  { id: 'soil', words: ['soil', 'mitti', 'potting', 'compost', 'repot*', 'pot mix', 'drainage'] },
  { id: 'feeding', words: ['fertili*', 'feed*', 'khad', 'nutrient*', 'npk', 'manure'] },
  { id: 'pruning', words: ['prun*', 'cut back', 'deadhead*', 'trim*', 'pinch*'] },
  { id: 'propagation', words: ['propagat*', 'cutting*', 'seed*', 'grow from', 'multiply'] },
  { id: 'precautions', words: ['precaution*', 'careful', 'avoid', 'warning*', 'danger*', 'mistake*'] },
  { id: 'overview', words: ['tell me about', 'about', 'info', 'what is', 'describe', 'care guide', 'how to grow', 'how to care'] },
];

const GENERAL_PROBLEMS = [
  { keys: ['yellow*'], title: 'Yellow leaves', text: 'Most often overwatering. Let the top 2–3 cm of soil dry before watering and make sure the pot drains. If only new leaves are yellow with green veins, it’s iron deficiency — use a feed with chelated iron. Old lower leaves yellowing slowly is normal.' },
  { keys: ['brown tip', 'brown edge', 'crispy'], title: 'Brown, crispy tips', text: 'Usually underwatering, dry AC air or salt build-up from tap water. Water deeply, flush pots monthly and mist indoor plants.' },
  { keys: ['rot', 'rotting', 'mushy', 'black stem'], title: 'Root or stem rot', text: 'Caused by soggy soil. Remove the plant, trim black/mushy roots, repot in fresh, gritty mix and water only when dry.' },
  { keys: ['mildew', 'white powder', 'powder*'], title: 'Powdery mildew', text: 'Spray 1 tbsp baking soda + a few drops of liquid soap in 1 L water, or neem oil, every 5–7 days. Water in the morning at soil level and improve airflow.' },
  { keys: ['aphid*'], title: 'Aphids', text: 'Blast them off with water, then spray soapy water (1 tsp soap/L) or neem oil every 3 days for two weeks.' },
  { keys: ['mealy*', 'white cotton'], title: 'Mealybugs', text: 'Dab clusters with cotton dipped in rubbing alcohol, then spray neem oil weekly. Check leaf joints and under leaves.' },
  { keys: ['mite*', 'webs', 'webbing'], title: 'Spider mites', text: 'Thrive in hot, dry air. Hose the undersides of leaves, raise humidity and spray neem oil every 4 days.' },
  { keys: ['whitefl*'], title: 'Whiteflies', text: 'Hang yellow sticky traps and spray neem oil on leaf undersides every 5 days.' },
  { keys: ['not flowering', 'no flower*', 'no bloom*', 'not blooming'], title: 'Not flowering', text: 'Common causes: too little sun, too much nitrogen fertiliser, or the wrong season. Move to a sunnier spot and switch to a potash/phosphorus-rich feed.' },
  { keys: ['fall off', 'falling', 'drop*'], title: 'Falling buds, flowers or leaves', text: 'Flowers fade and fall after a week or two, which is normal. Buds or leaves that fall early usually mean a sudden change: dry soil, soggy soil, strong heat or a recent move. Water evenly, keep the plant in one place and shade it on very hot afternoons.' },
  { keys: ['wilt*', 'droop*'], title: 'Wilting', text: 'Check the soil: dry means thirsty — water deeply. Wet but wilting means root rot — let it dry and check the roots. Midday wilting in heat that recovers by evening is normal.' },
  { keys: ['leggy', 'stretch*'], title: 'Leggy growth', text: 'The plant is reaching for light. Move it to a brighter spot and pinch stems back by a third to encourage bushier growth.' },
  { keys: ['spot*'], title: 'Leaf spots', text: 'Usually fungal. Remove spotted leaves, avoid wetting foliage and spray neem oil or a copper fungicide weekly.' },
  {
    keys: ['dying', 'dies', 'dead', 'sick', 'unhealthy', 'not growing'],
    title: 'Plant rescue checklist',
    text: '1. Push a finger 3 cm into the soil. Bone dry: water deeply. Soggy: stop watering and let it dry out.\n2. Slide it out of the pot. Healthy roots are white and firm; cut away brown, mushy ones and repot in fresh mix.\n3. Look under the leaves for insects and spray neem oil if you find any.\n4. Keep it in bright shade for a week, away from harsh sun and cold wind.\n5. Cut off dead stems, and don’t feed it until you see new growth.',
  },
];

const norm = (s) => ` ${s.toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9\s']/g, ' ').replace(/\s+/g, ' ')} `;
const has = (text, word) => {
  if (word.endsWith('*')) return new RegExp(`\\b${word.slice(0, -1)}`).test(text);
  if (word.includes(' ')) return text.includes(word);
  return new RegExp(`\\b${word}\\b`).test(text);
};
const hasAny = (text, words) => words.some((w) => has(text, w));

// "Yellow flowers" is a colour; "yellow leaves" and "my plant is turning yellow" are problems.
const SICK_COLOUR = /\b(lea(f|ves)|spots?|spotted|tips?|edges?|patch(es)?|stems?|turn(s|ed|ing)?|going|gone|became|becoming|why|patt[aey]*)\b|\bmy \w+( \w+)? (is|are|looks?)\b/;
const symptoms = (text) => (SICK_COLOUR.test(text) ? text : text.replace(/\b(yellow|brown)\w*/g, ' '));
const findProblem = (text) => {
  const t = symptoms(text);
  return GENERAL_PROBLEMS.find((g) => hasAny(t, g.keys));
};

// Places people name that we don't have a climate profile for, mapped to the closest one we do.
const PLACE_ALIASES = {
  hunza: 'gilgit', chitral: 'gilgit', 'nathia gali': 'murree', 'nathiagali': 'murree', ziarat: 'quetta',
  mingora: 'swat', pindi: 'rawalpindi', isb: 'islamabad', khi: 'karachi', lhr: 'lahore', mansehra: 'abbottabad', muzaffarabad: 'abbottabad',
  gujranwala: 'lahore', sargodha: 'faisalabad', sukkur: 'hyderabad', 'dera ghazi khan': 'multan', 'rahim yar khan': 'bahawalpur', mardan: 'peshawar',
};
const titleCase = (w) => w.replace(/\b[a-z]/g, (c) => c.toUpperCase());

// A city named in the question wins over the profile city ("when to sow pansy in Murree?").
function findCity(text) {
  for (const c of CITIES) if (has(text, c.name.toLowerCase())) return { city: c, asked: c.name };
  for (const [alias, id] of Object.entries(PLACE_ALIASES)) if (has(text, alias)) return { city: cityById(id), asked: titleCase(alias) };
  return null;
}

const MONTH_WORDS = MONTH_NAMES.map((m) => m.toLowerCase());
const MONTH_SHORT = ['jan', 'feb', 'mar', 'apr', null, 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// "in March", "during Oct", "next month". "May" only counts after a preposition ("may I…" is not a month).
function findMonth(text) {
  const now = pkMonth();
  if (has(text, 'next month')) return (now % 12) + 1;
  for (let i = 0; i < 12; i++) {
    const w = MONTH_WORDS[i];
    if (i === 4) {
      if (/\b(in|during|for|by|from|till|until|of|this|next) may\b/.test(text)) return 5;
      continue;
    }
    if (has(text, w) || (MONTH_SHORT[i] && has(text, MONTH_SHORT[i]))) return i + 1;
  }
  return null;
}

// "In summer", "monsoon flowers", "garmi mein". The months follow the city: spring starts later in the hills.
const SEASON_WORDS = {
  winter: ['winter*', 'sardi', 'sardiyon', 'sardion'],
  spring: ['spring', 'springtime', 'bahar'],
  summer: ['summer*', 'garmi', 'garmiyon', 'garmion'],
  monsoon: ['monsoon*', 'barsat', 'rainy season'],
  autumn: ['autumn', 'khizan', 'in fall', 'in the fall', 'this fall', 'during fall', 'fall season', 'fall flowers', 'for fall'],
};
const SEASON_PEAK = { winter: 1, spring: 3, summer: 6, monsoon: 7, autumn: 10 };
const HILL_PEAK = { winter: 1, spring: 4, summer: 7, monsoon: 7, autumn: 9 };
function findSeason(text, city) {
  const id = Object.keys(SEASON_WORDS).find((k) => hasAny(text, SEASON_WORDS[k]));
  if (!id) return null;
  let months = MONTH_NAMES.map((_, i) => i + 1).filter((m) => seasonFor(m, city.zone).id === id);
  if (!months.length) months = ZONES[city.zone].monsoon;
  const now = pkMonth();
  const peak = (city.zone === 'highland' ? HILL_PEAK : SEASON_PEAK)[id];
  return { id, name: id === 'monsoon' ? 'the monsoon' : id, months, month: months.includes(now) ? now : peak };
}

const SPACE_WORDS = { rooftop: ['rooftop*', 'roof', 'terrace', 'chhat'], balcony: ['balcon*'], lawn: ['lawn*', 'garden bed*', 'flower bed*', 'backyard', 'yard'] };
const findSpace = (text) => Object.keys(SPACE_WORDS).find((k) => SPACE_WORDS[k].some((w) => has(text, w))) || null;

const lastWord = (f) => f.name.split(' ').slice(-1)[0];
// "Jasmine" should find Arabian Jasmine, but "daisy" is ambiguous, so only use
// a flower's last name-word as an alias when no other flower shares it.
const ALIASES = new Map(FLOWERS.map((f) => [f.slug, FLOWERS.filter((o) => lastWord(o) === lastWord(f)).length === 1 ? lastWord(f) : null]));

// Every flower named in the text, in the order they appear. The longest name wins, so
// "peace lily" is not also read as "lily".
function findFlowers(text) {
  const hits = [];
  for (const f of FLOWERS) {
    const names = [f.name, f.localName, f.slug, f.scientificName.split(' ')[0], ALIASES.get(f.slug)].filter(Boolean).map((n) => norm(n).trim());
    for (const n of new Set(names)) {
      if (n.length < 3) continue;
      // Plurals too: roses, hibiscuses, lilies, daisies.
      const forms = [n, `${n}s`, `${n}es`, ...(n.endsWith('y') ? [`${n.slice(0, -1)}ies`] : [])];
      for (const form of forms) {
        for (let at = text.indexOf(` ${form} `); at >= 0; at = text.indexOf(` ${form} `, at + 1)) {
          hits.push({ flower: f, at, end: at + form.length + 1, len: form.length });
        }
      }
    }
  }
  const kept = [];
  for (const h of hits.sort((a, b) => b.len - a.len)) {
    if (!kept.some((k) => k.flower === h.flower || (h.at < k.end && k.at < h.end))) kept.push(h);
  }
  return kept.sort((a, b) => a.at - b.at).map((h) => h.flower);
}

function detectIntents(text) {
  const t = symptoms(text);
  let ids = INTENTS.filter((i) => hasAny(t, i.words)).map((i) => i.id);
  // "Which plants need little water?" is about choosing a plant, not about watering one.
  if (hasAny(text, TRAITS.find((x) => x.id === 'lowWater').words)) ids = ids.filter((i) => i !== 'water');
  // "When should I water it?" is about watering, not about the season.
  if (ids.some((i) => ['water', 'feeding', 'pruning'].includes(i)) && !hasAny(text, ['season*', 'month*', 'bloom*', 'sow*'])) ids = ids.filter((i) => i !== 'season');
  return ids;
}

// ---- Choosing flowers by what they are like ----
const COLOUR_WORDS = {
  red: ['red', 'crimson', 'lal', 'laal', 'surkh'], pink: ['pink', 'gulabi', 'magenta'], white: ['white', 'cream', 'safaid', 'safed'],
  yellow: ['yellow', 'golden', 'peela', 'peeli', 'peele'], purple: ['purple', 'violet', 'lilac', 'jamni'], orange: ['orange', 'narangi'],
  blue: ['blue', 'neela', 'neeli', 'neele'], peach: ['peach'],
};
const findColours = (text) => Object.keys(COLOUR_WORDS).filter((c) => hasAny(text, COLOUR_WORDS[c]));

// `adj` goes before "flowers" and `suffix` after it: "Fragrant, low-water flowers for a balcony".
// weak: only narrows another choice, because on its own the seasonal picks answer it better.
const TRAITS = [
  { id: 'fragrant', adj: 'fragrant', words: ['fragran*', 'scent*', 'perfum*', 'smell', 'smells', 'smelling', 'khushbu*', 'khushboo*'], test: (f) => f.fragrant },
  { id: 'easy', adj: 'easy', words: ['easy', 'easiest', 'beginner*', 'low maintenance', 'hard to kill', 'first time', 'asaan', 'asan', 'busy people', 'new gardener*', 'where do i start', 'get started', 'start a garden', 'start gardening'], test: (f) => f.difficulty === 'easy' },
  { id: 'lowWater', adj: 'low-water', words: ['little water', 'less water', 'low water', 'not much water', "n't need much water", 'not need much water', 'without much water', 'limited water', 'without water', 'save water', 'drought*', 'kam pani'], test: (f) => f.water === 'low' },
  { id: 'heat', adj: 'heat-loving', words: ['heat', 'hot weather', 'hot climate', 'hot sun'], test: (f) => f.temp[1] >= 33 },
  { id: 'climbing', adj: 'climbing', words: ['climber*', 'climbing', 'vine*', 'creeper*'], test: (f) => f.category === 'Climber' },
  { id: 'tall', adj: 'tall', words: ['tall', 'taller', 'tallest'], test: (f) => f.heightCm >= 120 },
  { id: 'small', adj: 'compact', words: ['compact', 'dwarf', 'small flower*', 'small plant*', 'short plant*'], test: (f) => f.heightCm <= 40 },
  { id: 'pollinators', suffix: 'for bees and butterflies', words: ['butterfl*', 'bee', 'bees', 'pollinat*', 'titli*'], test: (f) => f.pollinators },
  { id: 'bouquet', suffix: 'for bouquets and vases', words: ['bouquet*', 'cut flower*', 'vase*', 'guldasta'], test: (f) => f.uses.includes('bouquet') },
  { id: 'event', suffix: 'for weddings and events', words: ['wedding*', 'shaadi', 'shadi', 'mehndi*', 'mehendi', 'barat', 'baraat', 'walima', 'nikah', 'event*', 'garland*', 'gajra*', 'stage'], test: (f) => f.uses.includes('event') },
  { id: 'petSafe', adj: 'pet-safe', weak: true, words: INTENTS.find((i) => i.id === 'pets').words, test: (f) => !f.toxicToPets },
];
const findTraits = (text) => TRAITS.filter((t) => hasAny(text, t.words));

const PLANTING = /\b(plant|planting|sow|sowing|grow|growing|lagaye?n?|lagana)\b/;
const PLANT_WORDS = /\b(flowers?|plants?|blooms?|climbers?|vines?|shrubs?|ones|something|phool|poday?)\b/;
// Asking for flowers in general, so a remembered flower is not what they mean.
const PICK_ASK = /\b(which|what|best|good|suggest|recommend|any|some|show|list|other)\b.*\b(flowers?|plants?|climbers?|shrubs?)\b|\b(what|which) (else )?(can|should|do) (i|we) (plant|grow|sow)\b|\bwhat to (plant|grow|sow)\b|\b(flowers?|plants?) (for|that|with|in)\b/;

// Common plants people ask about that the library doesn't cover.
const OTHER_PLANTS = [
  'tomato', 'cactus', 'cacti', 'succulent', 'mint', 'pudina', 'basil', 'tulsi', 'coriander', 'dhania', 'chilli', 'chili', 'mirch', 'capsicum', 'money plant', 'aloe vera', 'aloe',
  'snake plant', 'spider plant', 'rubber plant', 'zz plant', 'jade plant', 'mango', 'lemon', 'guava', 'neem tree', 'onion', 'potato', 'spinach', 'cucumber', 'carrot', 'strawberry', 'curry leaf', 'okra', 'bhindi',
  'garlic', 'bamboo', 'fern', 'palm', 'ficus', 'bonsai', 'monstera', 'philodendron', 'lotus', 'hydrangea', 'peony', 'iris', 'daffodil', 'nargis', 'narcissus', 'azalea', 'camellia', 'gardenia', 'magnolia',
  'wisteria', 'oleander', 'african violet', 'crocus', 'hyacinth', 'aster', 'moringa', 'pomegranate', 'papaya', 'banana plant', 'grape', 'fig', 'vegetable', 'herb', 'fruit tree', 'grass',
];
const pluralOf = (n) => (n.endsWith('y') ? `${n.slice(0, -1)}ies` : /(s|x|sh|ch|o)$/.test(n) ? `${n}es` : `${n}s`);
function findOtherPlant(text) {
  // As the person wrote it: "tomatoes", "mint".
  return OTHER_PLANTS.flatMap((p) => [pluralOf(p), p]).find((p) => has(text, p)) || null;
}

const joinWords = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const SPACE_LABEL = { rooftop: 'on a rooftop', balcony: 'on a balcony', lawn: 'in lawn beds' };

// "Red flowers", "easy, fragrant flowers for a wedding in summer": the matching flowers,
// with the ones to enjoy or sow at that time first. growSpace: where the person gardens, for the months.
function flowersByTrait({ colours, traits, indoor, shade, space, growSpace, city, cityLabel, month, season, user }) {
  const nowMonth = pkMonth();
  const at = month || nowMonth;
  const months = season ? season.months : [at];
  const tests = [
    ...(colours.length ? [(f) => colours.some((c) => f.colors.includes(c))] : []),
    ...traits.map((t) => t.test),
    ...(indoor ? [growsIndoors] : []),
    ...(shade ? [(f) => f.sunlight !== 'full'] : []),
    ...(space ? [(f) => f.spaces.includes(space)] : []),
  ];
  const rank = (f) => {
    const inside = indoorTiming(f, growSpace);
    const cal = flowerCalendar(f, city, { indoor: inside });
    const blooming = months.some((m) => cal.bloom.includes(m));
    const sowing = months.some((m) => cal.sow.includes(m));
    // shade: 0 when the colour asked for is the one the flower is best known for (red for a rose).
    return { f, cal, inside, blooming, sowing, order: blooming ? 0 : sowing ? 1 : cal.bloom.length ? 2 : 3, shade: colours.length ? Math.min(...colours.map((c) => f.colors.indexOf(c)).filter((i) => i >= 0)) : 0 };
  };
  const EASE = { easy: 0, moderate: 1, expert: 2 };
  let found = FLOWERS.filter((f) => tests.every((t) => t(f))).map(rank);
  // Flowers that never bloom in this climate only appear when there is nothing better.
  if (found.some((x) => x.order < 3)) found = found.filter((x) => x.order < 3);
  if (month && found.some((x) => x.order < 2)) found = found.filter((x) => x.order < 2);
  found = found.sort((a, b) => a.order - b.order || a.shade - b.shade || EASE[a.f.difficulty] - EASE[b.f.difficulty]).slice(0, 6);

  const adjectives = [...traits.map((t) => t.adj).filter(Boolean), ...(indoor ? ['indoor'] : []), ...(colours.length ? [colours.join(' or ')] : [])];
  const suffixes = [...traits.map((t) => t.suffix).filter(Boolean), ...(shade ? ['for shade'] : []), ...(space ? [`to grow ${SPACE_LABEL[space]}`] : [])];
  const what = [adjectives.join(', '), 'flowers', suffixes.join(' and ')].filter(Boolean).join(' ');
  const when = season ? ` in ${season.name}` : month ? ` in ${MONTH_NAMES[at - 1]}` : '';
  if (!found.length) {
    return {
      reply: `I don’t have any ${what} in my library. Try asking for just one of those things, for example a colour, “fragrant flowers” or “easy flowers”.`,
      suggestions: ['Fragrant flowers', 'Easy flowers for beginners', 'What should I plant this month?'],
      context: {},
    };
  }
  const line = ({ f, cal, inside, blooming, sowing }) => {
    // Said per flower when the list mixes room plants with outdoor ones.
    const place = inside && !indoor ? ' indoors' : '';
    if (blooming) return month && at !== nowMonth ? `in flower${place}${when}, sow ${formatMonths(cal.sow)}` : `in flower${place} now${sowing ? ', and a good time to sow or plant' : ''}`;
    if (sowing) return `${month && at !== nowMonth ? `sow${when}` : 'sow or plant now'}, flowers${place} ${formatMonths(cal.bloom)}`;
    return cal.bloom.length ? `flowers${place} ${formatMonths(cal.bloom)}` : `rarely flowers in ${city.name}`;
  };
  const customer = !user || user.role === 'customer';
  const has = (id) => traits.some((t) => t.id === id);
  return {
    reply: `${capital(what)}${when}, with the timing for ${cityLabel}:\n\n${found.map((x) => `• ${x.f.name}: ${line(x)}`).join('\n')}`,
    flowers: found.map((x) => flowerCard(x.f)),
    links: [
      ...(customer && has('event') ? [{ label: 'Plan ceremony decor', href: '/decor' }] : []),
      ...(customer && has('bouquet') ? [{ label: 'Design a bouquet', href: '/gifts' }] : []),
    ],
    suggestions: [`How do I care for ${found[0].f.name}?`, 'What should I plant this month?'],
    context: {},
  };
}

// ---- The app's own services ----
const COST_WORDS = ['how much', 'cost*', 'price*', 'charge*', 'rate', 'rates', 'fee', 'fees', 'kitna', 'kitne', 'expensive'];
const WEDDING_WORDS = ['wedding*', 'shaadi', 'shadi', 'mehndi*', 'mehendi', 'barat', 'baraat', 'walima', 'nikah', 'ceremon*'];
function findService(message, named) {
  // "In order to grow", "in what order should I plant": not about buying.
  const text = message.replace(/\bin (what |which |this |that |any |the right |the correct |the same )?order\b/g, ' ');
  const buying = hasAny(text, ['order', 'ordering', 'buy', 'buying', 'purchase', 'send', 'sending', 'deliver*']);
  const gift = hasAny(text, ['bouquet*', 'gift*', 'greeting card*', 'guldasta', 'florist*']);
  const decor = /\bdecor(s|ate|ated|ating|ations?|ators?)?\b/.test(text);
  const booked = hasAny(text, ['booking*', 'visit*', 'appointment*', 'gardener*', 'order*', 'deliver*', 'request*', 'bouquet*', 'gift*', 'decorator*']);
  if (booked && (hasAny(text, ['cancel*', 'reschedul*', 'track', 'tracking', 'refund*', 'status', 'where is my', 'when will my', 'my booking*', 'my order*', 'my visit*']) || /\b(change|move|edit) (my|the|a) (booking|order|visit|delivery|appointment|request)\b/.test(text))) return 'manage';
  if (/\b(buy|buying|purchase|order|cost of|price of)\b/.test(text) && /\b(seeds?|bulbs?|seedlings?|saplings?|plants?|pots?|soil|compost|fertili[sz]er|tools?)\b/.test(text)) return 'shop';
  if (buying && (gift || named || hasAny(text, ['flower*', 'phool']))) return 'gifts';
  if (hasAny(text, ['last longer', 'stay fresh', 'keep fresh', 'fresh longer', 'fresh for longer']) || (/\b(bouquet|vase|cut flowers?)\b/.test(text) && hasAny(text, ['fresh', 'last', 'longer', 'care']))) return 'vase';
  if (PICK_ASK.test(text) && !hasAny(text, COST_WORDS)) return null;
  if (gift) return 'gifts';
  if (decor || (!named && hasAny(text, WEDDING_WORDS)) || (hasAny(text, ['plan', 'planning', 'arrange', 'organise', 'organize']) && hasAny(text, ['event*', 'party', 'birthday*', 'engagement']))) return 'decor';
  if (hasAny(text, ['new gardener*', 'beginner*'])) return null;
  if (hasAny(text, ['gardener*', 'mali', 'maali', 'garden service*', 'garden visit*', 'landscap*', 'mowing', 'mow'])) return 'garden';
  if (/\b(someone|somebody|anyone)\b.*\b(prune|trim|plant|water|garden|lawn|plants)\b/.test(text) || /\b(book|booking|hire)\b/.test(text)) return 'garden';
  return null;
}

// A plant question can mention a gardener, an order or a delivery ("my gardener said my rose is
// dying", "my roses were delivered yesterday, how do I care for them?"). It is about a service
// only when it asks for one.
const REPORTED = '(said|says|told|tells|thinks|suggest\\w*|recommend\\w*|advise\\w*|planted|pruned|trimmed|cut|watered|put|used|gave|moved|has|did|ne)';
const SERVICE_ASKS = [
  /\b(book|booking|bookings|hire|hiring|cancel\w*|reschedul\w*|track|tracking|refund\w*|status|where is my|cost of|price of)\b/,
  /(^|\b(i|we|you|to|please|and|can|could)) (order|buy|purchase|send|deliver)\b/,
  /(?<!\b(after|before|since)) (buying|ordering)\b/,
  /\bsending\b.* to (my|our|her|him|them|someone|a)\b/,
  /\b(get|have|want|need)\b.* delivered\b/,
  /\b(want|need|get|make|design|build) (a |an |some )?(\w+ )?(bouquets?|gifts?)\b/,
  /\bmy (visits?|appointments?)\b|\b(change|move|edit) (my|the|a) (order|delivery|request)\b/,
  /\bwhen (is|are|will|does|do) (my|the)\b.*\b(arriv\w*|come|comes|coming|deliver\w*)\b/,
  /\b(someone|somebody|anyone|garden (services?|visits?)|landscap\w*|mow|mowing)\b/,
  new RegExp(`(?<!\\b(my|our)) (gardeners?|mali|maali)\\b(?! ${REPORTED}\\b)`),
];
const asksForService = (text) => SERVICE_ASKS.some((re) => re.test(text));

const FROM_PRICE = Math.min(...SERVICES.map((x) => x.basePrice)).toLocaleString('en-US');
function serviceAnswer(id, text, user) {
  const role = user?.role || 'guest';
  const owner = role === 'customer' || role === 'guest';
  const signIn = role === 'guest' ? ' You’ll need to sign in with a home owner account first.' : '';
  const out = (reply, links = [], suggestions = ['What should I plant this month?', 'Easy flowers for beginners']) => ({ reply, links, suggestions, context: {} });
  const link = { garden: { label: role === 'gardener' ? 'Open my visits' : 'Open garden visits', href: '/services' }, decor: { label: role === 'decorator' ? 'Open decor requests' : 'Open ceremony decor', href: '/decor' }, gifts: { label: owner ? 'Open bouquets & gifts' : 'Open bouquet orders', href: '/gifts' } };

  if (id === 'garden') {
    if (role === 'gardener') return out('Home owners book the visits, and you handle them. New requests in your service areas and your upcoming visits are in Garden visits, where you can accept, start and complete each one.', [link.garden]);
    if (role === 'decorator') return out('Garden visits are booked by home owners and handled by gardeners, so they don’t appear in your account. Your own work is in Ceremony decor and Bouquet orders.', [link.decor, link.gifts]);
    if (role === 'admin') return out('Home owners book garden visits and gardeners carry them out. You can see every visit in Garden visits.', [link.garden]);
    return out(
      `You can book a gardener in Garden visits. Choose the job, for example pruning, seasonal planting or pest control, then your space, a day and a time. A gardener in your city confirms the visit.\n\nVisits start from Rs ${FROM_PRICE}, and you see the full estimate before you confirm.${signIn}`,
      [{ label: 'Book a gardener', href: '/services/book' }],
      ['Can I cancel my booking?', 'What should I plant this month?']
    );
  }
  if (id === 'decor') {
    if (role === 'decorator') return out('Home owners plan their event and send you the plan. Open Ceremony decor to see new requests, reply with your price and mark finished events.', [link.decor]);
    if (role === 'gardener') return out('Ceremony decor is planned by home owners and carried out by decorators, so it isn’t part of a gardener account. Your visits are in Garden visits.', [link.garden]);
    if (role === 'admin') return out('Home owners plan ceremony decor and send it to a decorator. You can see all plans and requests in Ceremony decor.', [link.decor]);
    return out(
      `Yes, Ceremony decor is made for that. Choose the event, such as a mehndi, wedding or birthday, then your colours, date and budget. You get themes with in-season flowers and a cost estimate, and you can send the plan to a decorator in your city.${signIn}`,
      [{ label: 'Plan ceremony decor', href: '/decor' }],
      ['Best flowers for a wedding', 'How do I order a bouquet?']
    );
  }
  if (id === 'gifts') {
    if (role === 'decorator') return out('Bouquet orders from home owners are in Bouquet orders. Open one to prepare it and send it out for delivery.', [link.gifts]);
    if (role === 'gardener') return out('Bouquets are ordered by home owners and prepared by florists, so they aren’t part of a gardener account. Your visits are in Garden visits.', [link.garden]);
    if (role === 'admin') return out('Home owners order bouquets and florists prepare them. You can see every order in Bouquets & gifts.', [link.gifts]);
    return out(
      `You can do that in Bouquets & gifts. Start from a ready-made bouquet or build your own with flowers, wrapping and a greeting card, then choose the delivery day. The price updates as you go.${signIn}`,
      [{ label: 'Design a bouquet', href: '/gifts' }],
      ['Best flowers for a bouquet', 'How do I keep cut flowers fresh?']
    );
  }
  if (id === 'manage') {
    if (!owner) return out('Open the visit, request or order from your home screen to see its status and what you can do next.', role === 'gardener' ? [link.garden] : role === 'decorator' ? [link.decor, link.gifts] : [link.garden, link.decor, link.gifts]);
    const about = {
      garden: `Garden visit: open it in Garden visits to see its status, change the time or cancel. A confirmed visit can be changed until ${CHANGE_CUTOFF_MS / 3600000} hours before it starts.`,
      gifts: 'Bouquet order: open it under your orders to follow it or change the delivery day. You can cancel until the florist starts preparing it.',
      decor: 'Decor request: open the plan in Ceremony decor to see the decorator’s reply or cancel the request.',
    };
    const links = { garden: link.garden, gifts: { label: 'Open my orders', href: '/gifts/orders' }, decor: link.decor };
    const kind = hasAny(text, ['bouquet*', 'gift*', 'order', 'orders', 'deliver*']) ? 'gifts' : hasAny(text, ['decor*', 'request*']) ? 'decor' : hasAny(text, ['visit*', 'gardener*', 'booking*', 'appointment*']) ? 'garden' : null;
    const kinds = kind ? [kind] : ['garden', 'gifts', 'decor'];
    return out(kinds.map((k) => about[k]).join('\n\n') + signIn, kinds.map((k) => links[k]));
  }
  if (id === 'shop') {
    return out(
      `This app doesn’t sell seeds, plants or pots. A local nursery is the best place for those: go in the sowing months shown in each care guide, and pick a bushy plant with buds and no spots.${owner ? '\n\nYou can book a gardener for seasonal planting, or order a fresh bouquet.' : ''}`,
      owner ? [{ label: 'Book a gardener', href: '/services/book' }, { label: 'Design a bouquet', href: '/gifts' }] : []
    );
  }
  return out(
    'To keep cut flowers fresh:\n• Cut 2 cm off the stems at an angle, and again every two days.\n• Remove leaves that would sit under water.\n• Change the water every day or two; a teaspoon of sugar and a few drops of vinegar help.\n• Keep the vase away from sun, heaters and ripe fruit.\n\nMost bouquets last 5 to 7 days this way.',
    [],
    ['Best flowers for a bouquet', 'What should I plant this month?']
  );
}

// Greetings, small talk and "what can you do?". Only used when the message is about nothing else.
function smallTalk(text, { user, city, flower }) {
  const context = flower ? { flowerSlug: flower.slug } : {};
  const firstName = user?.name?.split(' ')[0];
  const say = (reply, suggestions = suggestionsFor(null)) => ({ reply, suggestions, context });
  if (hasAny(text, ['what can you do', 'what do you do', 'how can you help', 'can you help', 'help me', 'who are you', 'what are you', 'your name', 'are you a robot', 'are you a bot', 'are you human', 'are you real', 'features', 'how does this work', 'how does this app work']) || /^ help( please)? $/.test(text)) {
    return say(
      'I’m Flora, your plant-care assistant. 🌿 You can ask me about:\n• Caring for a flower: water, sun, soil, pests and pruning\n• What to plant this month or in any season\n• Finding flowers by colour, scent, ease or space\n• Comparing two flowers\n• Booking a gardener, planning ceremony decor and ordering bouquets',
      ['What should I plant this month?', 'Fragrant flowers', 'Rose or jasmine?', 'How do I book a gardener?']
    );
  }
  if (hasAny(text, ['how are you', 'how r u', 'kaise ho', 'kaisi ho', 'kya haal', "what's up", 'whats up'])) return say('I’m doing well, thank you! 🌿 How is your garden today? Ask me about a plant, or what to grow this season.');
  if (hasAny(text, ['bye', 'goodbye', 'khuda hafiz', 'allah hafiz', 'good night', 'see you'])) return say('Khuda hafiz! 🌼 Come back any time your plants need a hand.');
  if (/\b(chat|talk|speak|question)\b/.test(text)) return say(`Of course! 🌸 Ask me about any flower, a plant problem, or what to grow in ${city.name} this season.`);
  if (hasAny(text, INTENTS.find((i) => i.id === 'greeting').words)) {
    return say(`Assalam-o-Alaikum${firstName ? `, ${firstName}` : ''}! 🌿 I’m your plant-care assistant. Ask me about watering, sunlight, pests, or what to plant this season in ${city.name}.`);
  }
  if (hasAny(text, INTENTS.find((i) => i.id === 'thanks').words)) return say('Happy gardening! 🌼 Ask me anything else whenever you need.', suggestionsFor(flower));
  if (/^ (ok|okay|yes|yeah|no|nice|cool|good|sure|hmm+|fine|haan|nahi|acha) $/.test(text)) return say(flower ? `What else would you like to know about ${flower.name}?` : 'What would you like to know? Name a flower, or pick a question below.', suggestionsFor(flower));
  return null;
}

const flowerCard = (f) => ({ slug: f.slug, name: f.name, localName: f.localName, image: f.image });

function suggestionsFor(f) {
  if (!f) return ['What should I plant this month?', 'Why are my leaves turning yellow?', 'How do I get rid of aphids?', 'Which flowers are safe for pets?'];
  return [`How often to water my ${f.name}?`, `When to plant ${f.name}?`, `Is ${f.name} safe for pets?`, `Common ${f.name} problems`];
}

// "In Quetta" or "Indoors in Quetta", when the months given are for a plant kept in a room.
const placeName = (city, inside) => (inside ? `Indoors in ${city.name}` : `In ${city.name}`);

function seasonLines(f, city, cal, month, inside) {
  const lines = [];
  if (!cal.bloom.length) {
    lines.push(`📅 ${f.name} doesn’t flower reliably in ${city.name}’s climate — it’s too ${Math.max(...city.temps) > f.temp[1] ? 'hot' : 'cold'} for most of the year.`);
    return lines;
  }
  lines.push(`📅 ${placeName(city, inside)}, ${f.name} flowers ${formatMonths(cal.bloom)}. Best time to sow or plant: ${formatMonths(cal.sow)}.`);
  if (month) {
    const m = MONTH_NAMES[month - 1];
    if (cal.sow.includes(month)) lines.push(`✅ ${m} is a good month to sow or plant it.`);
    else if (cal.bloom.includes(month)) lines.push(`🌸 In ${m} it should already be in flower — buy a nursery plant rather than sowing seed.`);
    else lines.push(`⏳ ${m} isn’t a sowing month for ${f.name} ${inside ? 'indoors ' : ''}in ${city.name}; wait for ${formatMonths(cal.sow)}.`);
  }
  return lines;
}

const SUN_TEXT = { full: 'full sun (6+ hours)', partial: 'partial sun (3–6 hours)', shade: 'bright shade' };
const DIFFICULTY_TEXT = { easy: 'easy', moderate: 'moderate', expert: 'needs experience' };

// Direct answers to simple facts: height, colours, difficulty, scent, where it grows, time to flower.
function factLines(f, text, { indoor, space, colours }) {
  const lines = [];
  const name = f.name;
  if (hasAny(text, ['how tall', 'how high', 'how big', 'how large', 'height', 'size', 'tall', 'grow to'])) {
    lines.push(`📏 ${name} grows to about ${f.heightCm >= 100 ? `${f.heightCm / 100} m` : `${f.heightCm} cm`} tall${f.heightCm > 150 ? ', so give it room or a support' : f.heightCm <= 40 ? ', small enough for most pots' : ''}.`);
  }
  if (hasAny(text, ['colour*', 'color*', 'rang']) || colours.length) {
    const missing = colours.filter((c) => !f.colors.includes(c));
    const lead = !colours.length ? '' : missing.length ? `Not in ${missing.join(' or ')}. ` : 'Yes. ';
    lines.push(`🎨 ${lead}${name} comes in ${joinWords(f.colors)}.`);
  }
  if (hasAny(text, ['easy', 'easiest', 'hard', 'difficult*', 'beginner*', 'simple'])) {
    lines.push({ easy: `👍 Yes, ${name} is easy to grow and good for beginners.`, moderate: `👌 ${name} is moderately easy. It rewards regular care, so it suits you once you have kept a few plants.`, expert: `🎓 ${name} is one of the harder ones. Start with something easier if you are new to gardening.` }[f.difficulty]);
  }
  if (hasAny(text, TRAITS.find((t) => t.id === 'fragrant').words)) lines.push(f.fragrant ? `🌺 Yes, ${name} is fragrant.` : `🌺 ${name} has little or no scent.`);
  if (hasAny(text, TRAITS.find((t) => t.id === 'pollinators').words)) lines.push(f.pollinators ? `🦋 Yes, bees and butterflies love ${name}.` : `🦋 ${name} doesn’t draw many bees or butterflies.`);
  if (hasAny(text, ['how long does it take', 'how long until', 'how long till', 'how long to', 'how long do', 'how long does', 'how many days', 'how many weeks', 'how many months'])) lines.push(`⏱️ ${name} usually flowers about ${f.lead} months after sowing or planting.`);
  if (indoor) {
    lines.push(
      f.indoor
        ? `🏠 Yes, ${name} grows well indoors in a bright room, out of direct sun.`
        : growsIndoors(f)
          ? `🏠 Yes, ${name} can grow indoors if you keep it by your sunniest window.`
          : `🏠 Not really. ${name} needs ${SUN_TEXT[f.sunlight]}, which a room rarely gives, so grow it ${f.spaces.includes('balcony') ? 'on a balcony' : f.spaces.includes('rooftop') ? 'on a rooftop' : 'outside in a bed'} instead.`
    );
  }
  if (space) {
    lines.push(
      f.spaces.includes(space)
        ? `🏡 Yes, ${name} grows well ${SPACE_LABEL[space]}. It needs ${SUN_TEXT[f.sunlight]}.`
        : `🏡 ${name} isn’t the best choice ${SPACE_LABEL[space]}. It does better ${f.spaces.map((x) => SPACE_LABEL[x] || 'indoors').join(' or ')}.`
    );
  }
  if (hasAny(text, ['pot', 'pots', 'container*', 'gamla', 'gamle'])) lines.push(f.potFriendly ? `🪴 Yes, ${name} grows well in a pot with drainage holes.` : `🪴 ${name} does better in the ground than in a pot.`);
  return lines;
}

// "Rose vs tulip": the facts that decide between them, one block per flower.
function compareFlowers(list, city, cityLabel, growSpace) {
  const calendar = (f) => flowerCalendar(f, city, { indoor: indoorTiming(f, growSpace) });
  const block = (f) => {
    const cal = calendar(f);
    return [
      `${f.name}${f.localName && f.localName !== f.name ? ` (${f.localName})` : ''}`,
      `• Sun: ${SUN_TEXT[f.sunlight]}`,
      `• Water: ${f.water}`,
      `• Growing it: ${DIFFICULTY_TEXT[f.difficulty]}`,
      `• Flowers ${indoorTiming(f, growSpace) ? 'indoors ' : ''}in ${city.name}: ${formatMonths(cal.bloom)}`,
      `• Height: about ${f.heightCm} cm`,
      `• Scent: ${f.fragrant ? 'fragrant' : 'little or none'}`,
      `• Pets: ${f.toxicToPets ? 'toxic, keep out of reach' : 'safe'}`,
    ].join('\n');
  };
  const EASE = { easy: 0, moderate: 1, expert: 2 };
  const [a, b] = [...list].sort((x, y) => EASE[x.difficulty] - EASE[y.difficulty]);
  const months = (f) => calendar(f).bloom.length;
  const [long, short] = [...list].sort((x, y) => months(y) - months(x));
  const verdict =
    EASE[a.difficulty] < EASE[b.difficulty]
      ? `${a.name} is the easier one to start with.`
      : months(long) > months(short)
        ? `They need about the same effort, but ${long.name} flowers for longer in ${city.name}.`
        : 'They need about the same effort, so choose the look you prefer.';
  return {
    reply: `${list.map((f) => f.name).join(' and ')} side by side in ${cityLabel}:\n\n${list.map(block).join('\n\n')}\n\n${verdict}`,
    flowers: list.map(flowerCard),
    suggestions: list.map((f) => `How do I care for ${f.name}?`),
    context: { flowerSlug: list[0].slug },
  };
}

function answerForFlower(f, intents, text, city, month, { season, growSpace, ...asked } = {}) {
  const name = f.name;
  const inside = indoorTiming(f, growSpace);
  const cal = flowerCalendar(f, city, { indoor: inside });
  const want = (id) => intents.includes(id);
  // "In winter": the winter month that matters most for this flower.
  if (season) month = season.months.find((m) => cal.sow.includes(m)) || season.months.find((m) => cal.bloom.includes(m)) || month;
  // A colour is only the question when nothing else is ("water red roses" is about watering).
  const lines = factLines(f, text, { ...asked, colours: intents.length ? [] : asked.colours });

  if (want('water')) lines.push(`💧 Watering ${name}: ${f.care.water}`);
  if (want('light') && !asked.indoor && !asked.space) lines.push(`☀️ Light: ${f.care.light}`);
  if (want('soil')) lines.push(`🪴 Soil: ${f.care.soil}`);
  if (want('feeding')) lines.push(`🌱 Feeding: ${f.care.feeding}`);
  if (want('pruning')) lines.push(`✂️ Pruning: ${f.care.pruning}`);
  if (want('propagation')) lines.push(`🌿 Propagation: ${f.care.propagation}`);
  if (want('season') || month) {
    lines.push(...seasonLines(f, city, cal, month, inside));
    cal.notes.forEach((n) => lines.push(`Note: ${n}`));
  }
  if (want('pets')) {
    lines.push(
      f.toxicToPets
        ? `⚠️ ${name} is toxic to pets. Keep it out of reach of cats, dogs and small children.`
        : `✅ ${name} is generally considered safe around pets — but discourage nibbling anyway.`
    );
  }
  if (want('precautions')) lines.push(`Precautions for ${name}:\n• ${f.precautions.join('\n• ')}`);
  if (want('problem') || want('pests')) {
    const matched = f.problems.filter((p) => p.issue.toLowerCase().split(/[\s()]+/).some((w) => w.length > 3 && text.includes(w.slice(0, 5))));
    const general = findProblem(text);
    if (matched.length) matched.forEach((p) => lines.push(`🩺 ${p.issue}: ${p.fix}`));
    else if (general) lines.push(general.title === 'Plant rescue checklist' ? `🩺 ${general.title} for ${name}:\n${general.text}` : `🩺 ${general.title} on ${name}: ${general.text}`);
    else lines.push(`Common ${name} problems:\n${f.problems.map((p) => `• ${p.issue} — ${p.fix}`).join('\n')}`);
  }
  if (!lines.length && /\b(care|caring|look after|how (do|to|can|should|do i|can i|should i) grow)\b/.test(text)) {
    lines.push(
      `🌸 Caring for ${name}`,
      `💧 Water: ${f.care.water}`,
      `☀️ Light: ${f.care.light}`,
      `🪴 Soil: ${f.care.soil}`,
      `🌱 Feeding: ${f.care.feeding}`,
      `✂️ Pruning: ${f.care.pruning}`,
      cal.bloom.length ? `📅 ${placeName(city, inside)} it flowers ${formatMonths(cal.bloom)}; sow or plant ${formatMonths(cal.sow)}.` : `📅 It doesn’t flower reliably in ${city.name}’s climate.`
    );
  }
  if (!lines.length) {
    lines.push(
      `🌸 ${name}${f.localName && f.localName !== f.name ? ` (${f.localName})` : ''} — ${f.tagline}`,
      `${f.description}`,
      `Quick care: ${f.sunlight === 'full' ? 'full sun' : f.sunlight === 'partial' ? 'partial sun' : 'bright shade'}, ${f.water} water, ${f.difficulty} to grow.`,
      cal.bloom.length ? `${placeName(city, inside)} it flowers ${formatMonths(cal.bloom)}; sow or plant ${formatMonths(cal.sow)}.` : `It doesn’t flower reliably in ${city.name}’s climate.`
    );
    cal.notes.forEach((n) => lines.push(`Note: ${n}`));
  }
  return lines.join('\n\n');
}

const PROTECT_TIPS = {
  heat: 'In the heat:\n• Water deeply at dawn, and pots again in the evening.\n• Cover the soil with 3–5 cm of mulch or dry leaves.\n• Put delicate plants under a green net from noon to 4 PM.\n• Don’t prune hard, repot or feed heavily until it cools down.',
  cold: 'In the cold:\n• Move pots indoors or against a warm wall at night.\n• Cover tender plants such as hibiscus, jasmine and bougainvillea with cloth or plastic on frosty nights, and uncover them in the morning.\n• Water before noon, and less often.\n• Stop feeding until spring, except plants that are in flower.',
  rain: 'In the rains:\n• Check that every pot drains, and empty the saucers.\n• Raise pots on bricks and tie up tall stems before storms.\n• Skip watering while the soil is wet.\n• Spray neem oil weekly, because fungus and insects spread fast in humid air.',
};
function protectTopic(text, season) {
  // "Flowers that survive heat" is about choosing, not protecting.
  if (/\b(which|what) (flowers?|plants?)\b|\b(flowers?|plants?) (that|which)\b/.test(text)) return null;
  if (!hasAny(text, ['protect*', 'save', 'survive', 'care', 'cover', 'look after', 'prepare', 'bachana', 'bachayen'])) return null;
  if (season?.id === 'summer' || hasAny(text, ['heat', 'heatwave', 'hot'])) return 'heat';
  if (season?.id === 'winter' || hasAny(text, ['frost', 'cold', 'snow', 'freez*'])) return 'cold';
  if (season?.id === 'monsoon' || hasAny(text, ['rain', 'rains', 'storm*'])) return 'rain';
  return null;
}

function answer({ message, context = {}, user }) {
  const text = norm(message || '');
  if (!text.trim()) return { reply: 'I can read English and Roman Urdu for now. Try “How often should I water roses?” or “gulab ko pani kab dena hai”.', suggestions: suggestionsFor(null), context: {} };
  const intents = detectIntents(text);
  // Named in this question > remembered from the last one > the profile city.
  const place = findCity(text);
  const cityId = place?.city.id || context.city || user?.garden?.city || user?.city || 'islamabad';
  const city = cityById(cityId) || cityById('islamabad');
  // "Hunza (closest climate on file: Gilgit)" so a mapped place is never silently swapped.
  const cityLabel = place && place.asked !== city.name ? `${place.asked} (closest climate on file: ${city.name})` : city.name;
  const namedMonth = findMonth(text);
  const season = namedMonth ? null : findSeason(text, city);
  const month = namedMonth || season?.month || null;
  const askedSpace = findSpace(text);
  const named = findFlowers(text);
  const mentioned = named[0] || null;
  const otherPlant = mentioned ? null : findOtherPlant(text);
  const colours = SICK_COLOUR.test(text) ? [] : findColours(text);
  const traits = findTraits(text);
  const refersBack = hasAny(text, ['it', 'its', "it's", 'this', 'that', 'them', 'they', 'more']);
  const remembered = context.flowerSlug ? flowerBySlug(context.flowerSlug) || null : null;
  const pickAsk = !mentioned && PICK_ASK.test(text);
  const flower = mentioned || (pickAsk || otherPlant ? null : remembered);
  const words = text.trim().split(' ').length;

  // "for shade" / "indoor" narrow the picks, so a shady corner is never sent sun lovers.
  const indoorAsk = hasAny(text, ['indoor*', 'inside', 'room', 'bedroom', 'office', 'house plant*', 'houseplant*']);
  const shadeAsk = !indoorAsk && hasAny(text, ['shade', 'shady', 'low light', 'less sun', 'no sun', 'without sun']);
  const careAsk = intents.some((i) => ['problem', 'pests', 'water', 'soil', 'feeding', 'pruning', 'propagation', 'precautions'].includes(i));
  const outdoorAsk = !indoorAsk && hasAny(text, ['outdoor*', 'outside']);
  // Where the plant will live: named in this question, or else the saved garden. It decides the months.
  const growSpace = indoorAsk ? 'indoor' : askedSpace || (outdoorAsk ? null : user?.garden?.spaceType);
  const about = { indoor: indoorAsk, space: askedSpace, growSpace, colours };

  const howToCare = careAsk || /\b(care (for|of)|look after|(i|we|to) (plant|sow|grow|keep))\b/.test(text);
  const growing = !!month || intents.includes('season') || intents.includes('light');
  const occasion = /\b(bouquets?|gifts?|delivery|decor\w*)\b/.test(text);
  const plantAsk = (howToCare || (growing && !occasion && (mentioned || (remembered && refersBack)))) && !asksForService(text);
  const service = findService(text, !!mentioned);
  if (service && (!plantAsk || service === 'vase')) return serviceAnswer(service, text, user);

  const chatOnly = !mentioned && !otherPlant && !careAsk && !month && !traits.length && !colours.length && !pickAsk && words <= 9 && !intents.some((i) => ['recommend', 'season', 'pets', 'light'].includes(i));
  const talk = chatOnly && smallTalk(text, { user, city, flower: remembered });
  if (talk) return talk;

  // Two flowers: a comparison, unless they asked one care question about both.
  const comparing = hasAny(text, ['vs', 'versus', 'compare*', 'comparison', 'difference*', 'better', 'easier']) || (!careAsk && has(text, 'or'));
  const pair = named.length > 1 ? named.slice(0, 2) : comparing && mentioned && remembered && remembered !== mentioned && refersBack ? [remembered, mentioned] : null;
  if (pair) {
    if (comparing || !intents.length) return compareFlowers(pair, city, cityLabel, growSpace);
    return {
      reply: pair.map((f) => answerForFlower(f, intents, text, city, month, { ...about, season })).join('\n\n'),
      flowers: pair.map(flowerCard),
      suggestions: [`Compare ${pair[0].name} and ${pair[1].name}`, ...suggestionsFor(pair[0])],
      context: { flowerSlug: pair[0].slug },
    };
  }

  const GENERIC = {
    water: 'Most flowering plants like to dry slightly between waterings. Push a finger 2–3 cm into the soil — water only if it feels dry. Water early in the morning, at the base, not on the leaves.',
    light: 'Flowering plants generally need 6+ hours of direct sun. Shade-tolerant bloomers include begonia, peace lily, anthurium and orchids.',
    soil: 'A good all-round mix: 40% garden soil, 30% compost, 20% coco-peat and 10% sand or perlite for drainage.',
    feeding: 'Feed every 2–3 weeks while plants are flowering. Use a balanced feed for leaves and a potash-rich feed (like banana-peel tea) for flowers.',
    pruning: 'Deadhead faded flowers weekly to keep plants blooming, and prune shrubs at the end of their flowering season.',
    pests: 'Neem oil (5 ml + 2 ml liquid soap per litre of water) sprayed every 5–7 days controls most common pests: aphids, mealybugs, whiteflies and mites.',
    propagation: 'Sow seeds in a light mix at about twice their own depth, keep them moist and warm, and move seedlings to pots at 4–5 leaves. For cuttings, take a 10–15 cm healthy stem, remove the lower leaves and keep it in damp sand in the shade for 3–4 weeks.',
    precautions: 'The usual mistakes: watering too often, pots without drainage, too little sun, and feeding a plant that is stressed. Fix those four and most flowers do well.',
  };
  const genericTip = intents.map((i) => GENERIC[i]).find(Boolean);

  if (otherPlant) {
    const general = findProblem(text);
    const tip = general ? `${general.title}: ${general.text}` : genericTip;
    return {
      reply: `I don’t have a care guide for ${otherPlant} yet. My library covers ${FLOWERS.length} flowering plants.${tip ? `\n\nThis usually helps with most plants:\n${tip}` : ' I can still help with general questions about watering, soil and pests, or suggest a flower to grow.'}`,
      suggestions: ['What should I plant this month?', 'Easy flowers for beginners', ...(tip ? [] : ['How often should I water plants?'])],
      context: {},
    };
  }

  const protect = !mentioned && protectTopic(text, season);
  if (protect) return { reply: PROTECT_TIPS[protect], suggestions: suggestionsFor(null), context: { flowerSlug: remembered?.slug } };

  // Flowers chosen by colour, scent, ease and so on.
  const strong = colours.length > 0 || traits.some((t) => !t.weak);
  const aboutFlower = flower && refersBack && !pickAsk;
  if (!mentioned && strong && !careAsk && !aboutFlower && (PLANT_WORDS.test(text) || words <= 3 || hasAny(text, ['where do i start', 'get started', 'new gardener*', 'start a garden', 'start gardening']))) {
    return flowersByTrait({ colours, traits, indoor: indoorAsk, shade: shadeAsk, space: askedSpace, growSpace, city, cityLabel, month, season, user });
  }

  // "Which flowers are safe for pets?" and its opposite.
  const petAsk = !flower && !careAsk && intents.includes('pets') && !PLANTING.test(text);
  if (petAsk && hasAny(text, ['toxic', 'poison*']) && !hasAny(text, ['safe', 'non toxic', 'not toxic'])) {
    const toxic = FLOWERS.filter((f) => f.toxicToPets);
    return {
      reply: `These flowers are toxic to pets, so keep them out of reach:\n• ${toxic.map((f) => f.name).join('\n• ')}\n\nLilies are the most dangerous for cats. If a pet eats any of these, call a vet straight away.`,
      flowers: toxic.slice(0, 4).map(flowerCard),
      suggestions: ['Which flowers are safe for pets?', 'What should I plant this month?'],
      context: {},
    };
  }
  if (petAsk) {
    const out = flowersByTrait({ colours, traits: traits.some((t) => t.id === 'petSafe') ? traits : [...traits, TRAITS.find((t) => t.id === 'petSafe')], indoor: indoorAsk, shade: shadeAsk, space: askedSpace, growSpace, city, cityLabel, month, season, user });
    return { ...out, reply: `${out.reply}\n\nAvoid lilies (very dangerous for cats), chrysanthemum, periwinkle, sweet pea and plumeria if you have pets.` };
  }

  const rareColour = text.match(/\b(black|green|gr[ae]y|silver|brown) (flowers?|blooms?|roses?|phool)\b/);
  if (rareColour && !careAsk) {
    const out = flowersByTrait({ colours: ['purple'], traits: [], growSpace, city, cityLabel, user });
    return { ...out, reply: `I don’t have any ${rareColour[1]} flowers in my library. Purple is the closest for a dark, dramatic look.\n\n${out.reply}` };
  }

  // "Indoor plants?" alone is a request for picks; "indoor plant leaves are yellow" is not.
  const plantWord = hasAny(text, ['plant*', 'grow*', 'sow*', 'flower*', 'bloom*', 'houseplant*', 'phool', 'poda*', 'lagay*', 'lagana']);
  const placeAsk = !flower && !careAsk && (indoorAsk || shadeAsk) && plantWord;
  const planAsk = !flower && !careAsk && (place || month || askedSpace) && (plantWord || words <= 3);
  if (!mentioned && (intents.includes('recommend') || placeAsk || planAsk || (intents.includes('season') && !flower))) {
    const nowMonth = pkMonth();
    const recMonth = month || nowMonth;
    let garden = user?.garden;
    if (indoorAsk || askedSpace) garden = { ...(garden || {}), spaceType: growSpace };
    else if (outdoorAsk && garden?.spaceType === 'indoor') garden = { ...garden, spaceType: 'balcony' };
    const indoors = garden?.spaceType === 'indoor';
    if (shadeAsk) garden = { ...(garden || {}), sunlight: 'shade' };
    const rec = recommend({ city, month: recMonth, garden });
    const petSafe = intents.includes('pets');
    const ok = (r) => {
      const f = flowerBySlug(r.slug);
      return (!petSafe || !f.toxicToPets) && (!indoorAsk || growsIndoors(f)) && (!shadeAsk || f.sunlight !== 'full');
    };
    const blooming = rec.blooming.filter(ok);
    const sowNow = rec.sowNow.filter(ok);
    // "What blooms in summer?" wants flowers; "what should I plant?" wants what to sow first.
    const bloomAsk = !PLANTING.test(text) && (/\b(blooms?|blooming|in flower|flowering|in season)\b/.test(text) || (!!month && recMonth !== nowMonth));
    // A flower can be in both lists (sown in a month it also flowers), but is named once. Someone
    // planting hears that it can be sown, not that they should buy it grown.
    const once = (picks) => picks.filter((r, i) => picks.findIndex((x) => x.slug === r.slug) === i);
    const grown = blooming.filter((r) => !sowNow.some((s) => s.slug === r.slug));
    let list = bloomAsk ? blooming.slice(0, 5) : [...sowNow.slice(0, 2), ...grown.slice(0, 2)];
    if (list.length < 4) list = once([...list, ...(bloomAsk ? blooming : grown), ...sowNow, ...rec.comingSoon.filter(ok)]).slice(0, 4);
    const inMonth = `in ${rec.monthName}`;
    const line = (r) => {
      const tip =
        r.status === 'sow'
          ? r.reasons[0]
          : r.status === 'soon'
            ? `${r.reasons[0]}, so buy a young plant`
            : bloomAsk
              ? `Flowers ${r.bloomWindow}${indoorAsk ? '' : `, sow ${r.sowWindow}`}`
              : indoorAsk
                ? r.reasons[1] || r.reasons[0]
                : `In flower ${recMonth === nowMonth ? 'now' : inMonth}, so buy a grown plant from a nursery`;
      return `• ${r.name}${user?.garden ? ` (${r.match}% match)` : ''}: ${tip}`;
    };
    const where = indoors ? ' indoors' : askedSpace ? ` ${SPACE_LABEL[askedSpace]}` : '';
    const shade = shadeAsk ? ' in the shade' : '';
    const when = season
      ? `in ${season.name} (${rec.monthName}, avg ${rec.avgTemp}°C)`
      : recMonth === nowMonth
        ? `this ${rec.season.label.toLowerCase()} (${rec.monthName}, avg ${rec.avgTemp}°C)`
        : `in ${rec.monthName} (${rec.season.label.toLowerCase()}, avg ${rec.avgTemp}°C)`;
    // Hill winters: outdoor beds rest, so say so and point to when sowing restarts.
    const frozen = !indoors && rec.avgTemp < 8;
    if (frozen) {
      const warmFrom = [1, 2, 3, 4, 5, 6].map((k) => ((recMonth - 1 + k) % 12) + 1).find((m) => city.temps[m - 1] >= 10);
      const indoor = recommend({ city, month: recMonth, garden: { ...(user?.garden || {}), spaceType: 'indoor' } })
        .blooming.filter((r) => !petSafe || !flowerBySlug(r.slug).toxicToPets)
        .slice(0, 3);
      return {
        reply:
          `${rec.monthName} in ${cityLabel} averages ${rec.avgTemp}°C — too cold to sow outdoors, so beds rest and pots need frost cover.` +
          (warmFrom ? ` Outdoor sowing starts again around ${MONTH_NAMES[warmFrom - 1]}.` : '') +
          (indoor.length ? `\n\nIndoors you can still enjoy:\n${indoor.map((r) => `• ${r.name}: ${flowerBySlug(r.slug).tagline}`).join('\n')}` : ''),
        flowers: indoor.map((r) => flowerCard(flowerBySlug(r.slug))),
        suggestions: [...indoor.slice(0, 1).map((r) => `How do I care for ${r.name}?`), warmFrom ? `What to plant in ${city.name} in ${MONTH_NAMES[warmFrom - 1]}?` : 'Best indoor plants'],
        context: { city: place ? city.id : undefined },
      };
    }
    if (!list.length) {
      return {
        reply: `${rec.monthName} is a quiet month for flowers in ${cityLabel} (avg ${rec.avgTemp}°C) — most beds rest. Plan ahead: check the seasonal guide for what to sow once it warms up.`,
        suggestions: ['What should I plant next month?', 'Which flowers are safe for pets?'],
        context: { city: place ? city.id : undefined },
      };
    }
    return {
      reply:
        `${bloomAsk ? 'These flower' : 'Here’s what I’d grow'}${where}${shade} in ${cityLabel} ${when}${petSafe ? ', all pet-friendly' : ''}:\n\n` +
        list.map(line).join('\n') +
        // Only home owners have a garden profile to fill in; guests and pros don't.
        (user && user.role === 'customer' && !user.garden ? '\n\nTip: complete your garden profile for personalised picks.' : ''),
      flowers: list.map((r) => flowerCard(flowerBySlug(r.slug))),
      suggestions: list.slice(0, 2).map((r) => `How do I care for ${r.name}?`).concat([recMonth === nowMonth ? 'What should I plant next month?' : 'What should I plant this month?']),
      context: { city: place ? city.id : undefined },
    };
  }

  // "What about in Murree?" after a flower question: its calendar for that city. The same goes
  // for "can I grow roses in Karachi?".
  const facts = flower ? factLines(flower, text, about) : [];
  if (flower && (place || month) && !facts.length && intents.every((i) => i === 'overview' && !mentioned)) intents.splice(0, intents.length, 'season');
  // Remembered flower but nothing recognisable asked: don't guess an answer. A bare "what is…"
  // only refers back to it with a pronoun ("tell me more about it"), so "what is the capital of
  // France?" isn't answered with a care guide.
  const onlyOverview = intents.length > 0 && intents.every((i) => i === 'overview');
  if (flower && !mentioned && !facts.length && (intents.length === 0 || (onlyOverview && !refersBack)) && !findProblem(text)) {
    return {
      reply: `I didn’t quite catch that. 🌱 Are you still asking about ${flower.name}? Try one of the questions below, or name another plant.`,
      suggestions: suggestionsFor(flower),
      context: { flowerSlug: flower.slug },
    };
  }

  if (flower) {
    const body = answerForFlower(flower, intents, text, city, month, { ...about, season });
    return {
      reply: place && place.asked !== city.name ? `${body}\n\n(${place.asked} isn’t in my climate list yet, so I used ${city.name}, the closest match.)` : body,
      flowers: mentioned ? [flowerCard(flower)] : [],
      suggestions: suggestionsFor(flower),
      context: { flowerSlug: flower.slug },
    };
  }

  const general = findProblem(text);
  if (general) {
    return {
      reply: `🩺 ${general.title}\n\n${general.text}\n\nTell me which plant it is for more specific advice.`,
      suggestions: suggestionsFor(null),
      context: {},
    };
  }

  if (genericTip) return { reply: `${genericTip}\n\nWhich plant are you growing? I can be more specific.`, suggestions: suggestionsFor(null), context: {} };

  if (/\b(plant|flower|grow|garden|seed|leaf|leave|bloom|soil|phool|poda)\w*\b/.test(text)) {
    return {
      reply: 'I’m not sure I understood that one. 🌱 Try naming a flower, for example “How do I care for petunia?”, or tell me what you see on the plant.',
      suggestions: suggestionsFor(null),
      context: {},
    };
  }
  return {
    reply: 'I’m Flora, your plant-care assistant, so I can only help with flowers, gardening and the services in this app. 🌱 Try “How often should I water roses?” or “What should I plant this month?”',
    suggestions: suggestionsFor(null),
    context: {},
  };
}

// What a question is about, so a suggestion that would just repeat it can be dropped
// ("How often should I water roses?" vs the chip "How often to water my Rose?").
function topic(message, flowerSlug) {
  const text = norm(message);
  const f = findFlowers(text)[0]?.slug || flowerSlug || '';
  const intents = detectIntents(text).filter((i) => !['greeting', 'thanks'].includes(i));
  const problem = findProblem(text)?.title || '';
  if (!intents.length && !problem) return null;
  return `${f}|${intents.sort().join(',')}|${problem}|${findMonth(text) || ''}`;
}

function reply(args) {
  const out = answer(args);
  // Never offer the question that was just asked as the next suggestion.
  const asked = norm(args.message || '').trim();
  const askedTopic = topic(args.message || '', args.context?.flowerSlug);
  if (out.suggestions) out.suggestions = out.suggestions.filter((s) => norm(s).trim() !== asked && (!askedTopic || topic(s) !== askedTopic));
  // A city named in this question carries into the next one ("…in Murree?" then "and roses?").
  if (out.context && !out.context.city) {
    const named = findCity(norm(args.message || ''));
    // …and stays until another city is named or a new chat starts.
    out.context.city = named?.city.id || cityById(args.context?.city)?.id;
  }
  if (out.context && !out.context.city) delete out.context.city;
  return out;
}

module.exports = { reply };
