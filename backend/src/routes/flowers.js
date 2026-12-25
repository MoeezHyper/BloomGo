const express = require('express');
const User = require('../models/User');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { FLOWERS, flowerBySlug } = require('../data/flowers');
const { cityById } = require('../data/cities');
const { flowerCalendar, formatMonths, MONTHS } = require('../services/seasons');
const { indoorTiming } = require('../services/recommender');
const { pkMonth } = require('../utils');

const router = express.Router();

const summary = (f) => ({
  slug: f.slug,
  name: f.name,
  localName: f.localName,
  scientificName: f.scientificName,
  category: f.category,
  colors: f.colors,
  image: f.image,
  tagline: f.tagline,
  difficulty: f.difficulty,
  sunlight: f.sunlight,
  water: f.water,
  fragrant: f.fragrant,
  toxicToPets: f.toxicToPets,
  spaces: f.spaces,
});

const SPACES = ['indoor', 'balcony', 'rooftop', 'lawn'];
// The months follow the person's own garden: an indoor one goes by room temperatures.
const userCalendar = (req, f, city, space = req.user?.garden?.spaceType) => flowerCalendar(f, city, { indoor: indoorTiming(f, space) });

const userCity = (req) => cityById(req.query.city) || cityById(req.user?.garden?.city) || cityById(req.user?.city) || cityById('islamabad');

router.get('/meta/filters', (_req, res) => {
  const uniq = (arr) => [...new Set(arr)];
  res.json({
    categories: uniq(FLOWERS.map((f) => f.category)),
    colors: uniq(FLOWERS.flatMap((f) => f.colors)),
    sunlight: ['full', 'partial', 'shade'],
    difficulty: ['easy', 'moderate', 'expert'],
    spaces: SPACES,
  });
});

const DIFFICULTY_ORDER = { easy: 0, moderate: 1, expert: 2 };

// ---- Search ----
const flat = (s) => String(s || '').toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
// The word as typed plus its singular: roses -> rose, lilies -> lily, hibiscuses -> hibiscus.
const wordForms = (w) => {
  if (w.length < 4) return [w];
  if (w.endsWith('ies')) return [w, `${w.slice(0, -3)}y`];
  if (/(us|x|z|ch|sh)es$/.test(w)) return [w, w.slice(0, -2)];
  return w.endsWith('s') ? [w, w.slice(0, -1)] : [w];
};
const FILLER = new Set(['flower', 'flowers', 'plant', 'plants', 'for', 'the', 'a', 'an', 'and', 'with', 'in', 'of', 'to', 'that', 'are']);
// Traits people search for by word, next to the names, colours and category.
const traitWords = (f) =>
  [
    f.fragrant && 'fragrant fragrance scented smell perfume',
    f.toxicToPets ? 'toxic' : 'pet safe friendly',
    f.difficulty === 'easy' ? 'easy beginner' : f.difficulty,
    f.water === 'low' && 'low water drought',
    f.pollinators && 'butterfly butterflies bee pollinator',
    f.uses.includes('bouquet') && 'bouquet vase cut',
    f.uses.includes('event') && 'wedding event mehndi',
    f.sunlight === 'full' ? 'sun sunny' : f.sunlight === 'shade' ? 'shade shady' : 'partial shade',
    f.indoor ? 'houseplant' : 'outdoor',
    f.potFriendly && 'pot',
    ...f.spaces,
  ]
    .filter(Boolean)
    .join(' ');
const SEARCH = new Map(
  FLOWERS.map((f) => [f.slug, { names: [f.name, f.localName].filter(Boolean).map(flat), rest: flat([f.scientificName, f.tagline, f.category, ...f.colors, traitWords(f)].join(' ')) }])
);

// How well a flower matches (0 is best, -1 no match). "rose" shows Rose first, then names containing
// it, then other fields. With several words ("red rose") every word has to match something.
function searchRank(f, term) {
  const { names, rest } = SEARCH.get(f.slug);
  const forms = wordForms(term);
  if (names.some((s) => forms.includes(s))) return 0;
  if (names.some((s) => forms.some((t) => s.startsWith(t)))) return 1;
  if (names.some((s) => forms.some((t) => s.includes(t)))) return 2;
  const all = term.split(' ');
  const words = all.filter((w) => !FILLER.has(w));
  const starts = (text, w) => wordForms(w).some((t) => ` ${text}`.includes(` ${t}`));
  const inName = (words.length ? words : all).map((w) => names.some((s) => starts(s, w)));
  if (!(words.length ? words : all).every((w, i) => inName[i] || starts(rest, w))) return words.length ? -1 : 4;
  return inName.some(Boolean) ? 3 : 4;
}

