/**
 * Single client-facing login failure. Detailed reasons stay in server logs.
 * Do not add per-cause codes or details to the action response.
 *
 * Successful signIn() throws NEXT_REDIRECT (Auth.js / Next server action).
 * That is not a failed sign-in — the form must not flash the error.
 */
export const LOGIN_FAILED_MESSAGE = "Sign in failed. Check your username and password.";

export type LoginActionResult = {
  ok?: boolean;
  error?: string;
} | null | undefined;

export function isAuthRedirectError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const digest = "digest" in err ? String((err as { digest?: string }).digest || "") : "";
  if (digest.indexOf("NEXT_REDIRECT") >= 0) return true;
  const message = "message" in err ? String((err as { message?: string }).message || "") : "";
  return message.indexOf("NEXT_REDIRECT") >= 0;
}

/** Empty string = success or in-flight redirect. A missing result is not a failure. */
export function loginFormError(result: LoginActionResult): string {
  if (!result || result.ok) return "";
  return LOGIN_FAILED_MESSAGE;
}
