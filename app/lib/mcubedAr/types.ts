export const MCUBED_AR_TZ = "America/New_York";
export const MCUBED_AR_COUNTER_ID = "00000000-0000-0000-0000-000000000001";
export const MCUBED_AR_BALANCE_LOCK = 394820176;
export const DEFAULT_AR_SEND_ALLOWLIST = "mike@nipseytech.com";

export type LedgerEntryType =
  | "opening"
  | "adjustment"
  | "payable"
  | "payable_void"
  | "invoice_paid"
  | "invoice_unpaid";

export type InvoiceSource = "manual" | "template";
export type InvoiceStatus = "open" | "paid" | "void";
export type TemplateCycle = "monthly" | "quarterly";
export type EmailSendStatus = "pending" | "sending" | "sent" | "held" | "failed";
export type EmailDeliveryStatus = "delivered" | "bounced" | "complained" | "failed";
export type SendGate = "allowed" | "held";

export type ArActor = {
  userId: string;
  username: string;
};

export type LedgerRow = {
  id: string;
  entryType: LedgerEntryType;
  amountCents: number;
  runningBalanceCents: number;
  effectiveDate: string;
  memo: string | null;
  refTable: string | null;
  refId: string | null;
  createdBy: string | null;
  createdAt: string;
};

export type BalanceAuditRow = {
  id: string;
  oldCents: number;
  newCents: number;
  deltaCents: number;
  note: string;
  username: string | null;
  createdAt: string;
};

export type PayableRow = {
  id: string;
  paidDate: string;
  payee: string;
  amountCents: number;
  memo: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  voidedBy?: string | null;
};

export type InvoiceEmail = {
  status: EmailSendStatus;
  deliveryStatus: EmailDeliveryStatus | null;
  resendId: string | null;
  toEmail: string;
  sentAt: string | null;
  /** email_log.error — hold/failure reason from #396. */
  error: string | null;
  /** Computed from #396 sendGateForEmail (env allowlist). */
  sendGate: SendGate;
};

export type InvoiceRow = {
  id: string;
  source: InvoiceSource;
  displayNumber: string;
  mcbiNumber: string | null;
  externalInvNo: string | null;
  tenantId: string | null;
  customerName: string;
  customerKey: string;
  amountCents: number;
  invoiceDate: string;
  periodStart: string | null;
  periodEnd: string | null;
  templateId: string | null;
  status: InvoiceStatus;
  paidDate: string | null;
  paidLedgerId: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  voidedBy: string | null;
  email: InvoiceEmail | null;
};

export type TemplateLastInvoice = {
  displayNumber: string;
  invoiceDate: string;
};

export type TemplateRow = {
  id: string;
  tenantId: string | null;
  customerName: string;
  cycle: TemplateCycle;
  amountCents: number;
  recipientEmail: string;
  startDate: string;
  anchorDay: number;
  autoSend: boolean;
  active: boolean;
  pausedAt: string | null;
  resumedAt: string | null;
  nextRunDate: string | null;
  lastInvoice: TemplateLastInvoice | null;
  sendGate: SendGate;
};

export type PeriodRange = {
  periodStart: string;
  periodEnd: string;
};

export type GenerateWouldCreate = {
  templateId: string;
  customerName: string;
  recipientEmail: string;
  amountCents: number;
  periodStart: string;
  periodEnd: string;
  invoiceDate: string;
};

export type GenerateDueResult = {
  today: string;
  dryRun: boolean;
  created: InvoiceRow[];
  wouldCreate: GenerateWouldCreate[];
};

export type ArSummary = {
  balanceCents: number;
  asOf: string;
  openInvoices: { count: number; totalCents: number };
  paidMtdCents: number;
  payablesMtdCents: number;
};

export type ArTenantRow = {
  id: string;
  name: string;
};
