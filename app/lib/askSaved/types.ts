export const ASK_SAVED_MODES = ["normal", "Predict"] as const;

export type SavedPromptMode = (typeof ASK_SAVED_MODES)[number];

export type SavedPrompt = {
  id: string;
  tenantId: string;
  userId: string;
  name: string;
  prompt: string;
  mode: SavedPromptMode;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string;
};

export const ASK_SAVED_NAME_MAX = 80;
export const ASK_SAVED_PROMPT_MAX = 4000;
export const ASK_SAVED_LIST_MAX = 100;
