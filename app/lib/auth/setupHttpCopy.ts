/**
 * Known TODO(backend) setup strings, without appended SQL.
 * Unknown throws stay 500 via the caller.
 */

export function curatedSetupCopy(msg: string, prefixes: string[]): string | null {
  const text = String(msg || "");
  if (text.indexOf("TODO(backend)") !== 0) return null;
  for (let i = 0; i < prefixes.length; i++) {
    const prefix = prefixes[i];
    if (prefix && (text === prefix || text.indexOf(prefix) === 0)) return prefix;
  }
  return null;
}
