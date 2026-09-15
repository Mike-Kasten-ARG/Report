const FALLBACK_APP_URL = "https://web-app-data.vercel.app";

export function appBaseUrl() {
  const raw = (process.env.NEXT_PUBLIC_APP_URL || FALLBACK_APP_URL).trim();
  if (!raw) return FALLBACK_APP_URL;
  return raw.replace(/\/+$/, "");
}

export function absoluteAppHref(path: string) {
  const base = appBaseUrl();
  const text = String(path || "").trim();
  if (!text) return base;
  if (text.indexOf("http://") === 0 || text.indexOf("https://") === 0) return text;
  return base + (text.charAt(0) === "/" ? text : "/" + text);
}
