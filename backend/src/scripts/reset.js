// npm run reset-db: wipes the database and uploaded photos, then re-creates the demo
// data. Safe while the app is running; everyone just needs to sign in again.
const fs = require('fs');
const path = require('path');
const { UPLOAD_DIR } = require('../config');
const db = require('../db');
const { seedAll } = require('../data/seed');

// Register every model so its indexes are rebuilt after the drop.
const MODELS_DIR = path.join(__dirname, '..', 'models');
for (const f of fs.readdirSync(MODELS_DIR)) if (f.endsWith('.js')) require(path.join(MODELS_DIR, f));

async function main() {
  const conn = await db.connect({ retries: 3 });
  await conn.dropDatabase();
  console.log(`Database "${conn.name}" cleared.`);

  if (fs.existsSync(UPLOAD_DIR)) {
    for (const f of fs.readdirSync(UPLOAD_DIR)) fs.rmSync(path.join(UPLOAD_DIR, f), { recursive: true, force: true });
    console.log('Uploaded photos removed.');
  }

  await conn.syncIndexes();
  await seedAll();
  console.log('Demo data restored. Demo logins: sara@demo.com / ali@demo.com / hina@demo.com (Demo12), admin@shgds.app (Admin1)');
  await db.mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(`Reset failed: ${e.message}`);
  await db.mongoose.disconnect().catch(() => {});
  process.exit(1);
});
