import type { SavedPromptMode } from "../askSaved/types";

export const ASK_SCHEDULE_CADENCES = ["daily", "weekdays"] as const;

export type AskScheduleCadence = (typeof ASK_SCHEDULE_CADENCES)[number];

export type AskSchedule = {
  id: string;
  tenantId: string;
  userId: string;
  savedPromptId: string;
  promptName: string;
  prompt: string;
  mode: SavedPromptMode;
  cadence: AskScheduleCadence;
  sendTime: string;
  timezone: string;
  enabled: boolean;
  ownerEmail: string;
  extraRecipients: string[];
  recipients: string[];
  lastSentAt: string | null;
  lastError: string | null;
  lastSentLocalDate: string | null;
  createdAt: string;
  updatedAt: string;
};

export const ASK_SCHEDULE_LIST_MAX = 20;
export const ASK_SCHEDULE_DEFAULT_TIMEZONE = "America/New_York";
export const ASK_SCHEDULE_DEFAULT_SEND_TIME = "07:00";
export const ASK_SCHEDULE_DEFAULT_CADENCE: AskScheduleCadence = "weekdays";
