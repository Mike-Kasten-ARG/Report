import { createHmac } from "node:crypto";
import { storedUserEmail } from "../auth/userEmail";

const ASK_SEND_EMAIL_HASH_INFO = "mcubed:ask-send-to-me:email-hash:v1";

function existingHashSecret() {
  return String(process.env.AUTH_SECRET || "") + String(process.env.NEXTAUTH_SECRET || "");
}

/** HMAC-SHA256 with a derived key. Never log or store plaintext. */
export function hashSendToMeEmail(value: unknown): string | null {
  const email = storedUserEmail(value);
  if (!email) return null;
  const secret = existingHashSecret();
  if (!secret) {
    // No AUTH_SECRET / NEXTAUTH_SECRET. Do not add a new env var; store NULL.
    return null;
  }
  const key = createHmac("sha256", secret).update(ASK_SEND_EMAIL_HASH_INFO, "utf8").digest();
  return createHmac("sha256", key).update(email, "utf8").digest("hex");
}
