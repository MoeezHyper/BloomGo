// Demo data for the Ceremony Decor Planner module.
// Called on startup with every user document ({ users }). Seed only when this
// module's own collection is empty, so restarts never duplicate data.
const DecorPlan = require('../../models/DecorPlan');
const DecorRequest = require('../../models/DecorRequest');
const { readInput, suggestThemes, estimate } = require('../../services/decorPlanner');
const { pkToday } = require('../../utils');

const DAY = 86400000;

// A date `days` from today at `hour`:00 Pakistan time.
const at = (days, hour) => new Date(Date.parse(`${pkToday(Date.now() + days * DAY)}T00:00:00+05:00`) + hour * 3600000);


function makePlan(customer, input) {
  const { value: v, error } = readInput(input, 'full');
  if (error) throw new Error(`${input.title}: ${error}`);
  return {
    customer: customer._id,
    title: input.title,
    eventType: v.event.id,
    date: v.date,
    city: v.city.id,
    venueType: v.venue.id,
    venueName: input.venueName || '',
    guests: v.guests,
    area: v.area,
    budget: v.budget,
    themeId: v.theme.id,
    theme: suggestThemes(v).themes.find((t) => t.id === v.theme.id),
    elements: v.elements.map((x) => ({ key: x.el.key, option: x.option.id, qty: x.qty })),
    estimate: estimate(v),
    notes: input.notes || '',
    createdAt: new Date(Date.now() - (input.ageDays || 3) * DAY),
  };
}

async function seed({ users }) {
  if ((await DecorPlan.estimatedDocumentCount()) > 0) return;
  const byEmail = (e) => users.find((u) => u.email === e);
  const sara = byEmail('sara@demo.com');
  const usman = byEmail('usman@demo.com');
  const ayesha = byEmail('ayesha@demo.com');
  const hina = byEmail('hina@demo.com');
  if (!sara || !hina) return;

  const plans = await DecorPlan.insertMany(
    [
      makePlan(sara, {
        title: 'Sana’s Mehndi on the lawn',
        eventType: 'mehndi',
        date: at(14, 19),
        city: 'islamabad',
        venueType: 'lawn',
        venueName: 'Family lawn, House 14, Street 7, F-7/2',
        guests: 180,
        area: 2700,
        budget: 350000,
        themeId: 'mughal-marigold',
        elements: [
          { key: 'stage', option: 'jhoola', qty: 1 },
          { key: 'entrance', option: 'lari-gate', qty: 1 },
          { key: 'ceiling', option: 'lari-canopy', qty: 11 },
          { key: 'centrepieces', option: 'low-bowl', qty: 23 },
        ],
        notes: 'Dholki corner near the stage. Plenty of fairy lights, and genda on the swing.',
        ageDays: 9,
      }),
      makePlan(sara, {
        title: 'Walima reception',
        eventType: 'walima',
        date: at(28, 20),
        city: 'islamabad',
        venueType: 'banquet',
        venueName: 'Marquee, Lake View Park Road',
        guests: 350,
        area: 4200,
        budget: 700000,
        themeId: 'pastel-garden',
        elements: [
          { key: 'stage', option: 'floral-wall', qty: 1 },
          { key: 'entrance', option: 'pillars', qty: 1 },
          { key: 'ceiling', option: 'hanging', qty: 17 },
          { key: 'centrepieces', option: 'tall-vase', qty: 44 },
          { key: 'photobooth', option: 'floral-frame', qty: 1 },
        ],
        notes: 'Blush and ivory, nothing too loud. Mother prefers roses on the stage.',
        ageDays: 4,
      }),
      usman &&
        makePlan(usman, {
          title: 'Nikah at home',
          eventType: 'nikah',
          date: at(8, 15),
          city: 'islamabad',
          venueType: 'home',
          venueName: 'House 22, Street 41, G-10/4',
          guests: 80,
          area: 900,
          budget: 180000,
          themeId: 'all-white',
          elements: [
            { key: 'stage', option: 'arch-frame', qty: 1 },
            { key: 'entrance', option: 'fresh-arch', qty: 1 },
            { key: 'aisle', option: 'petal-path', qty: 3 },
            { key: 'petals', option: 'chadar', qty: 1 },
          ],
          ageDays: 2,
        }),
      ayesha &&
        makePlan(ayesha, {
          title: 'Zoya’s 10th birthday',
          eventType: 'birthday',
          date: at(20, 17),
          city: 'islamabad',
          venueType: 'home',
          venueName: 'House 5, Street 12, E-11/3',
          guests: 40,
          area: 600,
          budget: 60000,
          themeId: 'sunflower-rustic',
          elements: [
            { key: 'stage', option: 'drapes', qty: 1 },
            { key: 'centrepieces', option: 'candle-ring', qty: 5 },
            { key: 'photobooth', option: 'floral-frame', qty: 1 },
          ],
          ageDays: 6,
        }),
    ].filter(Boolean)
  );
  const byTitle = (t) => plans.find((p) => p.title === t);
  const mehndi = byTitle('Sana’s Mehndi on the lawn');
  const nikah = byTitle('Nikah at home');
  const birthday = byTitle('Zoya’s 10th birthday');

  const reqs = [
    {
      plan: mehndi._id,
      customer: sara._id,
      decorator: hina._id,
      message: 'Salam Hina, we love your genda work. Could you do the swing and lari canopy for about 180 guests?',
      status: 'accepted',
      quote: { amount: 315000, note: 'Includes fresh genda and motia laris, swing set, lighting and teardown. 30% advance to confirm.' },
      respondedAt: new Date(Date.now() - 6 * DAY),
      createdAt: new Date(Date.now() - 8 * DAY),
    },
    nikah && {
      plan: nikah._id,
      customer: usman._id,
      decorator: hina._id,
      message: 'Small nikah at home with close family. Looking for a white arch and a phoolon ki chadar.',
      status: 'pending',
      createdAt: new Date(Date.now() - 1 * DAY),
    },
    birthday && {
      plan: birthday._id,
      customer: ayesha._id,
      decorator: hina._id,
      message: 'A sunflower-themed party for my daughter in our lounge and garden.',
      status: 'declined',
      declineReason: 'Fully booked with weddings that weekend, sorry. Please try again for a later date.',
      respondedAt: new Date(Date.now() - 4 * DAY),
      closedAt: new Date(Date.now() - 4 * DAY),
      createdAt: new Date(Date.now() - 5 * DAY),
    },
  ].filter(Boolean);
  await DecorRequest.insertMany(reqs);
  console.log(`[seed] Created ${plans.length} decor plans and ${reqs.length} decorator requests.`);
}

module.exports = { seed };
