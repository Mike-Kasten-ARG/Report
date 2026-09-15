export type BriefSection = {
  title: string;
  grade?: string;
  score?: number | null;
  delta?: number | null;
  summary: string;
  href: string;
  bullets: string[];
};

export type BriefContext = {
  request: Request;
  companyTag: string;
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
  lastSentAt: string | null;
  lastError: string | null;
  lastSentLocalDate: string | null;
};
