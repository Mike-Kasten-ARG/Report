/**
 * Known TODO(backend) setup strings, without appended SQL.
 * Unknown throws stay 500 via the caller. HTTP bodies use PUBLIC_SETUP_MESSAGE
 * (or a family-specific public string), never the TODO prefix or driver text.
 */

export const PUBLIC_SETUP_MESSAGE =
  "Database setup is incomplete. Ask the database owner to grant the app role and create missing tables.";

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function curatedSetupCopy(msg: string, prefixes: string[]): string | null {
  const text = String(msg || "");
  if (text.indexOf("TODO(backend)") !== 0) return null;
  for (let i = 0; i < prefixes.length; i++) {
    const prefix = prefixes[i];
    if (prefix && (text === prefix || text.indexOf(prefix) === 0)) return prefix;
  }
  return null;
}

/** Keep only a known TODO(backend) prefix. Never return appended driver/SQL text. */
export function stripAppendedDriverText(msg: string, prefixes: string[] = []): string {
  const kept = curatedSetupCopy(msg, prefixes);
  if (kept) return kept;
  const text = String(msg || "");
  if (text.indexOf("TODO(backend)") === 0) {
    return prefixes.length ? prefixes[0] : PUBLIC_SETUP_MESSAGE;
  }
  return text;
}

function errorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message?: unknown }).message || "");
  }
  return String(err == null ? "" : err);
}

function errorCode(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    return String((err as { code?: unknown }).code || "");
  }
  return "";
}

function causeOf(err: unknown): unknown {
  if (err && typeof err === "object" && "cause" in err) {
    return (err as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Thrown setup message: keep the known prefix, never append driver text. */
export function todoSetupMessage(msg: string, prefix: string): string {
  const text = String(msg || "");
  if (text.indexOf("TODO(backend)") === 0) return stripAppendedDriverText(text, [prefix]);
  return prefix;
}

/** Wrap a setup throw so HTTP copy stays prefix-only and logs can still see the cause. */
export function thrownSetupError(prefix: string, err?: unknown): Error {
  const out = new Error(todoSetupMessage(errorMessage(err), prefix));
  if (err !== undefined) (out as Error & { cause?: unknown }).cause = err;
  return out;
}

/** Stored last_error fields may hold old provider/SQL text. Never return that to a client. */
export function publicStoredLastError(raw: unknown, copy: string): string | null {
  return String(raw == null ? "" : raw).trim() ? copy : null;
}

function setupLogHint(raw: string, code: string): string {
  const blob = (raw + " " + code).toLowerCase();
  const relQuoted = raw.match(/relation ["'`]([A-Za-z_][A-Za-z0-9_.]*)["'`]/i);
  const relBare = raw.match(/\brelation ([A-Za-z_][A-Za-z0-9_.]*) does not exist/i);
  let rel = (relQuoted && relQuoted[1]) || (relBare && relBare[1]) || "";
  if (rel.indexOf(".") >= 0) rel = rel.slice(rel.lastIndexOf(".") + 1);
  if (rel && IDENT.test(rel)) return "missing_relation:" + rel;
  const colQuoted = raw.match(/column ["'`]([A-Za-z_][A-Za-z0-9_]*)["'`]/i);
  if (colQuoted && IDENT.test(colQuoted[1])) return "missing_column:" + colQuoted[1];
  if (/permission denied/i.test(raw) || code === "42501") {
    const table = raw.match(/permission denied for (?:table|relation) ([A-Za-z_][A-Za-z0-9_]*)/i);
    if (table && IDENT.test(table[1])) return "permission_denied:" + table[1];
    return "permission_denied";
  }
  if (
    code === "ETIMEDOUT" ||
    code === "57014" ||
    /etimedout/i.test(raw) ||
    /timeout/i.test(raw) ||
    /timed out/i.test(raw) ||
    /canceling statement due to statement timeout/i.test(raw)
  ) {
    return "timeout";
  }
  if (
    code === "ECONNREFUSED" ||
    code === "ECONNRESET" ||
    code === "ECONNABORTED" ||
    /connection (?:terminated|refused|reset)/i.test(raw) ||
    /could not connect/i.test(blob) ||
    /too many clients/i.test(raw)
  ) {
    return "connection";
  }
  if (raw.indexOf("TODO(backend)") === 0) return "setup_error";
  return "";
}

/** Classify without logging secrets, SQL, or connection strings. */
export function maskedLogHint(err: unknown): string {
  let cur: unknown = err;
  let fallback = "error";
  for (let i = 0; i < 6 && cur != null; i++) {
    const hint = setupLogHint(errorMessage(cur), errorCode(cur));
    if (hint && hint !== "setup_error" && hint !== "error") return hint;
    if (hint === "setup_error") fallback = "setup_error";
    cur = causeOf(cur);
  }
  return fallback;
}

/** Log failures server-side. Class only — never log secrets, SQL, or connection strings. */
export function logMaskedSetupError(logLabel: string, err: unknown): void {
  console.error("[" + logLabel + "]", maskedLogHint(err));
}
