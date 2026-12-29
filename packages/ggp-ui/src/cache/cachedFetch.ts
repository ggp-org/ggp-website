export interface CachedFetchOptions<T> {
  /** Return cached value without revalidating while age <= freshTtlMs (default 120s). */
  freshTtlMs?: number;
  /** Serve stale cached value immediately and revalidate in background while age <= staleTtlMs (default 10m). */
  staleTtlMs?: number;
  /** Optional callback fired if background revalidation returns updated data. */
  onUpdate?: (fresh: T) => void;
}

interface CacheEntry<T> {
  savedAt: number;
  value: T;
}

const STORAGE_PREFIX = 'ggp-cache:v1:';
const MAX_STORED_BYTES = 750_000;
const DEFAULT_FRESH_TTL_MS = 120_000;
const DEFAULT_STALE_TTL_MS = 600_000;

const memCache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

function storageKey(kind: 'json' | 'text', url: string): string {
  return `${STORAGE_PREFIX}${kind}:${url}`;
}

function readEntry<T>(key: string): CacheEntry<T> | null {
  const fromMem = memCache.get(key);
  if (fromMem) {
    return fromMem as CacheEntry<T>;
  }
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.savedAt !== 'number' || !('value' in parsed)) {
      return null;
    }
    memCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function evictOldestStorageEntries(count = 6): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    const entries: { key: string; savedAt: number }[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (!k || !k.startsWith(STORAGE_PREFIX)) continue;
      try {
        const parsed = JSON.parse(window.sessionStorage.getItem(k) || '{}') as { savedAt?: number };
        entries.push({ key: k, savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0 });
      } catch {
        entries.push({ key: k, savedAt: 0 });
      }
    }
    entries.sort((a, b) => a.savedAt - b.savedAt);
    for (const item of entries.slice(0, count)) {
      window.sessionStorage.removeItem(item.key);
    }
  } catch {
    // Ignore storage access errors
  }
}

function writeEntry<T>(key: string, value: T): CacheEntry<T> {
  const entry: CacheEntry<T> = { savedAt: Date.now(), value };
  memCache.set(key, entry);
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const serialized = JSON.stringify(entry);
      if (serialized.length <= MAX_STORED_BYTES) {
        try {
          window.sessionStorage.setItem(key, serialized);
        } catch {
          evictOldestStorageEntries(8);
          try {
            window.sessionStorage.setItem(key, serialized);
          } catch {
            // Keep in-memory cache only if storage quota remains full
          }
        }
      }
    } catch {
      // Ignore serialization/storage errors
    }
  }
  return entry;
}

/**
 * Synchronously peeks at a previously cached public JSON response (memory or sessionStorage).
 * Returns null on miss or if older than maxAgeMs.
 */
export function peekCachedJson<T>(url: string, maxAgeMs = DEFAULT_STALE_TTL_MS): T | null {
  const entry = readEntry<T>(storageKey('json', url));
  if (!entry) return null;
  if (Date.now() - entry.savedAt > maxAgeMs) return null;
  return entry.value;
}

async function fetchAndStore<T>(
  kind: 'json' | 'text',
  url: string,
  parse: (res: Response) => Promise<T>
): Promise<T> {
  const key = storageKey(kind, url);
  const existingFlight = inFlight.get(key);
  if (existingFlight) {
    return existingFlight as Promise<T>;
  }
  const promise = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      const data = await parse(res);
      writeEntry(key, data);
      return data;
    } finally {
      inFlight.delete(key);
    }
  })();
  inFlight.set(key, promise);
  return promise;
}

async function cachedFetchInternal<T>(
  kind: 'json' | 'text',
  url: string,
  parse: (res: Response) => Promise<T>,
  opts: CachedFetchOptions<T> = {}
): Promise<T> {
  const freshTtlMs = opts.freshTtlMs ?? DEFAULT_FRESH_TTL_MS;
  const staleTtlMs = Math.max(freshTtlMs, opts.staleTtlMs ?? DEFAULT_STALE_TTL_MS);
  const key = storageKey(kind, url);
  const cached = readEntry<T>(key);
  const age = cached ? Date.now() - cached.savedAt : Number.POSITIVE_INFINITY;

  if (cached && age <= freshTtlMs) {
    return cached.value;
  }

  if (cached && age <= staleTtlMs) {
    // Stale-while-revalidate: return cached immediately and refresh silently in background.
    fetchAndStore(kind, url, parse)
      .then((fresh) => {
        opts.onUpdate?.(fresh);
      })
      .catch(() => {
        // Keep stale cache if background refresh fails (e.g., offline or 429)
      });
    return cached.value;
  }

  try {
    return await fetchAndStore(kind, url, parse);
  } catch (err) {
    // Graceful fallback to expired cache if upstream returns 429/5xx
    if (cached) {
      return cached.value;
    }
    throw err;
  }
}

/**
 * Fetches public read-only JSON with short-lived memory + sessionStorage SWR caching
 * and concurrent in-flight request deduplication.
 */
export function cachedFetchJson<T>(url: string, opts?: CachedFetchOptions<T>): Promise<T> {
  return cachedFetchInternal('json', url, (res) => res.json() as Promise<T>, opts);
}

/**
 * Fetches public read-only text (e.g., .kif rulesheets, .xsl stylesheets, .js UIs)
 * with short-lived memory + sessionStorage SWR caching and in-flight deduplication.
 */
export function cachedFetchText(url: string, opts?: CachedFetchOptions<string>): Promise<string> {
  return cachedFetchInternal('text', url, (res) => res.text(), opts);
}

/**
 * Clears in-memory and sessionStorage GGP cache entries (primarily for tests).
 */
export function clearGgpCache(): void {
  memCache.clear();
  inFlight.clear();
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) toRemove.push(k);
      }
      for (const k of toRemove) window.sessionStorage.removeItem(k);
    } catch {
      // Ignore
    }
  }
}
