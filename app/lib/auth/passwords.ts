import bcrypt from "bcryptjs";
import { getSql } from "../db";

const BCRYPT_COST = 10;

function sqlTrue(value: unknown) {
  return value === true || value === "t" || value === "true" || value === "T";
}

export function isBcryptHash(hash: string) {
  return hash.indexOf("$2") === 0;
}

export async function hashPassword(plain: string) {
  return bcrypt.hash(plain, BCRYPT_COST);
}

/**
 * Fixed dummy hash so a missing-user login still runs crypt() the same way a
 * real password check does. Not a password. Never log this value.
 */
const DUMMY_PASSWORD_HASH = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

/** Same SQL crypt() compare as verifyPassword / authenticateUser. Timing only. */
export async function dummyPasswordCheck(plain: string) {
  try {
    const sql = getSql();
    await sql`
      SELECT (crypt(${plain}, ${DUMMY_PASSWORD_HASH}) = ${DUMMY_PASSWORD_HASH}) AS ok
    `;
  } catch {
    /* ignore — equalize timing, never surface dummy-check errors */
  }
}

export async function verifyPassword(plain: string, passwordHash: string) {
  const hash = String(passwordHash || "").trim();
  if (!plain || !hash) return false;

  let cryptError = "";
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT (crypt(${plain}, ${hash}) = ${hash}) AS ok
    `;
    if (sqlTrue(rows && rows[0] ? (rows[0] as { ok?: unknown }).ok : null)) return true;
  } catch (e: any) {
    cryptError = e && e.message ? String(e.message) : "crypt failed";
    console.error("[auth] crypt verify failed", cryptError);
  }

  if (hash.indexOf("$2b$") === 0 || hash.indexOf("$2y$") === 0) {
    try {
      if (await bcrypt.compare(plain, hash)) return true;
    } catch {
      // ignore
    }
  }

  if (cryptError) throw new Error("AUTH_CRYPT");
  return false;
}
