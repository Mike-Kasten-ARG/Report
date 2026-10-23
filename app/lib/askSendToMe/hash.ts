import { createHash, createHmac } from "node:crypto";
import { storedUserEmail } from "../auth/userEmail";

function existingHashSecret() {
  return String(process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "").trim();
}

/** HMAC-SHA256 when AUTH_SECRET is set; otherwise SHA-256. Never log or store plaintext. */
export function hashSendToMeEmail(value: unknown): string {
  const email = storedUserEmail(value);
  if (!email) return "";
  const secret = existingHashSecret();
  if (secret) {
    return createHmac("sha256", secret).update(email, "utf8").digest("hex");
  }
  // No AUTH_SECRET / NEXTAUTH_SECRET in this process. Do not add a new env var;
  // HMAC is used automatically when AUTH_SECRET (already required by Auth.js) is set.
  return createHash("sha256").update(email, "utf8").digest("hex");
}
