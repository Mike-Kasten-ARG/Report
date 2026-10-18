export class ArHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "ArHttpError";
  }
}

export function isUniqueViolation(err: unknown): boolean {
  const rec = err && typeof err === "object" ? (err as { code?: unknown; message?: unknown; cause?: { code?: unknown } }) : null;
  const code = rec ? rec.code || (rec.cause && rec.cause.code) : "";
  if (String(code) === "23505") return true;
  const msg = String((rec && rec.message) || err || "").toLowerCase();
  return msg.indexOf("duplicate key") >= 0 || msg.indexOf("unique constraint") >= 0 || msg.indexOf("unique violation") >= 0;
}
