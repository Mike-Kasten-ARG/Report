import { createHmac } from "node:crypto";
import { storedUserEmail } from "../auth/userEmail";

const ASK_SEND_EMAIL_HASH_INFO = "mcubed:ask-send-to-me:email-hash:v1";

function existingHashSecret() {
  const auth = String(process.env.AUTH_SECRET || "").trim();
  if (auth) return auth;
  return String(process.env.NEXTAUTH_SECRET || "").trim();
}

/** HMAC-SHA256 with a derived key. Never log or store plaintext. */
export function hashSendToMeEmail(value: unknown): string | null {
  const email = storedUserEmail(value);
  if (!email) return null;
  const secret = existingHashSecret();
  if (!secret) {
    // NULL to_email_hash means no secret was set. Do not add a new env var.
    return null;
  }
  const key = createHmac("sha256", secret).update(ASK_SEND_EMAIL_HASH_INFO, "utf8").digest();
  return createHmac("sha256", key).update(email, "utf8").digest("hex");
}
