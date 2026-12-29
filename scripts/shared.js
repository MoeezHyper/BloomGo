// Helpers used by both dev.js (npm start) and setup.js (npm run setup).
// Only Node.js built-ins: setup.js runs before any package is installed.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BACKEND = path.join(ROOT, 'backend');
const FRONTEND = path.join(ROOT, 'frontend');
const isWin = process.platform === 'win32';
const exe = (name) => (isWin ? `${name}.exe` : name);

function findSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    isWin && 'D:\\sdk',
    isWin && process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
    process.platform === 'darwin' && path.join(os.homedir(), 'Library', 'Android', 'sdk'),
    path.join(os.homedir(), 'Android', 'Sdk'),
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(path.join(p, 'platform-tools')));
}

const adbPath = (sdk) => path.join(sdk, 'platform-tools', exe('adb'));
const emulatorPath = (sdk) => path.join(sdk, 'emulator', exe('emulator'));

// Some setups keep AVDs outside the user profile; only point there if it exists.
function androidEnv(sdk, base = process.env) {
  const env = { ...base };
  if (!sdk) return env;
  env.ANDROID_HOME = sdk;
  env.ANDROID_SDK_ROOT = sdk;
  if (!env.ANDROID_AVD_HOME && isWin && fs.existsSync('D:\\.android\\avd')) env.ANDROID_AVD_HOME = 'D:\\.android\\avd';
  return env;
}

function connectedDevices(sdk, env = androidEnv(sdk)) {
  const out = spawnSync(adbPath(sdk), ['devices'], { encoding: 'utf8', env }).stdout || '';
  return out
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter(([serial, state]) => serial && state === 'device')
    .map(([serial]) => serial);
}

function listAvds(sdk, env = androidEnv(sdk)) {
  const out = spawnSync(emulatorPath(sdk), ['-list-avds'], { encoding: 'utf8', env }).stdout || '';
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('INFO'));
}

// Minimal KEY=VALUE reader for backend/.env.
function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2].replace(/^['"]|['"]$/g, '')])
  );
}

module.exports = { ROOT, BACKEND, FRONTEND, findSdk, adbPath, emulatorPath, androidEnv, connectedDevices, listAvds, readEnvFile };
