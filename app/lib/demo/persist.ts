/** Cookie + localStorage for Master Demo Mode preference. Not a warehouse table. */

export const DEMO_COOKIE = "mcubed-demo-mode";
export const DEMO_STORAGE_KEY = "mcubed-demo-mode";

export function parseDemoFlag(raw: unknown): boolean {
  const v = String(raw == null ? "" : raw)
    .trim()
    .toLowerCase();
  return v === "1" || v === "true" || v === "on" || v === "yes";
}

export const DEMO_COOKIE_MAX_AGE = 31536000;

/** Persist "1" / "0". Never delete on off — a missing cookie lets a stale JWT snap back on. */
export function persistDemoMode(enabled: boolean) {
  const v = enabled ? "1" : "0";
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, v);
  } catch {
    /* ignore quota / private mode */
  }
  try {
    document.cookie =
      DEMO_COOKIE + "=" + v + "; Path=/; Max-Age=" + DEMO_COOKIE_MAX_AGE + "; SameSite=Lax";
  } catch {
    /* ignore */
  }
}

export function readStoredDemoMode(): boolean {
  try {
    if (parseDemoFlag(localStorage.getItem(DEMO_STORAGE_KEY))) return true;
  } catch {
    /* ignore */
  }
  return false;
}

function rawStoredDemoValue(): string | undefined {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw == null) return undefined;
    const text = String(raw).trim();
    return text || undefined;
  } catch {
    return undefined;
  }
}

function rawCookieDemoValue(): string | undefined {
  if (typeof document === "undefined") return undefined;
  try {
    const parts = String(document.cookie || "").split(";");
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i].trim();
      if (part.indexOf(DEMO_COOKIE + "=") === 0) {
        const raw = decodeURIComponent(part.slice(DEMO_COOKIE.length + 1)).trim();
        return raw || undefined;
      }
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

export function readCookieDemoMode(): boolean {
  return parseDemoFlag(rawCookieDemoValue());
}

/**
 * Raw cookie/storage value (`1` / `0`). Undefined when neither is set.
 * Cookie wins so the client matches server resolveMasterDemoMode.
 */
export function readRawClientDemoValue(): string | undefined {
  return rawCookieDemoValue() ?? rawStoredDemoValue();
}

/** Client first-paint hint so chrome does not flash Y&B before the session hydrates. */
export function readClientDemoMode(): boolean {
  return parseDemoFlag(readRawClientDemoValue());
}

/** Sign-out only. persistDemoMode still writes "0" instead of deleting. */
export function clearStoredDemoMode() {
  try {
    localStorage.removeItem(DEMO_STORAGE_KEY);
  } catch {
    /* ignore quota / private mode */
  }
  try {
    document.cookie = DEMO_COOKIE + "=; Path=/; Max-Age=0; SameSite=Lax";
    document.cookie = DEMO_COOKIE + "=; Path=/; Max-Age=0; SameSite=Lax; Secure";
  } catch {
    /* ignore */
  }
}
