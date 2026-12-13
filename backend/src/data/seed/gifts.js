// Demo data for the Bouquet & Gift Builder module.
// Called on startup with every user document ({ users }). Seed only when this
// module's own collection is empty, so restarts never duplicate data.
const GiftOrder = require('../../models/GiftOrder');
const GiftDesign = require('../../models/GiftDesign');
const G = require('../../services/giftsCatalog');

// A Pakistan-time wall clock moment, `days` from today (negative = past).
function pkAt(days, hour, minute = 0) {
  const [y, m, d] = G.addDays(G.todayPK(), days).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hour - 5, minute));
}

function design(input) {
  const { design: d, error } = G.normaliseDesign(input);
  if (error) throw new Error(error);
  return d;
}

async function seed({ users }) {
  const byEmail = (e) => users.find((u) => u.email === e);
  const sara = byEmail('sara@demo.com');
  const hina = byEmail('hina@demo.com');
  const usman = byEmail('usman@demo.com');
  const ayesha = byEmail('ayesha@demo.com');
  if (!sara || !hina) return;

  if ((await GiftOrder.estimatedDocumentCount()) === 0) {
    const fromTemplate = (slug) => {
      const t = G.templateBySlug(slug);
      return { template: t.slug, title: t.name, design: { ...t.design } };
    };
    const order = (o) => {
      const price = G.priceDesign(o.design, { city: o.address.city, addOns: o.addOns || [] });
      return { florist: hina._id, addOns: [], card: null, surprise: false, cancelReason: '', ...o, price, createdAt: o.timeline[0].at, updatedAt: o.timeline[o.timeline.length - 1].at };
    };
    const docs = [
      // Upcoming: Sara's birthday bouquet for her sister, not started yet.
      order({
        code: 'GF-482913',
        customer: sara._id,
        ...fromTemplate('blush-garden'),
        addOns: ['chocolates'],
        card: { style: 'blush', to: 'Amna', message: 'Happy birthday to my favourite person! Wishing you a year as bright and lovely as you are. See you at dinner on Friday.', from: 'Sara' },
        recipient: { name: 'Amna Ahmed', phone: '+92 301 5566778' },
        address: { line1: 'House 22, Street 11', area: 'F-10/3', city: 'islamabad', notes: 'Blue gate opposite the park' },
        delivery: { date: G.addDays(G.todayPK(), 3), window: 'afternoon' },
        surprise: true,
        status: 'placed',
        timeline: [{ status: 'placed', at: pkAt(-1, 20, 15), by: sara.name }],
      }),
      // Delivered: anniversary roses for her parents.
      order({
        code: 'GF-367204',
        customer: sara._id,
        ...fromTemplate('classic-red-roses'),
        card: { style: 'classic', to: 'Ammi & Abbu', message: 'Happy 30th anniversary! Thank you for showing us what love looks like every single day.', from: 'Sara, Bilal & the kids' },
        recipient: { name: 'Nadia Ahmed', phone: '+92 300 9876543' },
        address: { line1: 'House 5, Street 3, Sector A', area: 'DHA Phase 2', city: 'islamabad', notes: '' },
        delivery: { date: G.addDays(G.todayPK(), -9), window: 'morning' },
        status: 'delivered',
        timeline: [
          { status: 'placed', at: pkAt(-12, 18, 20), by: sara.name },
          { status: 'preparing', at: pkAt(-9, 8, 5), by: hina.name },
          { status: 'out_for_delivery', at: pkAt(-9, 9, 40), by: hina.name },
          { status: 'delivered', at: pkAt(-9, 10, 55), by: hina.name },
        ],
      }),
      // Cancelled by Sara before preparation.
      order({
        code: 'GF-519846',
        customer: sara._id,
        template: null,
        title: 'Custom bouquet',
        design: design({
          name: 'Custom bouquet',
          lines: [
            { flower: 'sunflower', color: 'yellow', count: 4 },
            { flower: 'gerbera', color: 'yellow', count: 5 },
          ],
          greenery: ['fern'],
          wrapping: 'kraft',
          ribbon: 'ivory',
          size: 'petite',
        }),
        card: { style: 'botanical', to: 'Khala', message: 'Get well soon! Thinking of you and sending lots of love.', from: 'Sara' },
        recipient: { name: 'Farah Siddiqui', phone: '+92 333 4455667' },
        address: { line1: 'Flat 4B, Block 12', area: 'G-11/2', city: 'islamabad', notes: '' },
        delivery: { date: G.addDays(G.todayPK(), -4), window: 'evening' },
        status: 'cancelled',
        cancelReason: 'She was discharged early, will visit in person instead.',
        timeline: [
          { status: 'placed', at: pkAt(-7, 11, 30), by: sara.name },
          { status: 'cancelled', at: pkAt(-6, 9, 10), by: sara.name },
        ],
      }),
    ];
    if (usman) {
      // Due today, so the florist can walk it all the way to delivered.
      docs.push(
        order({
          code: 'GF-604158',
          customer: usman._id,
          ...fromTemplate('sunshine-sunflowers'),
          card: { style: 'botanical', to: 'Dr. Hamza', message: 'Congratulations on the new clinic! Wishing you every success.', from: 'Usman Tariq' },
          recipient: { name: 'Dr. Hamza Qureshi', phone: '+92 312 2233445' },
          address: { line1: 'Office 3, Plaza 21', area: 'Blue Area', city: 'islamabad', notes: 'Reception on the ground floor' },
          delivery: { date: G.todayPK(), window: 'evening' },
          status: 'placed',
          timeline: [{ status: 'placed', at: pkAt(-1, 21, 10), by: usman.name }],
        })
      );
    }
    if (ayesha) {
      docs.push(
        order({
          code: 'GF-735520',
          customer: ayesha._id,
          ...fromTemplate('jasmine-rose-desi'),
          addOns: ['premium-card'],
          card: { style: 'classic', to: 'Nani Jaan', message: 'With all my love and duas. Missing you.', from: 'Ayesha' },
          recipient: { name: 'Zubaida Khan', phone: '+92 345 1112223' },
          address: { line1: 'House 9, Lane 4', area: 'Bahria Town Phase 7', city: 'rawalpindi', notes: '' },
          delivery: { date: G.addDays(G.todayPK(), 1), window: 'morning' },
          status: 'preparing',
          timeline: [
            { status: 'placed', at: pkAt(-2, 16, 45), by: ayesha.name },
            { status: 'preparing', at: pkAt(0, 9, 30), by: hina.name },
          ],
        })
      );
    }
    for (const d of docs) d.design.name = d.title;
    await GiftOrder.insertMany(docs);
    console.log(`[seed] Created ${docs.length} bouquet orders.`);
  }

  if ((await GiftDesign.estimatedDocumentCount()) === 0) {
    await GiftDesign.create({
      owner: sara._id,
      name: 'Ammi’s favourite',
      design: design({
        name: 'Ammi’s favourite',
        lines: [
          { flower: 'rose', color: 'peach', count: 8 },
          { flower: 'lily', color: 'white', count: 3 },
          { flower: 'sweet-pea', color: 'pink', count: 5 },
        ],
        greenery: ['eucalyptus', 'babys-breath'],
        wrapping: 'pastel',
        ribbon: 'ivory',
        size: 'classic',
      }),
    });
    console.log('[seed] Created a saved bouquet design.');
  }
}

module.exports = { seed };
