/**
 * Session cache for Morning Brief / dashboard progressive loads.
 * Keyed by path + filter suffix + Demo Mode so overlay names never leak across modes.
 */

export const DASH_CACHE_PREFIX = "askmike.dash.v2:";
export const BRIEF_CACHE_KIND = "morning-brief";
export const BRIEF_CACHE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export type DashCacheRecord = {
  v: 1;
  kind: string;
  suffix: string;
  demo: boolean;
  cachedAt: string;
  data: unknown;
};

export type DashCacheStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key?(index: number): string | null;
  length?: number;
};

export const DASH_CACHE_SESSION_KEY = "askmike.dash.session";

function memoryStore(): DashCacheStore {
  const map: Record<string, string> = {};
  const keys: string[] = [];
  return {
    getItem: function (key) {
      return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
    },
    setItem: function (key, value) {
      if (!Object.prototype.hasOwnProperty.call(map, key)) keys.push(key);
      map[key] = value;
    },
    removeItem: function (key) {
      delete map[key];
      const idx = keys.indexOf(key);
      if (idx >= 0) keys.splice(idx, 1);
    },
    key: function (index) {
      return keys[index] || null;
    },
    get length() {
      return keys.length;
    },
  };
}

let fallbackStore: DashCacheStore | null = null;

export function demoCacheFlag(): boolean {
  try {
    if (typeof document === "undefined") return false;
    return /(?:^|;\s*)mcubed-demo-mode=1(?:;|$)/.test(document.cookie);
  } catch {
    return false;
  }
}

export function dashCacheKey(kind: string, suffix: string, demoOn?: boolean) {
  const demo = demoOn == null ? demoCacheFlag() : !!demoOn;
  return DASH_CACHE_PREFIX + kind + ":" + (demo ? "demo" : "live") + ":" + String(suffix || "");
}

export function briefCacheKey(suffix: string, demoOn?: boolean) {
  return dashCacheKey(BRIEF_CACHE_KIND, suffix, demoOn);
}

export function getDashStore(): DashCacheStore | null {
  try {
    if (typeof sessionStorage !== "undefined") return sessionStorage;
  } catch {
    /* private mode */
  }
  if (!fallbackStore) fallbackStore = memoryStore();
  return fallbackStore;
}

export function readDashCache(
  key: string,
  maxAgeMs = BRIEF_CACHE_MAX_AGE_MS,
  store?: DashCacheStore | null,
  now = Date.now()
): DashCacheRecord | null {
  const bag = store === undefined ? getDashStore() : store;
  if (!bag) return null;
  try {
    const raw = bag.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DashCacheRecord;
    if (!parsed || parsed.v !== 1 || !parsed.data || !parsed.cachedAt) return null;
    const age = now - Date.parse(parsed.cachedAt);
    if (!Number.isFinite(age) || age < 0 || age > maxAgeMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeDashCache(
  key: string,
  kind: string,
  suffix: string,
  data: unknown,
  demoOn?: boolean,
  store?: DashCacheStore | null,
  now = new Date()
): DashCacheRecord | null {
  if (data == null || typeof data !== "object") return null;
  const rec: DashCacheRecord = {
    v: 1,
    kind: kind,
    suffix: String(suffix || ""),
    demo: demoOn == null ? demoCacheFlag() : !!demoOn,
    cachedAt: now.toISOString(),
    data: data,
  };
  const bag = store === undefined ? getDashStore() : store;
  if (!bag) return rec;
  try {
    bag.setItem(key, JSON.stringify(rec));
  } catch {
    /* quota */
  }
  return rec;
}

export function clearDashCache(key: string, store?: DashCacheStore | null) {
  const bag = store === undefined ? getDashStore() : store;
  if (!bag) return;
  try {
    bag.removeItem(key);
  } catch {
    /* ignore */
  }
}

function listStoreKeys(bag: DashCacheStore): string[] {
  const out: string[] = [];
  const len = typeof bag.length === "number" ? bag.length : 0;
  if (typeof bag.key === "function" && len) {
    for (let i = 0; i < len; i++) {
      const key = bag.key(i);
      if (key) out.push(key);
    }
    return out;
  }
  try {
    if (typeof sessionStorage !== "undefined" && bag === sessionStorage) {
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (key) out.push(key);
      }
    }
  } catch {
    /* ignore */
  }
  return out;
}

/** Wipe Brief / CRM / 360 session rows. Call on sign-out or tenant/role change. */
export function clearAllDashCache(store?: DashCacheStore | null) {
  const bag = store === undefined ? getDashStore() : store;
  if (!bag) return;
  const keys = listStoreKeys(bag);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (key === DASH_CACHE_SESSION_KEY || key.indexOf(DASH_CACHE_PREFIX) === 0) {
      try {
        bag.removeItem(key);
      } catch {
        /* ignore */
      }
    }
  }
}

export function dashCacheSessionStamp(user: {
  userId?: string | null;
  username?: string | null;
  tenantId?: string | null;
  tenantSelection?: string | null;
  isMaster?: boolean;
  allowedTabs?: string[] | null;
} | null): string {
  if (!user) return "";
  const tabs = Array.isArray(user.allowedTabs) ? user.allowedTabs.slice().sort().join(",") : "";
  return [
    user.userId || user.username || "",
    user.tenantId || "",
    user.tenantSelection || "",
    user.isMaster ? "1" : "0",
    tabs,
  ].join("|");
}

/** If the signed-in user / tenant / tabs changed, drop the previous session cache. */
export function bindDashCacheSession(stamp: string, store?: DashCacheStore | null) {
  const bag = store === undefined ? getDashStore() : store;
  if (!bag) return;
  let prev = "";
  try {
    prev = bag.getItem(DASH_CACHE_SESSION_KEY) || "";
  } catch {
    prev = "";
  }
  if (prev && prev !== stamp) clearAllDashCache(bag);
  if (!stamp) {
    clearAllDashCache(bag);
    return;
  }
  try {
    bag.setItem(DASH_CACHE_SESSION_KEY, stamp);
  } catch {
    /* quota */
  }
}
