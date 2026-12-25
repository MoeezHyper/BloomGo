// Ceremony decor planner: input validation, theme suggestions and the
// flower/petal estimate with a cost breakdown.
const { flowerBySlug } = require('../data/flowers');
const { cityById } = require('../data/cities');
const { flowerCalendar, MONTH_NAMES } = require('./seasons');
const { pkMonth, pkToday } = require('../utils');
const C = require('./decorCatalog');

const DAY = 86400000;
const rs = (n) => `Rs ${Math.round(n).toLocaleString('en-US')}`;
const roundTo = (n, step) => Math.round(n / step) * step;
const listNames = (names) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const isInt = (v) => Number.isInteger(v);
// "a nikah", "an engagement".
const aOr = (word) => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;

// Validates the event details shared by themes, estimate and plans.
// need: which fields are required ('details' | 'theme' | 'full').
function readInput(body = {}, need = 'details') {
  const b = body || {};
  const event = C.eventById(b.eventType);
  if (!event) return { error: 'Please choose an event type.' };

  const date = new Date(b.date);
  if (!b.date || Number.isNaN(date.getTime())) return { error: 'Please choose the event date.' };

  const city = cityById(b.city);
  if (!city) return { error: 'Please choose a city we cover.' };

  const venue = C.venueById(b.venueType);
  if (!venue) return { error: 'Please choose a venue type.' };

  const guests = Number(b.guests);
  if (!isInt(guests) || guests < 10 || guests > 3000) return { error: 'Guest count must be a whole number between 10 and 3,000.' };

  const area = Number(b.area);
  if (!isInt(area) || area < 200 || area > 100000) return { error: 'Venue area must be between 200 and 100,000 sq ft.' };

  const budget = Number(b.budget);
  if (!isInt(budget) || budget < event.budget.min || budget > event.budget.max) {
    return { error: `For ${aOr(event.label.toLowerCase())}, the budget must be between ${rs(event.budget.min)} and ${rs(event.budget.max)}.` };
  }

  const value = { event, date, city, venue, guests, area, budget };
  if (need === 'details') return { value };

  const theme = C.themeById(b.themeId);
  if (!theme) return { error: 'Please choose a theme.' };
  value.theme = theme;
  if (need === 'theme') return { value };

  if (!Array.isArray(b.elements) || b.elements.length === 0) return { error: 'Choose at least one stage, entrance or decor element.' };
  if (b.elements.length > C.ELEMENTS.length) return { error: 'Too many decor elements.' };
  const seen = new Set();
  const elements = [];
  for (const raw of b.elements) {
    const el = C.elementByKey(raw?.key);
    if (!el) return { error: 'One of the decor elements is not recognised.' };
    if (seen.has(el.key)) return { error: `${el.label} is listed twice.` };
    seen.add(el.key);
    if (el.events && !el.events.includes(event.id)) return { error: `${el.label} is only offered for ${listNames(el.events.map((e) => C.eventById(e).label))}.` };
    const option = el.options.find((o) => o.id === raw.option);
    if (!option) return { error: `Please choose a style for ${el.label.toLowerCase()}.` };
    if (!C.optionFits(option, event.id)) return { error: `${option.label} is only offered for ${listNames(option.events.map((e) => C.eventById(e).label))}.` };
    const qty = Number(raw.qty);
    if (!isInt(qty) || qty < el.min || qty > el.max) return { error: `${el.label}: quantity must be between ${el.min} and ${el.max}.` };
    elements.push({ el, option, qty });
  }
  value.elements = elements;
  return { value };
}

function themeFlowers(theme, city, month) {
  const list = theme.flowers.map((slug) => {
    const f = flowerBySlug(slug);
    const inSeason = flowerCalendar(f, city).bloom.includes(month);
    return { slug, name: f.name, localName: f.localName, image: f.image, inSeason };
  });
  // In-season flowers lead the mix (stable order otherwise).
  return [...list.filter((f) => f.inSeason), ...list.filter((f) => !f.inSeason)];
}

