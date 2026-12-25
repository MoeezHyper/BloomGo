// "Continue with Google" through the browser, so it works in Expo Go: the API runs
// Google's sign-in, verifies the person and keeps the outcome under our random state.
// The app link only carries that state back; the outcome is collected from the API.
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { API_URL } from './api';
import type { User } from './types';

export class GoogleCancelled extends Error {
  constructor() {
    super('Google sign-in was cancelled.');
  }
}

export type GoogleOutcome = { token: string; user: User } | { needsProfile: true; ticket: string; email: string; name: string };
type Result = Partial<{ token: string; user: User; needsProfile: boolean; ticket: string; email: string; name: string; error: string; state: string }>;

// Single use, keyed by our state. Some Android browsers never hand the app link back,
// so this is also how a sign-in finishes after the browser tab is closed.
async function collectResult(state: string): Promise<Result | null> {
  try {
    const r = await fetch(`${API_URL}/api/auth/google/result?state=${encodeURIComponent(state)}`);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

// Browsers have crypto built in, so the web app makes its own random state. Asking the API
// first would delay opening Google's window past the click, and browsers block pop-ups
// that aren't opened straight from a click.
function webState() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function newState() {
  if (Platform.OS === 'web' && typeof globalThis.crypto?.getRandomValues === 'function') return webState();
  const begin = await fetch(`${API_URL}/api/auth/google/begin`, { method: 'POST' }).catch(() => null);
  if (!begin?.ok) throw new Error(`Can't reach the server at ${API_URL}. Make sure the backend is running.`);
  return ((await begin.json()) as { state: string }).state;
}

export async function googleSignIn(): Promise<GoogleOutcome> {
  // On the web this is the app's own /google-auth page, which hands the result to this window.
  const returnUrl = Linking.createURL('google-auth');
  const state = await newState();
  const start = `${API_URL}/api/auth/google/start?redirect=${encodeURIComponent(returnUrl)}&state=${state}`;
  try {
    // Without the proxy activity, closing the tab returns to this app rather than Expo Go's home.
    await WebBrowser.openAuthSessionAsync(start, returnUrl, { useProxyActivity: false });
  } catch (e: any) {
    if (e?.code === 'ERR_WEB_BROWSER_BLOCKED') throw new Error('Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.');
    throw e;
  }

  const result = await collectResult(state);
  if (!result) throw new GoogleCancelled();
  if (result.state !== state) throw new Error('Google sign-in could not be verified. Please try again.');
  if (result.error === 'access_denied') throw new GoogleCancelled();
  if (result.error === 'suspended') throw new Error('This account has been suspended. Contact support.');
  if (result.error) throw new Error('Google sign-in failed. Please try again.');
  if (result.needsProfile && result.ticket) return { needsProfile: true, ticket: result.ticket, email: result.email ?? '', name: result.name ?? '' };
  if (result.token && result.user) return { token: result.token, user: result.user };
  throw new Error('Google sign-in failed. Please try again.');
}
