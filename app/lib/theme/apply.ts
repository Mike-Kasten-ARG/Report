import { PUBLIC_LEGAL_PATHS, isPublicLegalPath } from "../legal/publicPaths";
import {
  APPEARANCE_STORAGE_KEY,
  appearanceTokens,
  applyAppearanceAttribute,
  normalizeAppearance,
  primaryButtonPaint,
  readStoredAppearance,
  type Appearance,
} from "./appearance";
import {
  COLOR_SCHEMES,
  cssHexVarName,
  cssVarName,
  DEFAULT_THEME_ID,
  getColorScheme,
  hexToRgbChannels,
  LOGIN_GATE_TOKENS,
  normalizeThemeId,
  THEME_TOKEN_KEYS,
  type ThemeId,
  type ThemeTokens,
} from "./schemes";

export const THEME_STORAGE_KEY = "mcubed-theme";
export const THEME_COOKIE = "mcubed-theme";

export function applyThemeTokens(tokens: ThemeTokens, root: HTMLElement) {
  for (let i = 0; i < THEME_TOKEN_KEYS.length; i++) {
    const key = THEME_TOKEN_KEYS[i];
    const hex = tokens[key];
    root.style.setProperty(cssVarName(key), hexToRgbChannels(hex));
    root.style.setProperty(cssHexVarName(key), hex);
  }
  const paint = primaryButtonPaint(tokens);
  root.style.setProperty("--m-btn-primary-bg", hexToRgbChannels(paint.bg));
  root.style.setProperty("--m-btn-primary-bg-hex", paint.bg);
  root.style.setProperty("--m-btn-primary-fg", hexToRgbChannels(paint.fg));
  root.style.setProperty("--m-btn-primary-fg-hex", paint.fg);
}

export function applyThemeToDocument(themeId: unknown, appearance?: Appearance) {
  if (typeof document === "undefined") return getColorScheme(themeId).id;
  const scheme = getColorScheme(themeId);
  const mode = normalizeAppearance(appearance == null ? readStoredAppearance() : appearance);
  const root = document.documentElement;
  applyAppearanceAttribute(root, mode);
  root.setAttribute("data-color-scheme", scheme.id);
  applyThemeTokens(appearanceTokens(mode, scheme.tokens), root);
  return scheme.id;
}

/** Keep /login and public legal pages on the default Ask Mike blue/cyan gate. */
export function applyLoginGateTheme() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  applyAppearanceAttribute(root, "dark");
  root.setAttribute("data-color-scheme", "login-gate");
  applyThemeTokens(LOGIN_GATE_TOKENS, root);
}

export function isLoginGatePath(pathname: string | null | undefined) {
  const path = String(pathname || "");
  return path.startsWith("/login") || isPublicLegalPath(path);
}

export function persistThemeLocally(themeId: ThemeId) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, themeId);
  } catch {
    /* ignore quota / private mode */
  }
  try {
    const maxAge = 60 * 60 * 24 * 365;
    document.cookie = THEME_COOKIE + "=" + themeId + "; Path=/; Max-Age=" + maxAge + "; SameSite=Lax";
  } catch {
    /* ignore */
  }
}

export function readStoredThemeId(): ThemeId {
  try {
    return normalizeThemeId(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME_ID;
  }
}

function bootstrapScript(): string {
  const map: Record<string, ThemeTokens> = {};
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    map[COLOR_SCHEMES[i].id] = COLOR_SCHEMES[i].tokens;
  }
  const keys = THEME_TOKEN_KEYS.slice();
  const paintById: Record<string, { bg: string; fg: string }> = {};
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    paintById[COLOR_SCHEMES[i].id] = primaryButtonPaint(COLOR_SCHEMES[i].tokens);
  }
  paintById["login-gate"] = primaryButtonPaint(LOGIN_GATE_TOKENS);
  return (
    "(function(){try{" +
    "var KEY=" +
    JSON.stringify(THEME_STORAGE_KEY) +
    ";var DEFAULT=" +
    JSON.stringify(DEFAULT_THEME_ID) +
    ";var KEYS=" +
    JSON.stringify(keys) +
    ";var THEMES=" +
    JSON.stringify(map) +
    ";var GATE=" +
    JSON.stringify(LOGIN_GATE_TOKENS) +
    ";function ch(h){h=String(h||'').replace('#','');if(h.length===3)h=h.charAt(0)+h.charAt(0)+h.charAt(1)+h.charAt(1)+h.charAt(2)+h.charAt(2);var n=parseInt(h,16);if(isNaN(n))return '0 0 0';return ((n>>16)&255)+' '+((n>>8)&255)+' '+(n&255)}" +
    "function v(k){if(k==='muted')return '--m-text-muted';if(k==='onAccent')return '--m-on-accent';if(k==='accent2')return '--m-accent-2';return '--m-'+k}" +
    "var LEGAL=" +
    JSON.stringify(PUBLIC_LEGAL_PATHS) +
    ";function isLegal(p){for(var i=0;i<LEGAL.length;i++){var x=LEGAL[i];if(p===x||p.indexOf(x+'/')===0)return true}return false}" +
    "var path='';try{path=location.pathname||''}catch(e){}" +
    "var id=DEFAULT;try{id=localStorage.getItem(KEY)||id}catch(e){}" +
    "var appear='dark';try{appear=localStorage.getItem(" +
    JSON.stringify(APPEARANCE_STORAGE_KEY) +
    ")||appear}catch(e){}" +
    "if(appear!=='light')appear='dark';" +
    "var gate=path.indexOf('/login')===0||isLegal(path);" +
    "var mode=gate?'dark':appear;" +
    "var t=gate?GATE:(THEMES[id]||THEMES[DEFAULT]);if(!t)return;" +
    "var r=document.documentElement;" +
    "if(gate||mode==='dark'){r.setAttribute('data-theme',mode);r.style.colorScheme=mode}" +
    "r.setAttribute('data-color-scheme',gate?'login-gate':(THEMES[id]?id:DEFAULT));" +
    "if(mode==='light'&&!gate)return;" +
    "for(var i=0;i<KEYS.length;i++){var k=KEYS[i];r.style.setProperty(v(k),ch(t[k]));r.style.setProperty(v(k)+'-hex',t[k])}" +
    "var PAINT=" +
    JSON.stringify(paintById) +
    ";var pid=gate?'login-gate':(THEMES[id]?id:DEFAULT);var p=PAINT[pid];" +
    "if(p){r.style.setProperty('--m-btn-primary-bg',ch(p.bg));r.style.setProperty('--m-btn-primary-bg-hex',p.bg);r.style.setProperty('--m-btn-primary-fg',ch(p.fg));r.style.setProperty('--m-btn-primary-fg-hex',p.fg)}" +
    "}catch(e){}})();"
  );
}

export const THEME_BOOTSTRAP_SCRIPT = bootstrapScript();
