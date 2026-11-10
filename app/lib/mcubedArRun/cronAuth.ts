import { timingSafeEqual } from "crypto";

function asBuffer(value: string) {
  return Buffer.from(value, "utf8");
}

/** Bearer CRON_SECRET, constant-time. Missing or empty secret always rejects. */
export function cronAuthorized(request: Request, env: NodeJS.Dict<string> = process.env) {
  const secret = (env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") || "";
  const expected = asBuffer("Bearer " + secret);
  const provided = asBuffer(header);
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}
