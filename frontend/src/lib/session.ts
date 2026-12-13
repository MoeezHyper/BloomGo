// The signed-in session token: kept in memory for requests and in SecureStore so the
// app stays signed in across restarts.
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'shgds.token';
let token: string | null = null;
let loaded = false;

export async function loadToken() {
  if (!loaded) {
    token = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
    loaded = true;
  }
  return token;
}

export const getToken = () => token;

export async function setToken(next: string | null) {
  token = next;
  loaded = true;
  await (next ? SecureStore.setItemAsync(TOKEN_KEY, next) : SecureStore.deleteItemAsync(TOKEN_KEY)).catch(() => {});
}

// Called when the server rejects the token (expired, password changed, suspended).
let onExpired: (() => void) | null = null;
export const setSessionExpiredHandler = (fn: (() => void) | null) => {
  onExpired = fn;
};
export const sessionExpired = () => onExpired?.();