function suggestThemes({ event, date, city, venue, guests, budget }) {
  const month = pkMonth(date);
  const perGuest = budget / guests;
  const themes = C.THEMES.map((t) => {
    const flowers = themeFlowers(t, city, month);
    const inSeason = flowers.filter((f) => f.inSeason);
    const offSeason = flowers.filter((f) => !f.inSeason);
    const eventFit = t.fit[event.id] ?? 0.3;
    const budgetFit = Math.min(1, perGuest / t.perGuest);
    const seasonFit = inSeason.length / flowers.length;
    const venueFit = t.venues.includes(venue.id) ? 1 : 0;
    const score = Math.round(eventFit * 45 + budgetFit * 25 + seasonFit * 22 + venueFit * 8);

    const reasons = [];
    const warnings = [];
    if (eventFit >= 0.85) reasons.push(`A favourite for ${event.label} decor.`);
    else if (eventFit >= 0.55) reasons.push(`Works well for ${aOr(event.label.toLowerCase())}.`);
    else warnings.push(`Less traditional for ${aOr(event.label.toLowerCase())}.`);
    if (budgetFit >= 1) reasons.push(`Comfortable at ${rs(perGuest)} per guest (needs about ${rs(t.perGuest)}).`);
    else if (budgetFit >= 0.75) reasons.push(`Close to your budget: about ${rs(t.perGuest)} per guest is ideal.`);
    else warnings.push(`Looks best at about ${rs(t.perGuest)} per guest; you have ${rs(perGuest)}.`);
    if (inSeason.length) {
      reasons.push(`${listNames(inSeason.map((f) => f.name))} ${inSeason.length === 1 ? 'is' : 'are'} in season in ${city.name} in ${MONTH_NAMES[month - 1]}.`);
    }
    if (offSeason.length) warnings.push(`${listNames(offSeason.map((f) => f.name))} out of season: stems cost more.`);
    if (venueFit) reasons.push(`Suits ${aOr(venue.label.toLowerCase())}.`);

    return {
      id: t.id,
      name: t.name,
      subtitle: t.subtitle,
      palette: t.palette,
      mood: t.mood,
      perGuest: t.perGuest,
      flowers,
      score: Math.max(5, Math.min(99, score)),
      reasons,
      warnings,
    };
  }).sort((a, b) => b.score - a.score);
  if (themes[0]) themes[0].recommended = true;
  return {
    month,
    monthName: MONTH_NAMES[month - 1],
    city: { id: city.id, name: city.name },
    perGuest: Math.round(perGuest),
    themes,
  };
}

// Splits `stems` across the theme flowers, leading flowers getting more.
function splitStems(stems, flowers) {
  const n = flowers.length;
  const total = (n * (n + 1)) / 2;
  return flowers.map((f, i) => Math.ceil((stems * (n - i)) / total));
}

