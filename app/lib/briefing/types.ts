export type BriefSection = {
  title: string;
  grade?: string;
  score?: number | null;
  delta?: number | null;
  summary: string;
  href: string;
  bullets: string[];
};

import type { InternalBriefActor } from "../auth/sessionTenant";

export type BriefContext = {
  request: Request;
  companyTag: string;
  search?: string;
  salesmanActor: InternalBriefActor;
};

export type ComposedBrief = {
  subject: string;
  html: string;
  text: string;
  asOf: string;
  sections: BriefSection[];
  exec?: any | null;
  execError?: string | null;
};

export type ScorecardBriefEntry = {
  id: string;
  label: string;
  description: string;
  href: string;
  enabledByDefault: boolean;
  getBriefSection: (ctx: BriefContext) => Promise<BriefSection>;
};

export type ScorecardBriefMeta = {
  id: string;
  label: string;
  description: string;
  enabledByDefault: boolean;
};

export type BriefingSettings = {
  recipients: string[];
  daysOfWeek: number[];
  sendTime: string;
  timezone: string;
  enabled: boolean;
  selectedScorecardIds: string[];
  customBriefEnabled: boolean;
  customBriefPromptIds: string[];
  customBriefUserId: string | null;
  lastSentAt: string | null;
  lastError: string | null;
  lastSentLocalDate: string | null;
};
