const STORAGE_KEY = 'batocera_api_base_url';

function sanitizeBaseUrl(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

let cachedApiBase = '';
try {
  if (typeof window !== 'undefined') {
    const fromStorage = window.localStorage.getItem(STORAGE_KEY) || '';
    const fromEnv = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
    cachedApiBase = sanitizeBaseUrl(fromStorage || fromEnv);
  }
} catch {
  cachedApiBase = '';
}

const listeners = new Set<() => void>();

export function getApiBaseUrl(): string {
  return cachedApiBase;
}

export function setApiBaseUrl(raw: string): string {
  const clean = sanitizeBaseUrl(raw);
  cachedApiBase = clean;
  try {
    if (typeof window !== 'undefined') {
      if (clean) window.localStorage.setItem(STORAGE_KEY, clean);
      else window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  for (const fn of listeners) fn();
  return clean;
}

export function subscribeApiBaseUrl(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Prefixes relative `/api/...` paths with the configured HTTPS Node relay URL
 * (e.g. Cloudflare Tunnel / Tailscale Funnel / Caddy on the Freebox Debian VM).
 * When empty, returns the relative path unchanged (same-origin mode).
 */
export function apiUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return pathOrUrl;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  if (!pathOrUrl.startsWith('/api/')) return pathOrUrl;
  return cachedApiBase ? `${cachedApiBase}${pathOrUrl}` : pathOrUrl;
}