function computeEstimate(v) {
  const month = pkMonth(v.date);
  const flowers = themeFlowers(v.theme, v.city, month);
  const byFlower = flowers.map((f) => ({
    ...f,
    stems: 0,
    unitPrice: Math.round((C.STEM_PRICE[f.slug] ?? C.DEFAULT_STEM_PRICE) * (f.inSeason ? 1 : C.OFF_SEASON_MARKUP)),
    uses: [],
  }));
  let roseKg = 0;
  let marigoldKg = 0;
  let garlands = 0;
  const groups = { stage: 0, entrance: 0, decor: 0 };
  const elements = v.elements.map(({ el, option, qty }) => {
    const u = option.use;
    const stems = (u.stems || 0) * qty;
    if (stems) {
      splitStems(stems, flowers).forEach((s, i) => {
        byFlower[i].stems += s;
        if (s) byFlower[i].uses.push({ key: el.key, label: el.label, stems: s });
      });
    }
    roseKg += (u.roseKg || 0) * qty;
    marigoldKg += (u.marigoldKg || 0) * qty;
    garlands += (u.garlands || 0) * qty;
    const price = option.price * qty;
    groups[el.group] += price;
    return {
      key: el.key,
      label: el.label,
      icon: el.icon,
      group: el.group,
      option: option.id,
      optionLabel: option.label,
      size: option.size,
      unit: el.unit,
      qty,
      unitPrice: option.price,
      price,
      stems,
    };
  });

  // 10% spare petals, bought by the half kilo.
  const petals = {
    roseKg: roseKg ? Math.ceil(roseKg * 1.1 * 2) / 2 : 0,
    marigoldKg: marigoldKg ? Math.ceil(marigoldKg * 1.1 * 2) / 2 : 0,
  };
  const hasJasmine = v.theme.flowers.includes('jasmine');
  const jasmineLaris = hasJasmine ? Math.round(garlands * 0.3) : 0;
  const laris = { marigold: garlands - jasmineLaris, jasmine: jasmineLaris, total: garlands };

  const stemCost = byFlower.reduce((s, f) => s + f.stems * f.unitPrice, 0);
  const petalCost = petals.roseKg * C.ROSE_PETALS_PER_KG + petals.marigoldKg * C.MARIGOLD_PETALS_PER_KG;
  const lariCost = laris.marigold * C.GARLAND_PRICE.marigold + laris.jasmine * C.GARLAND_PRICE.jasmine;
  const flowerCost = roundTo(stemCost + petalCost + lariCost, 100);
  const labour = roundTo(Math.max(6000, (flowerCost + groups.stage + groups.entrance + groups.decor) * 0.15), 500);
  const transport = v.venue.transport + (v.guests > 300 ? 4000 : 0);

  const costs = [
    { key: 'flowers', label: 'Fresh flowers, petals and laris', amount: flowerCost },
    { key: 'stage', label: 'Stage and photo backdrop', amount: groups.stage },
    { key: 'entrance', label: 'Entrance and walkway', amount: groups.entrance },
    { key: 'decor', label: 'Ceiling, tables and extras', amount: groups.decor },
    { key: 'labour', label: 'Labour and setup', amount: labour },
    { key: 'transport', label: 'Transport', amount: transport },
  ];
  const total = costs.reduce((s, c) => s + c.amount, 0);

  return {
    themeId: v.theme.id,
    flowers: byFlower.filter((f) => f.stems > 0).map((f) => ({ ...f, cost: f.stems * f.unitPrice })),
    totalStems: byFlower.reduce((s, f) => s + f.stems, 0),
    petals,
    laris,
    elements,
    costs,
    total,
    budget: v.budget,
    perGuest: Math.round(total / v.guests),
    fitsBudget: total <= v.budget,
    difference: v.budget - total,
    budgetUsed: Math.round((total / v.budget) * 100),
  };
}

