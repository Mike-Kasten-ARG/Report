import bcrypt from "bcryptjs";
import { getSql } from "../db";

const BCRYPT_COST = 10;

export function isBcryptHash(hash: string) {
  return hash.indexOf("$2") === 0;
}

export async function hashPassword(plain: string) {
  return bcrypt.hash(plain, BCRYPT_COST);
}

export async function verifyPassword(plain: string, passwordHash: string) {
  const hash = String(passwordHash || "");
  if (!plain || !hash) return false;
  if (isBcryptHash(hash)) {
    return bcrypt.compare(plain, hash);
  }
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT (crypt(${plain}, ${hash}) = ${hash}) AS ok
    `;
    return Boolean(rows && rows[0] && (rows[0] as { ok?: boolean }).ok);
  } catch {
    return false;
  }
}
