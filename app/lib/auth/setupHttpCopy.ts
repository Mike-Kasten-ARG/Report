/**
 * Known TODO(backend) setup strings, without appended SQL.
 * Unknown throws stay 500 via the caller.
 */

const DRIVER_TAIL =
  /\s+(?:permission denied|relation ["'][^"']+["'] does not exist|column ["'][^"']+["'] does not exist|null value in column|duplicate key value|syntax error at|violates not-null|violates foreign key|violates unique constraint)/i;

export function curatedSetupCopy(msg: string, prefixes: string[]): string | null {
  const text = String(msg || "");
  if (text.indexOf("TODO(backend)") !== 0) return null;
  for (let i = 0; i < prefixes.length; i++) {
    const prefix = prefixes[i];
    if (prefix && (text === prefix || text.indexOf(prefix) === 0)) return prefix;
  }
  return null;
}

/** Drop driver/SQL text that was appended after a TODO(backend) prefix. */
export function stripAppendedDriverText(msg: string): string {
  const text = String(msg || "");
  if (text.indexOf("TODO(backend)") !== 0) return text;
  const match = DRIVER_TAIL.exec(text);
  if (match && match.index > 0) return text.slice(0, match.index).trimEnd();
  return text;
}

/** Log setup failures server-side. Mask quoted identifiers and SQL fragments. */
export function logMaskedSetupError(logLabel: string, err: unknown): void {
  const raw =
    err && typeof err === "object" && "message" in err
      ? String((err as { message?: unknown }).message || "")
      : String(err == null ? "" : err);
  const masked = raw
    .replace(/["'][^"']{0,200}["']/g, '"…"')
    .replace(/\b(SELECT|INSERT|UPDATE|DELETE|FROM|WHERE|ALTER|CREATE|GRANT|VALUES)\b[\s\S]{0,180}/gi, "[sql]");
  console.error("[" + logLabel + "]", masked || "[setup error]");
}
