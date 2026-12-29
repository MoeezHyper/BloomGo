#!/usr/bin/env node
// Prepares the project on a new PC: npm run setup
// Installs the packages, creates backend/.env, downloads the local MongoDB and checks the
// Android tools. Uses only what comes with Node.js, so it works before anything is
// installed. Safe to run again: it never overwrites backend/.env or the database.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ROOT, BACKEND, FRONTEND, findSdk, readEnvFile, listAvds, connectedDevices } = require('./shared');

const MIN_NODE = require('../package.json').engines.node.replace(/[^\d.]/g, '');
const isWin = process.platform === 'win32';

const c = (code) => (s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const green = c('32');
const yellow = c('33');
const red = c('31');
const bold = c('1');
const step = (n, msg) => console.log(`\n${bold(`[${n}/5] ${msg}`)}`);
const ok = (msg) => console.log(`  ${green('OK')}  ${msg}`);
const warn = (msg) => console.log(`  ${yellow('!')}   ${msg}`);
const fail = (msg) => {
  console.log(`\n  ${red('Setup stopped:')} ${msg}\n`);
  process.exit(1);
};

function olderThan(version, minimum) {
  const a = version.split('.').map(Number);
  const b = minimum.split('.').map(Number);
  for (let i = 0; i < b.length; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) < b[i];
  return false;
}

function npmInstall(cwd) {
  // Under "npm run", npm_execpath is npm's own script: running it with node needs no shell.
  const npmCli = process.env.npm_execpath;
  const args = ['install', '--no-audit', '--no-fund'];
  const r = /\.c?js$/.test(npmCli || '')
    ? spawnSync(process.execPath, [npmCli, ...args], { cwd, stdio: 'inherit' })
    : spawnSync(`npm ${args.join(' ')}`, { cwd, stdio: 'inherit', shell: true });
  if (r.status !== 0) fail(`packages could not be installed in ${path.relative(ROOT, cwd)}/. Check the internet connection and the errors above, then run "npm run setup" again.`);
}

console.log(`\n${bold('Smart Home Gardening and Decoration System: setup')}`);

step(1, 'Checking Node.js');
if (olderThan(process.versions.node, MIN_NODE)) fail(`Node.js ${MIN_NODE} or newer is needed (this PC has ${process.versions.node}). Install the LTS version from https://nodejs.org, open a new terminal and run "npm run setup" again.`);
ok(`Node.js ${process.versions.node}`);

step(2, 'Installing packages (a few minutes the first time)');
npmInstall(BACKEND);
ok('API packages');
npmInstall(FRONTEND);
ok('App packages');

step(3, 'Settings file');
const envFile = path.join(BACKEND, '.env');
if (fs.existsSync(envFile)) ok('backend/.env already exists, left as it is');
else {
  fs.copyFileSync(path.join(BACKEND, '.env.example'), envFile);
  ok('Created backend/.env');
}
const settings = { ...readEnvFile(envFile), ...process.env };
if (!settings.GOOGLE_CLIENT_ID || !settings.GOOGLE_CLIENT_SECRET) warn('Google sign-in keys are empty: a local test page is used instead. To use real Google sign-in, copy backend/.env from the old PC.');

step(4, 'Database');
if (settings.MONGODB_URI) ok('Using the MongoDB set in backend/.env, nothing to download');
else {
  const r = spawnSync(process.execPath, ['src/scripts/localMongo.js', '--check'], { cwd: BACKEND, stdio: 'inherit' });
  if (r.status !== 0) fail('the local MongoDB is not ready. Follow the [mongo] message above, then run "npm run setup" again.');
  ok('Local MongoDB is ready');
}

step(5, 'Android (only needed for the phone app)');
const sdk = findSdk();
let android = false;
if (!sdk) {
  warn('Android SDK not found. Install Android Studio from https://developer.android.com/studio and open it once so it installs the SDK.');
  if (isWin) warn('If it is installed in another folder, set ANDROID_HOME to that folder and open a new terminal.');
} else {
  ok(`Android SDK: ${sdk}`);
  const avds = listAvds(sdk);
  const devices = connectedDevices(sdk);
  android = avds.length > 0 || devices.length > 0;
  if (avds.length) ok(`Emulator: ${avds.join(', ')}`);
  if (devices.length) ok(`Connected device: ${devices.join(', ')}`);
  if (!android) warn('No emulator yet. In Android Studio open Device Manager, choose Create virtual device, then Pixel 7a with an API 35 image.');
}

console.log(`\n${green(bold('Setup finished.'))} Next:`);
console.log(`  ${bold('npm start')}     start everything: database, API, web app (http://localhost:4000) and Android app${android ? '' : ' (once the Android step above is done)'}`);
console.log(`  ${bold('npm run web')}   only the web app, no emulator\n`);
