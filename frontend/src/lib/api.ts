import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { getToken, sessionExpired } from './session';

const PORT = 4000;

// The dev script sets EXPO_PUBLIC_API_URL (localhost via adb reverse). Otherwise
// fall back to the machine running Metro, which also works on a real phone.
function resolveBaseUrl() {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host && host !== 'localhost' && host !== '127.0.0.1') return `http://${host}:${PORT}`;
  return Platform.OS === 'android' ? `http://10.0.2.2:${PORT}` : `http://localhost:${PORT}`;
}

export const API_URL = resolveBaseUrl();

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// body: a plain object (sent as JSON) or FormData (photo uploads, sent as multipart).
type Options = { method?: string; body?: unknown; query?: Record<string, string | number | boolean | undefined | null> };

function buildUrl(path: string, query?: Options['query']) {
  let url = `${API_URL}/api${path}`;
  if (query) {
    const qs = Object.entries(query)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');
    if (qs) url += `?${qs}`;
  }
  return url;
}

// Called after every successful non-GET request (lib/cache.ts uses it to invalidate).
let onMutation: ((path: string, method: string) => void) | null = null;
export const setMutationListener = (fn: typeof onMutation) => {
  onMutation = fn;
};

async function request(url: string, method: string, body: unknown, extraHeaders?: Record<string, string>): Promise<{ res: Reply; token: string | null }> {
  const token = getToken();
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (isForm) {
    try {
      return { res: await sendForm(url, method, body as FormData, token), token };
    } catch {
      throw new ApiError(`Couldn't upload to the server at ${API_URL}. Please check your connection and try again.`, 0);
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extraHeaders },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    return { res, token };
  } catch {
    throw new ApiError(`Can't reach the server at ${API_URL}. Make sure the backend is running.`, 0);
  } finally {
    clearTimeout(timer);
  }
}

async function fail(res: Reply, token: string | null): Promise<never> {
  const data = await res.json().catch(() => ({}));
  // The session ended elsewhere (password changed, account suspended): sign out here too.
  if (token && res.status === 401 && token === getToken()) sessionExpired();
  throw new ApiError(data.error || 'Something went wrong. Please try again.', res.status);
}

export async function api<T = any>(path: string, { method = 'GET', body, query }: Options = {}): Promise<T> {
  const { res, token } = await request(buildUrl(path, query), method, body);
  if (!res.ok) return fail(res, token);
  const data = await res.json().catch(() => ({}));
  if (method.toUpperCase() !== 'GET') onMutation?.(path, method);
  return data as T;
}

// Conditional GET used by the cache: sends If-None-Match and reports 304s.
export async function apiGet<T>(path: string, query: Options['query'], etag: string | null): Promise<{ data: T | undefined; etag: string | null; notModified: boolean }> {
  const { res, token } = await request(buildUrl(path, query), 'GET', undefined, etag ? { 'If-None-Match': etag } : undefined);
  if (res.status === 304) return { data: undefined, etag, notModified: true };
  if (!res.ok) return fail(res, token);
  const data = (await res.json().catch(() => ({}))) as T;
  return { data, etag: res.headers?.get('etag') ?? null, notModified: false };
}

type Reply = { ok: boolean; status: number; json: () => Promise<any>; headers?: { get(name: string): string | null } };

// The global fetch (expo/fetch) can't send React Native file parts ({ uri, name, type }),
// so photo uploads go through XMLHttpRequest, which reads the files natively.
function sendForm(url: string, method: string, form: FormData, token: string | null): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.timeout = 60000;
    xhr.onload = () => resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json: async () => JSON.parse(xhr.responseText) });
    xhr.onerror = () => reject(new Error('network'));
    xhr.ontimeout = () => reject(new Error('timeout'));
    xhr.send(form);
  });
}

export const imageUrl = (path?: string | null) => (path ? (path.startsWith('http') ? path : `${API_URL}${path}`) : undefined);

export const heroImage = (name: 'butchart' | 'container' | 'cottage' | 'flowergarden' | 'garden' | 'greenhouse' | 'keukenhof' | 'rosegarden' | 'shalimar') =>
  `${API_URL}/images/hero/${name}.jpg`;
