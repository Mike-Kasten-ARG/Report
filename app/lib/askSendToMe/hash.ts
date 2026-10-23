import { createHash } from "node:crypto";
import { storedUserEmail } from "../auth/userEmail";

/** SHA-256 hex of the normalized address. Never log or store plaintext. */
export function hashSendToMeEmail(value: unknown): string {
  const email = storedUserEmail(value);
  if (!email) return "";
  return createHash("sha256").update(email, "utf8").digest("hex");
}
