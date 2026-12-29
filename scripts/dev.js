#!/usr/bin/env node
// One command to start everything: boots the Android emulator (if nothing is connected),
// starts a local MongoDB (unless backend/.env points at another one), starts the API
// with auto-reload, builds the web app if it changed (the API serves it), then launches
// Expo on the device.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { BACKEND, FRONTEND, findSdk, adbPath, emulatorPath, androidEnv, connectedDevices, listAvds, readEnvFile } = require('./shared');

const API_PORT = Number(process.env.PORT) || 4000;
const MONGO_PORT = 27017;
const emulatorOnly = process.argv.includes('--emulator-only');
// --web: no phone needed. Builds the web app and serves it with the API on one address.
const webOnly = process.argv.includes('--web');
const isWin = process.platform === 'win32';

const c = (code) => (s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const green = c('32');
const dim = c('2');
const bold = c('1');
const yellow = c('33');
const red = c('31');
const log = (msg) => console.log(`${green('◆')} ${msg}`);

const SDK = findSdk();
const ADB = SDK && adbPath(SDK);
const EMULATOR = SDK && emulatorPath(SDK);
const rawPath = process.env.PATH || process.env.Path || '';
const extraPaths = [
  path.join(FRONTEND, 'node_modules', '.bin'),
  isWin && 'C:\\Program Files\\nodejs',
  SDK && path.join(SDK, 'platform-tools'),
  SDK && path.join(SDK, 'emulator'),
].filter(Boolean);

const env = androidEnv(SDK);
const fullPath = [...extraPaths, rawPath].join(path.delimiter);
env.PATH = fullPath;
env.Path = fullPath;

// A MongoDB connection string in backend/.env (Atlas, or an installed server) wins.
const customMongo = !!(process.env.MONGODB_URI || readEnvFile(path.join(BACKEND, '.env')).MONGODB_URI);

const run = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', env });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensureDevice() {
  if (!SDK) {
    console.log(yellow('! Android SDK not found. Set ANDROID_HOME, or start an emulator from Android Studio.'));
    return null;
  }
  let devices = connectedDevices(SDK, env);
  if (devices.length) {
    log(`Using connected device ${bold(devices[0])}`);
    return devices[0];
  }
  const avds = listAvds(SDK, env);
  if (!avds.length) {
    console.log(yellow('! No Android Virtual Device found. Create one in Android Studio → Device Manager.'));
    return null;
  }
  const avd = process.env.AVD && avds.includes(process.env.AVD) ? process.env.AVD : avds[0];
  log(`Booting emulator ${bold(avd)} …`);
  spawn(EMULATOR, ['-avd', avd, '-netdelay', 'none', '-netspeed', 'full'], { detached: true, stdio: 'ignore', env }).unref();

  const started = Date.now();
  while (Date.now() - started < 300000) {
    await sleep(2000);
    devices = connectedDevices(SDK, env);
    if (devices.length) {
      const booted = (run(ADB, ['-s', devices[0], 'shell', 'getprop', 'sys.boot_completed']).stdout || '').trim();
      if (booted === '1') {
        log(`Emulator ready ${dim(`(${Math.round((Date.now() - started) / 1000)}s)`)}`);
        await sleep(1500);
        return devices[0];
      }
    }
    process.stdout.write(dim('.'));
  }
  console.log(red('\n! Emulator did not finish booting in 5 minutes.'));
  return null;
}

function portInUse(port) {
  return new Promise((resolve) => {
    const s = net.createServer().once('error', () => resolve(true)).once('listening', () => s.close(() => resolve(false))).listen(port, '0.0.0.0');
  });
}

function prefixPipe(stream, out, prefix, filter = () => true) {
  let buf = '';
  stream.on('data', (d) => {
    buf += d;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    lines.filter(filter).forEach((l) => out.write(prefix + l + '\n'));
  });
}

function portOpen(port) {
  return new Promise((resolve) => {
    const sock = net.connect(port, '127.0.0.1');
    sock.once('connect', () => (sock.destroy(), resolve(true)));
    sock.once('error', () => resolve(false));
  });
}

