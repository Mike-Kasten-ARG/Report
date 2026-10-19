/**
 * Single client-facing login failure. Detailed reasons stay in server logs.
 * Do not add per-cause codes or details to the action response.
 */
export const LOGIN_FAILED_MESSAGE = "Sign in failed. Check your username and password.";

export function isAuthRedirectError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const digest = "digest" in err ? String((err as { digest?: string }).digest || "") : "";
  return digest.indexOf("NEXT_REDIRECT") === 0;
}
