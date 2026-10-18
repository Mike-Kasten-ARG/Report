/**
 * Sample-data UI stub must never run in production.
 * Allowed in local/test (`NODE_ENV !== "production"`) and on Vercel previews.
 */

export type McubedArStubEnv = {
  NODE_ENV?: string;
  VERCEL_ENV?: string;
  NEXT_PUBLIC_VERCEL_ENV?: string;
};

export function isMcubedArUiStubAllowed(env: McubedArStubEnv = process.env): boolean {
  const nodeEnv = String(env.NODE_ENV || "");
  if (nodeEnv !== "production") return true;
  const vercel = String(env.NEXT_PUBLIC_VERCEL_ENV || env.VERCEL_ENV || "");
  return vercel === "preview";
}
