const { FLOWERS } = require('../data/flowers');
const { flowerCalendar, formatMonths, MONTH_NAMES, seasonFor } = require('./seasons');
const { ZONES } = require('../data/cities');
const { pkMonth } = require('../utils');

// Phrases that read naturally after "Grows well …" / "Not ideal …".
const SPACE_WHERE = { indoor: 'indoors', balcony: 'on a balcony', rooftop: 'on a rooftop', lawn: 'in lawn beds' };
const SUN_LABEL = { full: '6+ hours of sun', partial: '3–6 hours of sun', shade: 'bright shade' };
const DEFAULT_GARDEN = { spaceType: 'balcony', sunlight: 'full', experience: 'beginner', hasPets: false, preferredColors: [] };

const wrap = (m) => ((m - 1 + 12) % 12) + 1;

function sunScore(need, have) {
  if (need === have) return [25, `Loves ${SUN_LABEL[need]} — a perfect match for your space`];
  if (need === 'partial' && have === 'full') return [17, 'Give it some afternoon shade on hot days'];
  if (need === 'full' && have === 'partial') return [11, 'Will flower a little less with partial sun'];
  if (need === 'shade' && have === 'partial') return [18, 'Happy with gentle, filtered light'];
  if (need === 'shade' && have === 'full') return [5, null];
  if (need === 'partial' && have === 'shade') return [10, null];
  return [0, null];
}

// Rooms: true houseplants, or sun lovers that also manage beside a bright window.
const growsIndoors = (flower) => flower.indoor || flower.spaces.includes('indoor');
// Room temperatures set a flower's months when the garden is indoors and the flower can live there.
// The guide, the flower page and the assistant all use this rule, so they give the same months.
const indoorTiming = (flower, spaceType) => spaceType === 'indoor' && growsIndoors(flower);
function indoorScore(flower, have) {
  if (flower.indoor) return [have === 'full' ? 22 : 25, have === 'full' ? 'Grows indoors — keep it back from direct sun' : 'Made for bright indoor rooms', null];
  if (have === 'full') return [22, 'Enjoys a sunny window', null];
  return have === 'shade' ? [6, null, 'Needs more light than your room gets'] : [15, null, 'Keep it by your sunniest window'];
}

// "What matters most?" on the garden form.
const GOALS = {
  colour: [(f) => f.colors.length >= 4, 'Comes in lots of colours'],
  fragrance: [(f) => f.fragrant, 'Beautifully fragrant'],
  'low-maintenance': [(f) => f.difficulty === 'easy' && f.water === 'low', 'Low maintenance — needs very little care'],
  'cut-flowers': [(f) => f.uses.includes('bouquet'), 'Good for cutting and bouquets'],
  pollinators: [(f) => f.pollinators, 'Bees and butterflies love it'],
  events: [(f) => f.uses.includes('event'), 'A favourite for event decor'],
};
const GOAL_POINTS = 6;

