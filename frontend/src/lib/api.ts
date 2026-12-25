import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { accessDenied, getToken, sessionExpired } from './session';

const PORT = 4000;

// The dev script sets EXPO_PUBLIC_API_URL (localhost via adb reverse). Otherwise
// fall back to the machine running Metro, which also works on a real phone.
function resolveBaseUrl() {
  // In the browser the API is on the same machine: the same origin when the backend
  // serves the built web app (port 4000), otherwise port 4000 on the page's host.
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
    const { protocol, hostname, port, origin } = window.location;
    return port === String(PORT) ? origin : `${protocol}//${hostname}:${PORT}`;
  }
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host && host !== 'localhost' && host !== '127.0.0.1') return `http://${host}:${PORT}`;
  return Platform.OS === 'android' ? `http://10.0.2.2:${PORT}` : `http://localhost:${PORT}`;
}

export const API_URL = resolveBaseUrl();

export class ApiError extends Error {
  status: number;
  // Machine-readable reason from the API, when it gives one (e.g. 'suspended').
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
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
      throw new ApiError(__DEV__ ? `Couldn't upload to the server at ${API_URL}. Please check your connection and try again.` : "Couldn't upload your photos. Please check your connection and try again.", 0);
    }
  }
  try {
    const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extraHeaders };
    // Saving gets longer than loading: giving up on a save leaves people unsure whether it went through.
    const res = await fetchWhole(url, { method, headers, body: body ? JSON.stringify(body) : undefined }, method === 'GET' ? 12000 : 20000);
    return { res, token };
  } catch {
    // The server address only helps while developing; people using the app get plain wording.
    throw new ApiError(__DEV__ ? `Can't reach the server at ${API_URL}. Make sure the backend is running.` : "Can't reach the server right now. Please check your connection and try again.", 0);
  }
}

// fetch with one time limit for the whole reply. Without it, a reply that stalls after its first
// bytes would keep a screen loading for ever. If only the body is lost, json() fails.
async function fetchWhole(url: string, init: RequestInit, ms: number): Promise<Reply> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('Timed out'));
    }, ms);
  });
  try {
    const res = await Promise.race([fetch(url, { ...init, signal: controller.signal }), late]);
    const text = await Promise.race([res.text(), late]).catch(() => null);
    return {
      ok: res.ok,
      status: res.status,
      headers: res.headers,
      json: async () => {
        if (text === null) throw new Error('Reply lost');
        return JSON.parse(text);
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

// A reply cut off by a dropped connection must not pass for an empty one.
async function readReply(res: Reply): Promise<any> {
  try {
    return await res.json();
  } catch {
    throw new ApiError('The connection dropped before the reply arrived. Please check your connection and try again.', 0);
  }
}

async function fail(res: Reply, token: string | null): Promise<never> {
  const data = await res.json().catch(() => ({}));
  // The session ended elsewhere (password changed, account suspended): sign out here too.
  // A 403 only ends the session when the API says the account is suspended (other 403s
  // mean "not allowed here"). Only the token this request used, so a late reply from an
  // earlier session can't sign out a newer one.
  if (token && token === getToken() && (res.status === 401 || (res.status === 403 && data.code === 'suspended'))) {
    sessionExpired(data.code === 'suspended' ? 'suspended' : 'ended');
  } else if (token && token === getToken() && res.status === 403) {
    accessDenied();
  }
  throw new ApiError(data.error || 'Something went wrong. Please try again.', res.status, data.code);
}

export async function api<T = any>(path: string, { method = 'GET', body, query }: Options = {}): Promise<T> {
  const changed = () => {
    if (method.toUpperCase() !== 'GET') onMutation?.(path, method);
  };
  try {
    const { res, token } = await request(buildUrl(path, query), method, body);
    if (!res.ok) return await fail(res, token);
    const data = (await readReply(res)) as T;
    changed();
    return data;
  } catch (e) {
    // No reply doesn't mean nothing was saved: refresh the cached lists so they show what was.
    if (e instanceof ApiError && e.status === 0) changed();
    throw e;
  }
}

// Conditional GET used by the cache: sends If-None-Match and reports 304s.
export async function apiGet<T>(path: string, query: Options['query'], etag: string | null): Promise<{ data: T | undefined; etag: string | null; notModified: boolean }> {
  const { res, token } = await request(buildUrl(path, query), 'GET', undefined, etag ? { 'If-None-Match': etag } : undefined);
  if (res.status === 304) return { data: undefined, etag, notModified: true };
  if (!res.ok) return fail(res, token);
  const data = (await readReply(res)) as T;
  return { data, etag: res.headers?.get('etag') ?? null, notModified: false };
}

type Reply = { ok: boolean; status: number; json: () => Promise<any>; headers?: { get(name: string): string | null } };

// Photo uploads. Not XMLHttpRequest: on Android it reports progress byte by byte, which made a
// normal photo take minutes. fetch leaves the Content-Type out so it can add the form's boundary.
async function sendForm(url: string, method: string, form: FormData, token: string | null): Promise<Reply> {
  return fetchWhole(url, { method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form }, 90000);
}

// Adds a picked photo to an upload form. The browser needs the real File (or a Blob read from the
// picker's blob/data URI). Native fetch takes a file part it can read the bytes of.
export async function appendPhoto(form: FormData, field: string, asset: { uri: string; file?: Blob | null; mimeType?: string | null }, name: string) {
  if (Platform.OS === 'web') {
    const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
    form.append(field, blob, name);
    return;
  }
  const file = new File(asset.uri);
  form.append(field, { name, type: asset.mimeType || 'image/jpeg', bytes: () => file.bytes() } as any);
}

// Bump when the photos in backend/public/images change, so browsers and phones drop their cached copies.
const PHOTO_VERSION = 2;

export const imageUrl = (path?: string | null) => {
  if (!path) return undefined;
  if (path.startsWith('http')) return path;
  return `${API_URL}${path}${path.startsWith('/images/') ? `?v=${PHOTO_VERSION}` : ''}`;
};

// Catalogue photos come in two sizes: the card size (/images/flowers/rose.jpg) and a 1920px one
// (/images/flowers/large/rose.webp) for banners. Uploaded photos have one size and pass through.
export const largeImageUrl = (path?: string | null) =>
  imageUrl(path)?.replace(/(\/images\/(?:flowers|hero)\/)([\w-]+)\.jpg/, '$1large/$2.webp');

export const heroImage = (name: 'butchart' | 'container' | 'cottage' | 'flowergarden' | 'garden' | 'greenhouse' | 'keukenhof' | 'rosegarden' | 'shalimar') =>
  imageUrl(`/images/hero/${name}.jpg`)!;
