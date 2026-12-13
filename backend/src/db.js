// MongoDB connection (mongoose). Local development uses the MongoDB that `npm start`
// runs on port 27017; set MONGODB_URI in backend/.env for Atlas or an installed server.
const mongoose = require('mongoose');
const { MONGODB_URI } = require('./config');

const RETRY_MS = 3000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Never print the password part of a connection string.
const safeUri = (uri) => uri.replace(/\/\/([^@/]+)@/, '//***@');

async function connect({ retries = Infinity } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
      if (attempt > 1) console.log('[db] Connected to MongoDB.');
      return mongoose.connection;
    } catch (e) {
      if (attempt >= retries) throw e;
      if (attempt === 1 || attempt % 10 === 0) {
        console.error(`[db] Can't reach MongoDB at ${safeUri(MONGODB_URI)} (${e.message.split('\n')[0]}).`);
        console.error('[db] Start everything with "npm start" from the project folder, or set MONGODB_URI in backend/.env. Retrying…');
      }
      await sleep(RETRY_MS);
    }
  }
}

module.exports = { connect, mongoose, safeUri };