// Search + filters: q, category, color, sunlight, difficulty, space, use, outdoor, petSafe, fragrant, inSeason
// sort: name (A-Z) | easy (easiest first) | season (in bloom now first). Default: best match / library order.
router.get('/', optionalAuth, (req, res) => {
  const { q, category, color, sunlight, difficulty, space, use, outdoor, petSafe, fragrant, inSeason, sort } = req.query;
  const term = flat(q);
  const city = userCity(req);
  const month = pkMonth();
  let list = FLOWERS;
  if (term) {
    list = list
      .map((f) => [f, searchRank(f, term)])
      .filter(([, r]) => r >= 0)
      .sort((a, b) => a[1] - b[1])
      .map(([f]) => f);
  }
  if (category) list = list.filter((f) => f.category === category);
  if (color) list = list.filter((f) => f.colors.includes(color));
  if (sunlight) list = list.filter((f) => f.sunlight === sunlight);
  if (difficulty) list = list.filter((f) => f.difficulty === difficulty);
  if (space) list = list.filter((f) => f.spaces.includes(space));
  if (use) list = list.filter((f) => f.uses.includes(use));
  if (outdoor === 'true') list = list.filter((f) => !f.indoor);
  if (petSafe === 'true') list = list.filter((f) => !f.toxicToPets);
  if (fragrant === 'true') list = list.filter((f) => f.fragrant);

  const favs = new Set(req.user?.favorites || []);
  let flowers = list.map((f) => ({
    ...summary(f),
    inSeason: userCalendar(req, f, city).bloom.includes(month),
    isFavorite: favs.has(f.slug),
  }));
  if (inSeason === 'true') flowers = flowers.filter((f) => f.inSeason);
  // Array.prototype.sort is stable, so ties keep the best-match / library order.
  if (sort === 'name') flowers = [...flowers].sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === 'easy') flowers = [...flowers].sort((a, b) => (DIFFICULTY_ORDER[a.difficulty] ?? 9) - (DIFFICULTY_ORDER[b.difficulty] ?? 9));
  else if (sort === 'season') flowers = [...flowers].sort((a, b) => Number(b.inSeason) - Number(a.inSeason));
  res.json({ city: { id: city.id, name: city.name }, total: flowers.length, flowers });
});

router.get('/favorites/list', requireAuth, (req, res) => {
  const city = userCity(req);
  const month = pkMonth();
  const flowers = req.user.favorites
    .map(flowerBySlug)
    .filter(Boolean)
    .map((f) => ({ ...summary(f), inSeason: userCalendar(req, f, city).bloom.includes(month), isFavorite: true }));
  res.json({ flowers });
});

router.post('/:slug/favorite', requireAuth, async (req, res) => {
  const f = flowerBySlug(req.params.slug);
  if (!f) return res.status(404).json({ error: 'Flower not found.' });
  const isFavorite = !req.user.favorites.includes(f.slug);
  // Atomic, so quick double taps can't lose an update.
  const u = await User.findByIdAndUpdate(req.user._id, isFavorite ? { $addToSet: { favorites: f.slug } } : { $pull: { favorites: f.slug } }, {
    returnDocument: 'after',
    projection: { favorites: 1 },
  });
  res.json({ isFavorite, favorites: [...u.favorites] });
});

router.get('/:slug', optionalAuth, (req, res) => {
  const f = flowerBySlug(req.params.slug);
  if (!f) return res.status(404).json({ error: 'Flower not found.' });
  const city = userCity(req);
  // ?space= is the space chosen in the seasonal guide; without it the saved garden decides.
  const space = SPACES.includes(req.query.space) ? req.query.space : req.user?.garden?.spaceType;
  const cal = userCalendar(req, f, city, space);
  const month = pkMonth();
  // Closest matches first: same category, then the most shared colours. inSeason keeps the
  // cards' badges the same as in the library grid.
  const score = (o) => (o.category === f.category ? 10 : 0) + o.colors.filter((c) => f.colors.includes(c)).length;
  const related = FLOWERS.filter((o) => o.slug !== f.slug && score(o) > 0)
    .map((o) => [o, score(o)])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([o]) => ({ ...summary(o), inSeason: userCalendar(req, o, city).bloom.includes(month) }));
  res.json({
    flower: {
      ...f,
      isFavorite: !!req.user?.favorites.includes(f.slug),
      local: {
        city: { id: city.id, name: city.name },
        indoor: indoorTiming(f, space),
        bloomMonths: cal.bloom,
        sowMonths: cal.sow,
        bloomWindow: formatMonths(cal.bloom),
        sowWindow: formatMonths(cal.sow),
        inSeason: cal.bloom.includes(month),
        notes: cal.notes,
      },
    },
    months: MONTHS,
    related,
  });
});

module.exports = router;
