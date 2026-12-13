const express = require('express');
const User = require('../models/User');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { FLOWERS, flowerBySlug } = require('../data/flowers');
const { cityById } = require('../data/cities');
const { flowerCalendar, formatMonths, MONTHS } = require('../services/seasons');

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

const userCity = (req) => cityById(req.query.city) || cityById(req.user?.garden?.city) || cityById(req.user?.city) || cityById('islamabad');

router.get('/meta/filters', (_req, res) => {
  const uniq = (arr) => [...new Set(arr)];
  res.json({
    categories: uniq(FLOWERS.map((f) => f.category)),
    colors: uniq(FLOWERS.flatMap((f) => f.colors)),
    sunlight: ['full', 'partial', 'shade'],
    difficulty: ['easy', 'moderate', 'expert'],
    spaces: ['indoor', 'balcony', 'rooftop', 'lawn'],
  });
});

// Search + filters: q, category, color, sunlight, difficulty, space, use, outdoor, petSafe, fragrant, inSeason
router.get('/', optionalAuth, (req, res) => {
  const { q, category, color, sunlight, difficulty, space, use, outdoor, petSafe, fragrant, inSeason } = req.query;
  const term = String(q || '').trim().toLowerCase();
  const city = userCity(req);
  const month = new Date().getMonth() + 1;
  let list = FLOWERS;
  if (term) {
    // Rank so "rose" shows Rose first, then names containing it, then other fields (e.g. Catharanthus roseus).
    const rank = (f) => {
      const names = [f.name, f.localName].filter(Boolean).map((s) => s.toLowerCase());
      if (names.some((s) => s === term)) return 0;
      if (names.some((s) => s.startsWith(term))) return 1;
      if (names.some((s) => s.includes(term))) return 2;
      if ([f.scientificName, f.tagline, f.category, ...f.colors].some((s) => s && s.toLowerCase().includes(term))) return 3;
      return -1;
    };
    list = list
      .map((f) => [f, rank(f)])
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
    inSeason: flowerCalendar(f, city).bloom.includes(month),
    isFavorite: favs.has(f.slug),
  }));
  if (inSeason === 'true') flowers = flowers.filter((f) => f.inSeason);
  res.json({ city: { id: city.id, name: city.name }, total: flowers.length, flowers });
});

router.get('/favorites/list', requireAuth, (req, res) => {
  const city = userCity(req);
  const month = new Date().getMonth() + 1;
  const flowers = req.user.favorites
    .map(flowerBySlug)
    .filter(Boolean)
    .map((f) => ({ ...summary(f), inSeason: flowerCalendar(f, city).bloom.includes(month), isFavorite: true }));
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
  const cal = flowerCalendar(f, city);
  const month = new Date().getMonth() + 1;
  const related = FLOWERS.filter((o) => o.slug !== f.slug && (o.category === f.category || o.colors.some((c) => f.colors.includes(c))))
    .slice(0, 6)
    .map(summary);
  res.json({
    flower: {
      ...f,
      isFavorite: !!req.user?.favorites.includes(f.slug),
      local: {
        city: { id: city.id, name: city.name },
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
