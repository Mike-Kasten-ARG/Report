import bcrypt from "bcryptjs";
import { getSql } from "../db";

const BCRYPT_COST = 10;

function sqlTrue(value: unknown) {
  return value === true || value === "t" || value === "true" || value === "T";
}

export function isBcryptHash(hash: string) {
  return hash.indexOf("$2") === 0;
}

/**
 * bcryptjs writes $2b$; Postgres crypt() does not support $2b$ or $2y$.
 * Compare those in Node. $2a$ stays on SQL crypt() (seed/reset scripts).
 */
export function isNodeBcryptHash(hash: string) {
  return hash.indexOf("$2b$") === 0 || hash.indexOf("$2y$") === 0;
}

export function isPostgresCryptBcryptHash(hash: string) {
  return hash.indexOf("$2a$") === 0;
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

async function bcryptCompare(plain: string, hash: string) {
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    return false;
  }
}

/**
 * $2b$/$2y$ → bcrypt.compare in Node (Postgres crypt() cannot verify them).
 * $2a$ and other hashes → SQL crypt(). A crypt() throw on $2a$ falls back to
 * bcrypt.compare (not AUTH_CRYPT). A crypt() throw on any other hash is
 * AUTH_CRYPT (caller treats as outage, 500, not counted).
 */
export async function verifyPassword(plain: string, passwordHash: string) {
  const hash = String(passwordHash || "").trim();
  if (!plain || !hash) return false;

  if (isNodeBcryptHash(hash)) {
    return bcryptCompare(plain, hash);
  }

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

  if (cryptError) {
    if (isPostgresCryptBcryptHash(hash)) return bcryptCompare(plain, hash);
    throw new Error("AUTH_CRYPT");
  }
  return false;
}