function scoreFlower(flower, city, month, garden) {
  const g = { ...DEFAULT_GARDEN, ...(garden || {}) };
  // Defaults still rank the list, but only what the person actually told us earns
  // "your space" / "your experience" copy: a guest hasn't said they have a sunny balcony.
  const told = { space: !!garden?.spaceType, sun: !!garden?.sunlight, exp: !!garden?.experience };
  const indoor = g.spaceType === 'indoor';
  const cal = flowerCalendar(flower, city, { indoor });
  const reasons = [];
  const wishes = []; // what the person asked for on the garden form
  const warnings = [];
  let score = 0;
  let status = 'off';

  // Planning ahead ("what about April?") reads as that month, not "right now".
  const now = month === pkMonth();
  const inMonth = now ? 'right now' : `in ${MONTH_NAMES[month - 1]}`;
  // A month can be for sowing as well as for flowers, so these are worked out next to the status.
  let sowReason = null;
  if (cal.sow.includes(month)) {
    // The first bloom month once the plant has had its `lead` months to grow.
    const firstBloom = [0, 1, 2, 3, 4, 5].map((k) => wrap(month + flower.lead + k)).find((m) => cal.bloom.includes(m)) || cal.bloom[0];
    sowReason = `${now ? 'Sow now' : `Sow in ${MONTH_NAMES[month - 1]}`} for flowers around ${MONTH_NAMES[firstBloom - 1]}`;
  }
  let soonReason = null;
  if (!cal.bloom.includes(month) && cal.bloom.includes(wrap(month + 1))) {
    soonReason = now ? 'Starts flowering next month' : `Starts flowering in ${MONTH_NAMES[wrap(month + 1) - 1]}`;
  }
  if (cal.bloom.includes(month)) {
    status = 'blooming';
    if (cal.bloom.includes(wrap(month + 1))) {
      score += 40;
      reasons.push(indoor ? `Flowers indoors ${inMonth}` : `In bloom in ${city.name} ${inMonth}`);
    } else {
      score += 28;
      reasons.push(`${now ? 'Final weeks' : 'Last month'} of its season ${indoor ? 'indoors' : `in ${city.name}`}`);
    }
  } else if (sowReason) {
    score += 32;
    status = 'sow';
    reasons.push(sowReason);
  } else if (soonReason) {
    score += 20;
    status = 'soon';
    reasons.push(soonReason);
  }

  const [sun, sunReason, sunWarning] = indoor ? indoorScore(flower, told.sun ? g.sunlight : 'partial') : sunScore(flower.sunlight, g.sunlight);
  score += sun;
  if (indoor) {
    if (sunReason) reasons.push(sunReason);
    if (sunWarning) warnings.push(sunWarning);
  } else if (told.sun) {
    if (sunReason) reasons.push(sunReason);
    else if (sun < 10) warnings.push(flower.sunlight === 'full' ? 'Needs more direct sun than your space gets' : 'Prefers more shade than your space offers');
  }

  if (flower.spaces.includes(g.spaceType)) {
    score += 20;
    if (told.space && !(indoor && sun < 10)) reasons.push(`Grows well ${SPACE_WHERE[g.spaceType]}`);
  } else if (flower.potFriendly && g.spaceType !== 'indoor') {
    score += 10;
  } else if (told.space) {
    warnings.push(`Not ideal ${SPACE_WHERE[g.spaceType]}`);
  }
  if (g.size === 'small' && flower.heightCm > 150) {
    score -= 8;
    warnings.push('Grows tall — needs room or a trellis');
  } else if (g.size === 'small' && flower.heightCm <= 40) {
    score += 3;
    reasons.push('Compact — fits a small space');
  } else if (g.size === 'medium' && flower.heightCm > 40 && flower.heightCm <= 120) {
    score += 2;
    reasons.push('A good size for your space');
  } else if (g.size === 'large' && flower.heightCm >= 100) {
    score += 3;
    reasons.push('Tall enough to fill a large space');
  }

  if (g.waterAccess === 'limited') {
    if (flower.water === 'low') {
      score += 6;
      wishes.push('Needs little water');
    } else {
      score -= flower.water === 'high' ? 12 : 3;
      if (flower.water === 'high') warnings.push('Needs a lot of water');
    }
  } else if (g.waterAccess === 'easy' && flower.water === 'high') {
    score += 3;
    wishes.push('Likes plenty of water — easy with a tap nearby');
  }

  const diff = { easy: 0, moderate: 1, expert: 2 }[flower.difficulty];
  const exp = { beginner: 0, intermediate: 1, expert: 2 }[g.experience] ?? 0;
  if (diff <= exp) {
    score += 10;
    // A more demanding plant is a plus for someone with the experience to enjoy it.
    if (told.exp && diff > 0) {
      score += 2;
      reasons.push('Suits your experience level');
    } else if (flower.difficulty === 'easy') reasons.push(told.exp ? 'Easy to grow — great for your experience level' : 'Easy to grow — a good first flower');
  } else if (diff - exp === 1) score += 5;
  else if (told.exp) warnings.push('Best for experienced gardeners');

  if (g.preferredColors?.length && flower.colors.some((c) => g.preferredColors.includes(c))) {
    score += 5;
    wishes.push('Comes in your favourite colours');
  }
  for (const goal of g.goals || []) {
    if (GOALS[goal]?.[0](flower)) {
      score += GOAL_POINTS;
      wishes.push(GOALS[goal][1]);
    }
  }
  if (g.hasPets) {
    if (flower.toxicToPets) score -= 15;
    else wishes.push('Safe around pets');
  }
  // Cards show the first lines only: the season, then what the person asked for, and any
  // danger to pets before the milder notes.
  if (status === 'off') reasons.unshift(...wishes);
  else reasons.splice(1, 0, ...wishes);
  if (g.hasPets && flower.toxicToPets) warnings.unshift('Toxic to pets — keep out of reach');
  warnings.push(...cal.notes);

  return {
    slug: flower.slug,
    name: flower.name,
    localName: flower.localName,
    image: flower.image,
    category: flower.category,
    difficulty: flower.difficulty,
    sunlight: flower.sunlight,
    colors: flower.colors,
    score,
    match: Math.max(0, Math.min(100, Math.round(score))),
    status,
    bloomWindow: formatMonths(cal.bloom),
    sowWindow: formatMonths(cal.sow),
    reasons,
    warnings,
    sowReason,
    soonReason,
  };
}

// A flower's card for one list. In a list other than its main one (sowing while it also flowers)
// the label and the first line, which is always the season, follow that list.
const cardFor = ({ score, sowReason, soonReason, ...pick }, status = pick.status) =>
  status === pick.status ? pick : { ...pick, status, reasons: [status === 'sow' ? sowReason : soonReason, ...pick.reasons.slice(1)] };

function recommend({ city, month, garden }) {
  const pool = garden?.spaceType === 'indoor' ? FLOWERS.filter(growsIndoors) : FLOWERS;
  // Sorted by the full score: several can reach 100% and still differ in how well they fit.
  const scored = pool
    .map((f) => scoreFlower(f, city, month, garden))
    .sort((a, b) => b.score - a.score);
  return {
    city: { id: city.id, name: city.name, province: city.province, zone: city.zone, zoneLabel: ZONES[city.zone].label },
    month,
    monthName: MONTH_NAMES[month - 1],
    season: seasonFor(month, city.zone),
    avgTemp: city.temps[month - 1],
    personalised: !!garden,
    topPicks: scored.filter((s) => s.status !== 'off').slice(0, 6).map((s) => cardFor(s)),
    blooming: scored.filter((s) => s.status === 'blooming').map((s) => cardFor(s)),
    sowNow: scored.filter((s) => s.sowReason).map((s) => cardFor(s, 'sow')),
    comingSoon: scored.filter((s) => s.soonReason).map((s) => cardFor(s, 'soon')),
  };
}

module.exports = { recommend, scoreFlower, growsIndoors, indoorTiming };
