const { FLOWERS } = require('../data/flowers');
const { ZONES } = require('../data/cities');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const wrap = (m) => ((m - 1 + 12) % 12) + 1;

// Season names as people in Pakistan use them, shifted for the hills.
function seasonFor(month, zone) {
  if (zone === 'highland') {
    if ([3, 4, 5].includes(month)) return { id: 'spring', label: 'Spring' };
    if ([6, 7, 8].includes(month)) return { id: 'summer', label: 'Summer' };
    if ([9, 10].includes(month)) return { id: 'autumn', label: 'Autumn' };
    return { id: 'winter', label: 'Winter' };
  }
  if ([12, 1, 2].includes(month)) return { id: 'winter', label: 'Winter' };
  if ([3, 4].includes(month)) return { id: 'spring', label: 'Spring' };
  if ([5, 6].includes(month)) return { id: 'summer', label: 'Summer' };
  if (ZONES[zone]?.monsoon.includes(month)) return { id: 'monsoon', label: 'Monsoon' };
  if (month === 9) return { id: 'summer', label: 'Late summer' };
  return { id: 'autumn', label: 'Autumn' };
}

function effectiveTemps(city, indoor) {
  // Rooms stay within a liveable band regardless of the weather outside.
  return indoor ? city.temps.map((t) => Math.min(30, Math.max(18, t))) : city.temps;
}

const coldestMonth = (temps) => temps.indexOf(Math.min(...temps)) + 1;

function bloomMonths(flower, city, { indoor = false } = {}) {
  const temps = effectiveTemps(city, indoor || flower.indoor);
  const [min, max] = flower.temp;
  const fits = MONTHS.map((_, i) => i + 1).filter((m) => temps[m - 1] >= min && temps[m - 1] <= max);
  if (!flower.needsChill) return fits;
  // Bulbs that need a winter chill (tulips) flower once, in the months after the coldest one,
  // never in the cooling autumn weeks that happen to share spring's temperatures.
  const cold = coldestMonth(city.temps);
  const spring = new Set([1, 2, 3, 4, 5].map((k) => wrap(cold + k)));
  return fits.filter((m) => spring.has(m));
}

// Mean monthly temperature (°C) below which seed won't come up outdoors and young
// plants are lost to frost. Warm-season flowers need a warmer start than hardy annuals.
const sowFloor = (flower) => Math.max(10, flower.temp[0] - 6);

// Sowing/planting window: `lead` months before each bloom window opens, moved later
// when that month is too cold to sow (highland winters) or scorching for a cool-season plant.
function sowMonths(flower, bloom, temps) {
  if (bloom.length === 0) return [];
  if (flower.needsChill) {
    // Bulbs go in during autumn, a couple of months before the coldest weather.
    const cold = coldestMonth(temps);
    return [wrap(cold - 3), wrap(cold - 2)].sort((a, b) => a - b);
  }
  const floor = sowFloor(flower);
  const tooCold = (m) => temps[m - 1] < floor;
  const tooHot = (m) => temps[m - 1] >= 34 && flower.temp[1] < 30;
  const shift = (m) => {
    let n = m;
    for (let i = 0; i < 6 && (tooCold(n) || tooHot(n)); i++) n = wrap(n + 1);
    return tooCold(n) || tooHot(n) ? null : n;
  };
  if (bloom.length === 12) return [...new Set([2, 3, 9, 10].map(shift).filter(Boolean))].sort((a, b) => a - b);
  const set = new Set(bloom);
  const starts = bloom.filter((m) => !set.has(wrap(m - 1)));
  const sow = new Set();
  const fallback = new Set();
  for (const s of starts) {
    const first = wrap(s - flower.lead);
    const at = shift(first);
    if (!at) continue;
    // A two-month window from the first workable month (pushed later when the weather demands).
    const window = [at, wrap(at + 1)].filter((m) => !tooCold(m) && !tooHot(m));
    for (const m of window) {
      // A month already in flower is only a sowing month when the weather pushed it there
      // (hill gardens sow in spring and flower the same summer) or the plant flowers almost all year.
      if (!set.has(m) || at !== first || bloom.length > 9) sow.add(m);
      else fallback.add(m);
    }
  }
  // Flowers on and off all year in this climate: sow in the first workable month anyway.
  const out = sow.size ? sow : fallback;
  return [...out].sort((a, b) => a - b);
}

function climateNotes(flower, city, { indoor = false } = {}) {
  const notes = [];
  if (flower.needsChill && Math.min(...city.temps) > 9) {
    notes.push(`${city.name} winters are too mild for ${flower.name} to re-flower — use pre-chilled bulbs as a one-season display.`);
  }
  if (flower.humiditySensitive && city.zone === 'coastal') {
    notes.push(`Sea humidity in ${city.name} can rot ${flower.name}; grow in gritty soil in a terracotta pot.`);
  }
  // A plant kept in a room isn't exposed to the summer outside.
  if (!indoor && !flower.indoor && Math.max(...city.temps) >= 34 && flower.temp[1] < 28) {
    notes.push(`Treat as a cool-season plant in ${city.name} — it will fade in the summer heat.`);
  }
  return notes;
}

function flowerCalendar(flower, city, opts) {
  const bloom = bloomMonths(flower, city, opts);
  const temps = effectiveTemps(city, opts?.indoor || flower.indoor);
  return { bloom, sow: sowMonths(flower, bloom, temps), notes: climateNotes(flower, city, opts) };
}

function formatMonths(months) {
  if (!months.length) return 'not suited to this climate';
  if (months.length === 12) return 'all year round';
  // Collapse into circular ranges like "Oct – Mar".
  const set = new Set(months);
  const starts = months.filter((m) => !set.has(wrap(m - 1)));
  return starts
    .map((s) => {
      let e = s;
      while (set.has(wrap(e + 1)) && wrap(e + 1) !== s) e = wrap(e + 1);
      return s === e ? MONTHS[s - 1] : `${MONTHS[s - 1]} – ${MONTHS[e - 1]}`;
    })
    .join(', ');
}

function cityCalendar(city) {
  return FLOWERS.map((f) => ({
    slug: f.slug,
    name: f.name,
    localName: f.localName,
    image: f.image,
    category: f.category,
    ...flowerCalendar(f, city),
  }));
}

module.exports = { MONTHS, MONTH_NAMES, seasonFor, bloomMonths, sowMonths, flowerCalendar, formatMonths, cityCalendar };
