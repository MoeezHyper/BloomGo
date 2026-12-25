// The signed-in session token: kept in memory for requests and in SecureStore so the
// app stays signed in across restarts.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// SecureStore has no web implementation, so the browser keeps the token in localStorage.
const store = Platform.OS === 'web'
  ? {
      getItemAsync: async (k: string) => globalThis.localStorage?.getItem(k) ?? null,
      setItemAsync: async (k: string, v: string) => globalThis.localStorage?.setItem(k, v),
      deleteItemAsync: async (k: string) => globalThis.localStorage?.removeItem(k),
    }
  : SecureStore;

const TOKEN_KEY = 'shgds.token';
let token: string | null = null;
let loaded = false;

export async function loadToken() {
  if (!loaded) {
    token = await store.getItemAsync(TOKEN_KEY).catch(() => null);
    loaded = true;
  }
  return token;
}

export const getToken = () => token;

export async function setToken(next: string | null) {
  token = next;
  loaded = true;
  await (next ? store.setItemAsync(TOKEN_KEY, next) : store.deleteItemAsync(TOKEN_KEY)).catch(() => {});
}

// Called when the server rejects the token: 'suspended' when an admin suspended the account,
// 'ended' when the session expired or the password was changed on another device.
export type SessionEndReason = 'suspended' | 'ended';
let onExpired: ((reason: SessionEndReason) => void) | null = null;
export const setSessionExpiredHandler = (fn: typeof onExpired) => {
  onExpired = fn;
};
export const sessionExpired = (reason: SessionEndReason) => onExpired?.(reason);

// Called when the server says this account can't do something. An admin may have changed its
// role since the app loaded, so AuthContext checks and switches to the new role's screens.
let onDenied: (() => void) | null = null;
export const setAccessDeniedHandler = (fn: typeof onDenied) => {
  onDenied = fn;
};
export const accessDenied = () => onDenied?.();
