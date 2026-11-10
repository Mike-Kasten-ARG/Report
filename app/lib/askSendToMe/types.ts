export const ASK_SEND_SURFACES = ["bi", "crm", "collections"] as const;
export type AskSendSurface = (typeof ASK_SEND_SURFACES)[number];

export const ASK_SEND_STATUSES = ["sent", "failed", "rate_limited", "reserved"] as const;
export type AskSendStatus = (typeof ASK_SEND_STATUSES)[number];

export const ASK_SEND_FORBIDDEN_KEYS = ["to", "email", "recipients", "cc", "bcc"] as const;

export const ASK_SEND_MAX_TURNS = 50;
export const ASK_SEND_MAX_BYTES = 50 * 1024;
export const ASK_SEND_RATE_WINDOW_MS = 10 * 60 * 1000;
export const ASK_SEND_RATE_WINDOW_MAX = 5;
export const ASK_SEND_RATE_DAY_MS = 24 * 60 * 60 * 1000;
export const ASK_SEND_RATE_DAY_MAX = 30;

export function askSendRateAllows(windowN: number, dayN: number): boolean {
  return windowN < ASK_SEND_RATE_WINDOW_MAX && dayN < ASK_SEND_RATE_DAY_MAX;
}

export const ASK_SEND_NO_EMAIL_HINT = "Add your email in your profile / ask your admin";
export const ASK_SEND_SELECT_TENANT_HINT = "Select a tenant to email this conversation";

export type AskSendLogRow = {
  id: string;
  userId: string;
  tenantId: string | null;
  surface: AskSendSurface;
  scopeKey: string;
  turnCount: number;
  toEmailHash: string | null;
  resendId: string | null;
  status: AskSendStatus;
  createdAt: string;
};
