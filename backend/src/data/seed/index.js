// Fills an empty database with demo data. Runs on every API start and after
// `npm run reset-db`; each step only seeds when its own collection is empty.
const User = require('../../models/User');
const { buildSeedUsers } = require('../seedUsers');

// Module seeders (bookings, decor, gifts): each exports async seed({ users }).
const MODULES = ['bookings', 'decor', 'gifts'];

async function seedAll({ log = console.log } = {}) {
  if ((await User.estimatedDocumentCount()) === 0) {
    await User.insertMany(await buildSeedUsers());
    log('[seed] Created the demo accounts.');
  }
  const users = await User.find().sort({ createdAt: 1 });
  for (const name of MODULES) {
    try {
      await require(`./${name}`).seed({ users });
    } catch (e) {
      console.error(`[seed] ${name} demo data failed: ${e.message}`);
    }
  }
}

module.exports = { seedAll };
