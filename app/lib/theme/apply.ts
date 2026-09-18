import {
  CHROME_CONTRAST,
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

export function applyChromeContrastVars(root: HTMLElement) {
  root.style.setProperty("--m-wordmark-plate", CHROME_CONTRAST.wordmarkPlate);
  root.style.setProperty("--m-brand-label", CHROME_CONTRAST.brandLabel);
}

export function applyThemeTokens(tokens: ThemeTokens, root: HTMLElement) {
  for (let i = 0; i < THEME_TOKEN_KEYS.length; i++) {
    const key = THEME_TOKEN_KEYS[i];
    const hex = tokens[key];
    root.style.setProperty(cssVarName(key), hexToRgbChannels(hex));
    root.style.setProperty(cssHexVarName(key), hex);
  }
}

export function applyThemeToDocument(themeId: unknown) {
  if (typeof document === "undefined") return getColorScheme(themeId).id;
  const scheme = getColorScheme(themeId);
  const root = document.documentElement;
  root.setAttribute("data-theme", scheme.id);
  applyThemeTokens(scheme.tokens, root);
  applyChromeContrastVars(root);
  return scheme.id;
}

/** Keep /login on the pre-rebrand plum/magenta gate. */
export function applyLoginGateTheme() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-theme", "login-gate");
  applyThemeTokens(LOGIN_GATE_TOKENS, root);
}

export function isLoginGatePath(pathname: string | null | undefined) {
  return String(pathname || "").startsWith("/login");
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
    "var path='';try{path=location.pathname||''}catch(e){}" +
    "var id=DEFAULT;try{id=localStorage.getItem(KEY)||id}catch(e){}" +
    "var gate=path.indexOf('/login')===0;" +
    "var t=gate?GATE:(THEMES[id]||THEMES[DEFAULT]);if(!t)return;" +
    "var r=document.documentElement;r.setAttribute('data-theme',gate?'login-gate':(THEMES[id]?id:DEFAULT));" +
    "for(var i=0;i<KEYS.length;i++){var k=KEYS[i];r.style.setProperty(v(k),ch(t[k]));r.style.setProperty(v(k)+'-hex',t[k])}" +
    "if(!gate){r.style.setProperty('--m-wordmark-plate'," +
    JSON.stringify(CHROME_CONTRAST.wordmarkPlate) +
    ");r.style.setProperty('--m-brand-label'," +
    JSON.stringify(CHROME_CONTRAST.brandLabel) +
    ")}" +
    "}catch(e){}})();"
  );
}

export const THEME_BOOTSTRAP_SCRIPT = bootstrapScript();
