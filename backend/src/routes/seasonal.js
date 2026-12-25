const express = require('express');
const { optionalAuth } = require('../middleware/auth');
const { CITIES, ZONES, cityById, nearestCity } = require('../data/cities');
const { recommend } = require('../services/recommender');
const { cityCalendar, seasonFor, MONTHS } = require('../services/seasons');
const { getWeather } = require('../services/weather');
const { pkMonth } = require('../utils');

const SPACES = ['indoor', 'balcony', 'rooftop', 'lawn'];
const SUNLIGHT = ['full', 'partial', 'shade'];

const router = express.Router();
router.use(optionalAuth);

const resolveCity = (req) =>
  cityById(req.query.city) || cityById(req.user?.garden?.city) || cityById(req.user?.city) || cityById('islamabad');

router.get('/cities', (_req, res) => {
  res.json({
    cities: CITIES.map(({ id, name, province, zone, lat, lon }) => ({ id, name, province, zone, zoneLabel: ZONES[zone].label, lat, lon })),
  });
});

router.get('/nearest', (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return res.status(400).json({ error: 'lat and lon are required.' });
  const { city, km } = nearestCity(lat, lon);
  res.json({ city: { id: city.id, name: city.name, province: city.province }, distanceKm: Math.round(km), supported: km < 400 });
});

router.get('/recommendations', (req, res) => {
  const city = resolveCity(req);
  // Whole months only: 1.5 would index past the month names and send an empty heading.
  const m = Number(req.query.month);
  const month = Number.isInteger(m) && m >= 1 && m <= 12 ? m : pkMonth();
  // Garden profile drives personalisation; query params let anyone try a space type.
  // Unknown values are ignored, so a bad link can't produce copy like "Not ideal undefined".
  let garden = req.user?.toPublic().garden || null;
  const space = SPACES.includes(req.query.space) ? req.query.space : null;
  const sunlight = SUNLIGHT.includes(req.query.sunlight) ? req.query.sunlight : null;
  if (space || sunlight) {
    garden = { ...(garden || {}), ...(space && { spaceType: space }), ...(sunlight && { sunlight }) };
  }
  res.json(recommend({ city, month, garden }));
});

router.get('/calendar', (req, res) => {
  const city = resolveCity(req);
  res.json({
    city: { id: city.id, name: city.name, zoneLabel: ZONES[city.zone].label },
    months: MONTHS,
    temps: city.temps,
    seasons: MONTHS.map((_, i) => seasonFor(i + 1, city.zone)),
    flowers: cityCalendar(city).filter((f) => f.bloom.length > 0),
  });
});

router.get('/weather', async (req, res) => {
  res.json(await getWeather(resolveCity(req)));
});

module.exports = router;