// Concrete ways to save, each priced by re-running the estimate.
function savingIdeas(v, base) {
  const ideas = [];
  const add = (key, text, alt) => {
    const saving = base.total - computeEstimate(alt).total;
    if (saving > 0) ideas.push({ key, text: `${text} (saves about ${rs(saving)})`, saving });
  };
  for (const item of v.elements) {
    const cheaper = item.el.options.filter((o) => o.price < item.option.price && C.optionFits(o, v.event.id));
    for (const o of cheaper) {
      add(item.el.key, `Switch ${item.el.label.toLowerCase()} to ${o.label.toLowerCase()}`, { ...v, elements: v.elements.map((x) => (x === item ? { ...x, option: o } : x)) });
    }
    if (item.qty >= 4) {
      const half = Math.max(item.el.min, Math.ceil(item.qty / 2));
      const text = item.el.key === 'centrepieces' ? 'Put centrepieces on every other table' : `Halve the ${item.el.label.toLowerCase()} (${half} × ${item.el.unit})`;
      add(`${item.el.key}-qty`, text, { ...v, elements: v.elements.map((x) => (x === item ? { ...x, qty: half } : x)) });
    }
    if (['photobooth', 'ceiling', 'aisle'].includes(item.el.key) && v.elements.length > 1) {
      add(`${item.el.key}-skip`, `Skip the ${item.el.label.toLowerCase()}`, { ...v, elements: v.elements.filter((x) => x !== item) });
    }
  }
  const off = base.flowers.filter((f) => !f.inSeason);
  if (off.length) {
    const saving = roundTo(off.reduce((s, f) => s + f.cost * (1 - 1 / C.OFF_SEASON_MARKUP), 0), 100);
    if (saving > 0) ideas.push({ key: 'season', text: `Ask your decorator to swap ${listNames(off.map((f) => f.name.toLowerCase()))} for in-season flowers (saves about ${rs(saving)})`, saving });
  }
  // Only the single best cheaper theme that still suits the event.
  const themeIdeas = [];
  for (const t of C.THEMES) {
    if (t.id === v.theme.id || t.perGuest >= v.theme.perGuest || (t.fit[v.event.id] ?? 0) < 0.55) continue;
    const saving = base.total - computeEstimate({ ...v, theme: t }).total;
    if (saving > 0) themeIdeas.push({ text: `Try the ${t.name} theme (saves about ${rs(saving)})`, saving });
  }
  themeIdeas.sort((a, b) => b.saving - a.saving);
  // One idea per element (its best), plus the best theme swap.
  const best = new Map();
  for (const i of ideas) if (!best.has(i.key) || best.get(i.key).saving < i.saving) best.set(i.key, i);
  return [...best.values(), ...themeIdeas.slice(0, 1)]
    .sort((a, b) => b.saving - a.saving)
    .slice(0, 4)
    .map(({ text, saving }) => ({ text, saving }));
}

function estimate(v) {
  const base = computeEstimate(v);
  if (!base.fitsBudget) {
    base.suggestions = savingIdeas(v, base);
  } else {
    base.suggestions = [];
    const spare = base.difference;
    const booth = C.elementByKey('photobooth');
    const boothCost = v.elements.some((x) => x.el.key === 'photobooth')
      ? 0
      : computeEstimate({ ...v, elements: [...v.elements, { el: booth, option: booth.options[0], qty: 1 }] }).total - base.total;
    if (boothCost && spare >= boothCost) {
      base.suggestions.push({ text: `You have ${rs(spare)} to spare: a floral photo booth would add about ${rs(boothCost)}.`, saving: 0 });
    } else if (spare > 0) {
      base.suggestions.push({ text: `About ${rs(spare)} stays in hand for last-minute extras.`, saving: 0 });
    }
  }
  return base;
}

// Public catalog for the app (no internal pricing tables).
function catalog() {
  return {
    eventTypes: C.EVENT_TYPES,
    venueTypes: C.VENUE_TYPES,
    themes: C.THEMES.map(({ id, name, subtitle, palette, mood, perGuest, flowers }) => ({
      id,
      name,
      subtitle,
      palette,
      mood,
      perGuest,
      flowers: flowers.map((slug) => ({ slug, name: flowerBySlug(slug).name })),
    })),
    elements: C.ELEMENTS.map(({ key, group, label, icon, description, unit, min, max, suggest, events, options }) => ({
      key,
      group,
      label,
      icon,
      description,
      unit,
      min,
      max,
      suggest: suggest || null,
      events: events || null,
      options: options.map(({ id, label: l, size, price, suggest: s, events: ev }) => ({ id, label: l, size, price, suggest: s || null, events: ev || null })),
    })),
  };
}

// Days from today to the event in Pakistan time; negative when it has passed.
const daysUntil = (date) => Math.round((Date.parse(pkToday(new Date(date))) - Date.parse(pkToday())) / DAY);


module.exports = { readInput, suggestThemes, estimate, catalog, daysUntil, rs };
