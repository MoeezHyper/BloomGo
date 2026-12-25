// Demo data for the Garden Service Booking module.
// Called on startup with every user document ({ users }). Seed only when this
// module's own collection is empty, so restarts never duplicate data.
const Booking = require('../../models/Booking');
const B = require('../../services/bookings');

const HOUR = 3600000;

// The first date `from` days ahead (or back, if negative) that the gardener works.
function workDay(gardener, from, step = 1) {
  let date = B.addDays(B.todayPk(), from);
  while (!B.worksOn(gardener, date)) date = B.addDays(date, step);
  return date;
}

async function seed({ users }) {
  await Booking.addMissingClaims();
  if ((await Booking.estimatedDocumentCount()) > 0) return;
  const by = (email) => users.find((u) => u.email === email);
  const sara = by('sara@demo.com');
  const ali = by('ali@demo.com');
  const ayesha = by('ayesha@demo.com');
  if (!sara || !ali) return;

  const home = sara.addresses.find((a) => a.isDefault) || sara.addresses[0];
  const saraAddress = home
    ? { label: home.label, line1: home.line1, area: home.area, city: home.city, notes: home.notes }
    : { label: 'Home', line1: 'House 14, Street 7', area: 'F-7/2', city: 'islamabad', notes: '' };
  const ayeshaAddress = { label: 'Home', line1: 'House 52, Street 21', area: 'E-11/3', city: 'islamabad', notes: 'Green gate opposite the park' };
  const ev = (type, at, who, note = '') => ({ type, at: new Date(at), byRole: who?.role ?? 'system', byName: who?.name ?? '', note });

  const make = ({ customer, gardener, serviceId, date, slot, address, size, addOns = [], notes = '', photos = [], status, history, cancelReason = '', wasOpen = false }) => {
    const service = B.serviceById(serviceId);
    const { startAt, endAt } = B.slotTimes(date, slot, B.visitHours(serviceId, addOns));
    const createdAt = history[0].at;
    return {
      ref: `GS-${10000 + Math.floor(Math.random() * 89999)}`,
      customer: customer._id,
      gardener: gardener?._id ?? null,
      serviceId,
      date,
      slot,
      startAt,
      endAt,
      city: address.city,
      address,
      size,
      addOns,
      notes,
      photos,
      price: B.estimate({ service, size, addOns, city: address.city, date, gardener }),
      status,
      cancelReason,
      wasOpen,
      history,
      createdAt,
      updatedAt: history[history.length - 1].at,
    };
  };

  const now = Date.now();
  const upcoming = workDay(ali, 3);
  const requested = workDay(ali, 6);
  const done = workDay(ali, -12, -1);
  const doneStart = B.slotTimes(done, '10-12').startAt.getTime();
  const cancelledDate = workDay(ali, 9);
  const open = workDay(ali, 4);

  const docs = [
    make({
      customer: sara,
      gardener: ali,
      serviceId: 'monthly-maintenance',
      date: upcoming,
      slot: '10-12',
      address: saraAddress,
      size: 'small',
      addOns: ['organic-fertiliser'],
      notes: 'Roses on the balcony railing have yellow leaves. Please check the jasmine too.',
      photos: ['/images/hero/container.jpg'],
      status: 'confirmed',
      history: [ev('created', now - 2 * 24 * HOUR, sara, `Sent to ${ali.name}`), ev('confirmed', now - 2 * 24 * HOUR + 3 * HOUR, ali)],
    }),
    make({
      customer: sara,
      gardener: ali,
      serviceId: 'seasonal-planting',
      date: requested,
      slot: '14-16',
      address: saraAddress,
      size: 'small',
      addOns: ['green-waste'],
      notes: 'Would like winter petunias and pansies in the six railing planters.',
      status: 'requested',
      history: [ev('created', now - 5 * HOUR, sara, `Sent to ${ali.name}`)],
    }),
    make({
      customer: sara,
      gardener: ali,
      serviceId: 'pest-control',
      date: done,
      slot: '10-12',
      address: saraAddress,
      size: 'small',
      notes: 'White fluffy bugs on the hibiscus.',
      photos: ['/images/hero/container.jpg'],
      status: 'completed',
      history: [
        ev('created', doneStart - 4 * 24 * HOUR, sara, `Sent to ${ali.name}`),
        ev('confirmed', doneStart - 4 * 24 * HOUR + 2 * HOUR, ali),
        ev('in_progress', doneStart + 10 * 60000, ali),
        ev('completed', doneStart + 2 * HOUR, ali, 'Treated mealybugs with neem oil. Spray again in 7 days.'),
      ],
    }),
    make({
      customer: sara,
      gardener: ali,
      serviceId: 'balcony-setup',
      date: cancelledDate,
      slot: '10-12',
      address: saraAddress,
      size: 'small',
      status: 'cancelled',
      cancelReason: 'Travelling that week. Will book again after the holidays.',
      history: [
        ev('created', now - 3 * 24 * HOUR, sara, `Sent to ${ali.name}`),
        ev('confirmed', now - 3 * 24 * HOUR + HOUR, ali),
        ev('cancelled', now - 26 * HOUR, sara, 'Travelling that week. Will book again after the holidays.'),
      ],
    }),
  ];
  if (ayesha) {
    docs.push(
      make({
        customer: ayesha,
        gardener: null,
        serviceId: 'lawn-mowing',
        date: open,
        slot: '14-16',
        address: ayeshaAddress,
        size: 'medium',
        addOns: ['green-waste'],
        notes: 'Front lawn and the strip along the driveway. Mower available at the house.',
        status: 'requested',
        wasOpen: true,
        history: [ev('created', now - 3 * HOUR, ayesha, 'Open to gardeners nearby')],
      })
    );
  }
  // create() runs the save hook that fills claims for active bookings.
  for (const d of docs) await Booking.create(d);
}

module.exports = { seed };
