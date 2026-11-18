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

/** Thrown setup message: keep the known prefix, never append driver text. */
export function todoSetupMessage(msg: string, prefix: string): string {
  const text = String(msg || "");
  if (text.indexOf("TODO(backend)") === 0) return stripAppendedDriverText(text, [prefix]);
  return prefix;
}

function setupLogHint(raw: string): string {
  const relQuoted = raw.match(/relation ["'`]([A-Za-z_][A-Za-z0-9_.]*)["'`]/i);
  const relBare = raw.match(/\brelation ([A-Za-z_][A-Za-z0-9_.]*) does not exist/i);
  let rel = (relQuoted && relQuoted[1]) || (relBare && relBare[1]) || "";
  if (rel.indexOf(".") >= 0) rel = rel.slice(rel.lastIndexOf(".") + 1);
  if (rel && IDENT.test(rel)) return "missing_relation:" + rel;
  const colQuoted = raw.match(/column ["'`]([A-Za-z_][A-Za-z0-9_]*)["'`]/i);
  if (colQuoted && IDENT.test(colQuoted[1])) return "missing_column:" + colQuoted[1];
  if (/permission denied/i.test(raw)) {
    const table = raw.match(/permission denied for (?:table|relation) ([A-Za-z_][A-Za-z0-9_]*)/i);
    if (table && IDENT.test(table[1])) return "permission_denied:" + table[1];
    return "permission_denied";
  }
  return "";
}

/** Log setup failures server-side. Keep a short table/relation class; never log secrets or SQL. */
export function logMaskedSetupError(logLabel: string, err: unknown): void {
  const raw =
    err && typeof err === "object" && "message" in err
      ? String((err as { message?: unknown }).message || "")
      : String(err == null ? "" : err);
  const hint = setupLogHint(raw);
  console.error("[" + logLabel + "]", hint || "setup_error");
}
