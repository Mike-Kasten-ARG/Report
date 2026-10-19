export type ApiCall = {
  url: string;
  status: number;
  startedDateTime: string;
};

export type ConsoleLine = {
  type: string;
  text: string;
};

const IGNORE_CONSOLE = [
  "Download the React DevTools",
  "Failed to load resource: the server responded with a status of 404",
];

function isApiUrl(url: string): boolean {
  try {
    const u = new URL(url, "http://local");
    return u.pathname.indexOf("/api/") === 0 || u.pathname === "/api";
  } catch {
    return url.indexOf("/api/") >= 0;
  }
}

export function shouldIgnoreConsole(text: string): boolean {
  const value = String(text || "");
  for (let i = 0; i < IGNORE_CONSOLE.length; i++) {
    if (value.indexOf(IGNORE_CONSOLE[i]) >= 0) return true;
  }
  return false;
}

export function unexpectedApiStatuses(
  calls: ApiCall[],
  allow: number[]
): ApiCall[] {
  const allowed: Record<number, boolean> = { 0: false };
  for (let i = 0; i < allow.length; i++) allowed[allow[i]] = true;
  const bad: ApiCall[] = [];
  for (let i = 0; i < calls.length; i++) {
    if (!isApiUrl(calls[i].url)) continue;
    if (calls[i].status < 400) continue;
    if (allowed[calls[i].status]) continue;
    bad.push(calls[i]);
  }
  return bad;
}

export function isApiPath(url: string): boolean {
  return isApiUrl(url);
}

export const RAW_ERROR_RE = /API Error|This card could not load/i;
export const NOTICE_HINT_RE = /Choose one company in the (sidebar )?tenant picker/i;
export const PICK_ONE_RE = /Pick one tenant/i;
