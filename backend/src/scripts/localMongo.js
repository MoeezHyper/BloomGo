// Zero-setup local MongoDB for development: runs a real mongod (downloaded once by
// mongodb-memory-server) on port 27017 and keeps its data in .mongo-data/ at the repo
// root, so accounts and bookings survive restarts. Stays alive until stopped.
//   node src/scripts/localMongo.js           (npm start runs this for you)
//   node src/scripts/localMongo.js --check   (npm run setup: only download it and check it runs)
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// One fixed cache for the MongoDB download, however the script is started (npm start
// sets INIT_CWD to the repo root, which would otherwise move the cache).
process.env.MONGOMS_DOWNLOAD_DIR ||= path.join(__dirname, '..', '..', 'node_modules', '.cache', 'mongodb-memory-server');
const { MongoMemoryServer, MongoBinary } = require('mongodb-memory-server');

const PORT = Number(process.env.MONGO_PORT) || 27017;
const DB_PATH = path.join(__dirname, '..', '..', '..', '.mongo-data');

// A new PC can be missing something mongod needs, so try the program itself.
function checkBinary(file) {
  const r = spawnSync(file, ['--version'], { encoding: 'utf8', windowsHide: true });
  if (r.status === 0) return console.log(`[mongo] ${r.stdout.split(/\r?\n/)[0]}`);
  // 0xC0000135: a DLL is missing, on Windows the Visual C++ runtime.
  if (r.status === 0xc0000135) throw new Error('the Microsoft Visual C++ runtime is missing. Install https://aka.ms/vs/17/release/vc_redist.x64.exe');
  throw new Error(`the MongoDB server does not run on this PC (${r.error?.message || `exit code ${r.status}`}). Set MONGODB_URI in backend/.env to a MongoDB Atlas database instead`);
}

async function main() {
  fs.mkdirSync(DB_PATH, { recursive: true });

  // The first run downloads the MongoDB server (a few hundred MB), then it is cached.
  const timer = setTimeout(() => {
    console.log('[mongo] Downloading the MongoDB server for first-time setup. This happens once and can take a few minutes…');
  }, 1500);
  const binary = await MongoBinary.getPath();
  clearTimeout(timer);
  if (process.argv.includes('--check')) return checkBinary(binary);

  const server = await MongoMemoryServer.create({
    instance: { port: PORT, ip: '127.0.0.1', dbPath: DB_PATH, storageEngine: 'wiredTiger', launchTimeout: 60000 },
  });
  console.log(`[mongo] Local MongoDB ready at ${server.getUri()} (data in .mongo-data/)`);

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await server.stop({ doCleanup: false }).catch(() => {});
    process.exit(0);
  };
  // If mongod goes away (e.g. Stop_Server.bat), exit too.
  server.instanceInfo?.instance.once('instanceClosed', () => {
    if (!stopping) {
      console.log('[mongo] MongoDB stopped.');
      process.exit(1);
    }
  });
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('SIGBREAK', stop);
  // Keep the process alive.
  setInterval(() => {}, 1 << 30);
}

main().catch((e) => {
  console.error(`[mongo] Could not start the local MongoDB: ${e.message}`);
  if (/address already in use|EADDRINUSE/i.test(e.message)) console.error(`[mongo] Something else is using port ${PORT}.`);
  process.exit(1);
});