// Local MongoDB with zero setup: a real mongod (downloaded once, then cached) keeping
// its data in .mongo-data/. Skipped when backend/.env sets MONGODB_URI or when something
// already listens on 27017 (an installed MongoDB, or another run of this script).
async function startLocalMongo() {
  if (customMongo) {
    log('Using the MongoDB set in backend/.env (MONGODB_URI)');
    return null;
  }
  if (await portOpen(MONGO_PORT)) {
    log(`MongoDB already running on port ${MONGO_PORT} — reusing it`);
    return null;
  }
  if (!fs.existsSync(path.join(BACKEND, 'node_modules', 'mongodb-memory-server'))) {
    log('Installing backend dependencies…');
    spawnSync('npm install', { cwd: BACKEND, stdio: 'inherit', shell: true, env });
  }
  log('Starting local MongoDB…');
  const child = spawn(process.execPath, ['src/scripts/localMongo.js'], { cwd: BACKEND, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  // The download reports progress constantly; show it every 10%.
  let shownTenth = -1;
  const mongoLine = (l) => {
    const pct = /Downloading MongoDB.*?([\d.]+)%/.exec(l);
    if (!pct) return !/^\[mongo\] Local MongoDB ready/.test(l);
    const tenth = Math.floor(Number(pct[1]) / 10);
    if (tenth === shownTenth) return false;
    shownTenth = tenth;
    return true;
  };
  prefixPipe(child.stdout, process.stdout, yellow('[mongo] '), mongoLine);
  prefixPipe(child.stderr, process.stderr, yellow('[mongo] '));
  const started = Date.now();
  // The first run downloads MongoDB, which can take a few minutes on a slow connection.
  while (Date.now() - started < 15 * 60 * 1000) {
    if (await portOpen(MONGO_PORT)) {
      log(`MongoDB ready on port ${MONGO_PORT} ${dim('(data in .mongo-data/)')}`);
      return child;
    }
    if (child.exitCode !== null) break;
    await sleep(1000);
  }
  console.log(red('! MongoDB did not start. See the [mongo] lines above, or set MONGODB_URI in backend/.env.'));
  process.exit(1);
}

// Stops a helper process and anything it started (mongod).
function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (isWin) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGINT');
}

async function startBackend() {
  if (await portInUse(API_PORT)) {
    const ok = await fetch(`http://localhost:${API_PORT}/api/health`).then((r) => r.ok).catch(() => false);
    if (ok) {
      log(`API already running on port ${API_PORT} — reusing it`);
      return null;
    }
    console.log(red(`! Port ${API_PORT} is used by another program. Free it, or pick another port: $env:PORT="5000"; npm start (PowerShell) / PORT=5000 npm start (bash).`));
    process.exit(1);
  }
  if (!fs.existsSync(path.join(BACKEND, 'node_modules'))) {
    log('Installing backend dependencies…');
    spawnSync('npm install', { cwd: BACKEND, stdio: 'inherit', shell: true });
  }
  // Our own watcher instead of node --watch: only backend/src changes restart the API
  // (uploads and backend/data/.jwt-secret must not), and the old process is fully stopped
  // before the new one binds the port.
  const api = { child: null, killed: false };
  const launch = () => {
    const child = spawn(process.execPath, ['src/server.js'], {
      cwd: BACKEND,
      // GOOGLE_LOCAL_TEST: the offline Google stand-in, used only while Google isn't configured.
      env: { ...env, PORT: String(API_PORT), GOOGLE_LOCAL_TEST: env.GOOGLE_LOCAL_TEST ?? '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    // The web app's address is logged by this script once its build is done.
    prefixPipe(child.stdout, process.stdout, green('[api] '), (l) => !/^\s+Web app:/.test(l));
    prefixPipe(child.stderr, process.stderr, green('[api] '));
    child.on('exit', (code) => {
      if (code && !child.restarting && !api.killed) console.log(red(`[api] exited with code ${code} — will restart when you save a file in backend/src`));
    });
    api.child = child;
  };
  let timer = null;
  fs.watch(path.join(BACKEND, 'src'), { recursive: true }, (_event, file) => {
    if (api.killed || !file || !/\.(js|json)$/.test(file)) return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      console.log(green('[api] ') + dim(`${file} changed — restarting`));
      const old = api.child;
      if (old && old.exitCode === null) {
        old.restarting = true;
        const exited = new Promise((r) => old.once('exit', r));
        old.kill();
        await exited;
      }
      launch();
    }, 300);
  });
  launch();
  return {
    get killed() {
      return api.killed;
    },
    kill() {
      api.killed = true;
      api.child?.kill();
    },
  };
}

function installApp() {
  if (fs.existsSync(path.join(FRONTEND, 'node_modules'))) return;
  log('Installing app dependencies…');
  spawnSync(isWin ? 'npm.cmd install' : 'npm install', { cwd: FRONTEND, stdio: 'inherit', shell: true, env });
}

// True when frontend/dist is missing or older than the app's code.
function webBuildOutdated() {
  const built = fs.statSync(path.join(FRONTEND, 'dist', 'index.html'), { throwIfNoEntry: false })?.mtimeMs;
  if (!built) return true;
  const newer = (p) => {
    const st = fs.statSync(p, { throwIfNoEntry: false });
    if (!st) return false;
    return st.isDirectory() ? fs.readdirSync(p).some((name) => newer(path.join(p, name))) : st.mtimeMs > built;
  };
  return ['src', 'assets', 'app.json', 'package.json', '.env'].some((p) => newer(path.join(FRONTEND, p)));
}

function buildWeb() {
  log('Building the web app (about a minute)…');
  const expoBin = path.join(FRONTEND, 'node_modules', '.bin', isWin ? 'expo.cmd' : 'expo');
  const build = spawn(`"${expoBin}" export --platform web --output-dir dist`, { cwd: FRONTEND, stdio: ['ignore', 'pipe', 'pipe'], shell: true, env });
  // Errors and the final line matter; the long list of exported files doesn't.
  const wanted = (l) => l.trim() && !/^(_expo|assets|node_modules|›|\s)|\(\d[\d.]* ?[kKM]?i?B\)|Bundling|^Starting Metro/.test(l);
  prefixPipe(build.stdout, process.stdout, dim('[web] '), wanted);
  prefixPipe(build.stderr, process.stderr, dim('[web] '));
  return new Promise((resolve) => {
    build.once('error', () => resolve(false));
    build.once('close', (code) => resolve(code === 0));
  });
}

// Web mode: MongoDB + API, then a fresh web build served by the API at http://localhost:4000.
async function startWeb() {
  installApp();
  if (!(await buildWeb())) {
    console.log(red('Web build failed. See the errors above.'));
    process.exit(1);
  }
  const mongo = await startLocalMongo();
  const backend = await startBackend();
  const url = `http://localhost:${API_PORT}`;
  log(`Web app ready at ${bold(url)}  ${dim('(Ctrl+C to stop)')}`);
  if (!process.argv.includes('--no-open')) spawn(isWin ? `start "" "${url}"` : process.platform === 'darwin' ? `open ${url}` : `xdg-open ${url}`, { shell: true, stdio: 'ignore', detached: true }).unref();
  const shutdown = () => {
    if (backend && !backend.killed) backend.kill();
    killTree(mongo);
  };
  process.on('SIGINT', () => {
    shutdown();
    process.exit(0);
  });
  process.on('exit', shutdown);
  await new Promise(() => {});
}

(async () => {
  console.log(`\n${bold('🌿 Smart Home Gardening and Decoration System')} ${dim('— dev')}\n`);
  if (webOnly) return void (await startWeb());
  const devicePromise = ensureDevice();
  if (emulatorOnly) return void (await devicePromise);

  installApp();
  // Built while the emulator boots, and only when the code changed since the last build.
  const webPromise = webBuildOutdated() ? buildWeb() : Promise.resolve(true);
  const mongo = await startLocalMongo();
  const backend = await startBackend();
  const serial = await devicePromise;
  if (await webPromise) log(`Web app at ${bold(`http://localhost:${API_PORT}`)}`);
  else console.log(yellow('! The web app could not be built (see the [web] lines above). The Android app still starts.'));

  // Tunnel the API port to the device (emulator or USB phone) so the app can use
  // localhost — more reliable than 10.0.2.2 and unaffected by the host firewall.
  let apiUrl = `http://10.0.2.2:${API_PORT}`;
  if (serial && run(ADB, ['-s', serial, 'reverse', `tcp:${API_PORT}`, `tcp:${API_PORT}`]).status === 0) {
    apiUrl = `http://localhost:${API_PORT}`;
    run(ADB, ['-s', serial, 'reverse', 'tcp:8081', 'tcp:8081']);
  }
  log(`App will call the API at ${bold(apiUrl)}`);

  // Tunnels can be dropped (Expo's own adb setup, emulator restarts); keep re-applying them.
  if (apiUrl.includes('localhost')) {
    const ports = [API_PORT, 8081];
    setInterval(() => {
      const list = run(ADB, ['-s', serial, 'reverse', '--list']).stdout || '';
      for (const p of ports) if (!list.includes(`tcp:${p} tcp:${p}`)) run(ADB, ['-s', serial, 'reverse', `tcp:${p}`, `tcp:${p}`]);
    }, 5000).unref();
  }

  const expoBin = path.join(FRONTEND, 'node_modules', '.bin', isWin ? 'expo.cmd' : 'expo');
  const expoCmd = fs.existsSync(expoBin)
    ? `"${expoBin}" start ${serial ? '--android' : ''}`
    : `${isWin ? 'npx.cmd' : 'npx'} expo start ${serial ? '--android' : ''}`;
  log(`Starting Expo ${dim(`(${expoCmd})`)}\n`);
  const expoEnv = { ...env, EXPO_PUBLIC_API_URL: apiUrl };
  const expo = spawn(expoCmd, { cwd: FRONTEND, stdio: 'inherit', shell: true, env: expoEnv });

  let stopped = false;
  const shutdown = () => {
    if (stopped) return;
    stopped = true;
    if (backend && !backend.killed) backend.kill();
    killTree(mongo);
  };
  expo.on('exit', (code) => {
    shutdown();
    process.exit(code ?? 0);
  });
  process.on('SIGINT', () => {
    shutdown();
    process.exit(0);
  });
  process.on('exit', shutdown);
})();
