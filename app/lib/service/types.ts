/**
 * AskMike Service shared types (A owns this file; B/C/D import, do not edit without A's review).
 *
 * One `*Row` type per service_* table in owner-setup.sql, in app shape (camelCase, numbers
 * already parsed: Neon returns numeric as string, so convert with `num()` from ./db).
 * Dates: `timestamptz` → ISO string, `date` → "YYYY-MM-DD" string.
 * DTOs at the bottom are the JSON contracts between pages and /api/service/* routes.
 */

export type Uuid = string;
export type IsoDateTime = string;
export type IsoDate = string;

// ---------------------------------------------------------------------------
// Enums (mirror the CHECK constraints in owner-setup.sql)
// ---------------------------------------------------------------------------
export const SERVICE_SEQUENCE_KINDS = ["job", "estimate", "invoice", "customer"] as const;
export type ServiceSequenceKind = (typeof SERVICE_SEQUENCE_KINDS)[number];

export const SERVICE_ROLES = ["technician", "advisor", "dispatcher", "office", "manager"] as const;
export type ServiceRole = (typeof SERVICE_ROLES)[number];

export const CUSTOMER_TYPES = ["Residential", "Commercial"] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const PART_CATEGORIES = ["Cooling", "Heating", "Electrical", "Plumbing", "Refrigerant", "Other"] as const;
export type PartCategory = (typeof PART_CATEGORIES)[number];
/** null = sold each; "lb" = refrigerant by the pound (labor is flat per line, not × qty). */
export type PartUnit = "lb" | null;

export const JOB_TYPES = ["Repair", "Maintenance", "Estimate", "Install"] as const;
export type JobType = (typeof JOB_TYPES)[number];

export const JOB_PRIORITIES = ["Normal", "High", "Urgent"] as const;
export type JobPriority = (typeof JOB_PRIORITIES)[number];

export const JOB_STATUSES = ["unassigned", "scheduled", "dispatched", "working", "done", "invoiced", "canceled"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
/** Stepper order on the job page (canceled is off the stepper). */
export const JOB_STATUS_FLOW: JobStatus[] = ["scheduled", "dispatched", "working", "done", "invoiced"];
export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  unassigned: "Unassigned",
  scheduled: "Scheduled",
  dispatched: "Dispatched",
  working: "Working",
  done: "Done",
  invoiced: "Invoiced",
  canceled: "Canceled",
};

export const ESTIMATE_STATUSES = ["draft", "presented", "sold", "declined"] as const;
export type EstimateStatus = (typeof ESTIMATE_STATUSES)[number];
export const ESTIMATE_STATUS_LABELS: Record<EstimateStatus, string> = {
  draft: "Draft",
  presented: "Presented",
  sold: "Sold",
  declined: "Declined",
};

export const ESTIMATE_LINE_KINDS = ["assembly", "part", "service"] as const;
export type EstimateLineKind = (typeof ESTIMATE_LINE_KINDS)[number];
export type AssemblyMode = "full" | "repair";

export const INVOICE_STATUSES = ["draft", "unpaid", "partial", "paid", "void"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const PAYMENT_METHODS = ["cash", "check", "card", "ach", "financing", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const MEMBERSHIP_STATUSES = ["active", "expired", "canceled"] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const IMPORT_ENTITIES = [
  "customers",
  "locations",
  "equipment",
  "pricebook_parts",
  "pricebook_services",
  "equipment_models",
  "jobs",
  "invoices",
  "technicians",
  "memberships",
] as const;
export type ImportEntity = (typeof IMPORT_ENTITIES)[number];
export type ImportStatus = "preview" | "committed" | "failed";

export type NotificationChannel = "email" | "sms";

// ---------------------------------------------------------------------------
// Shared column groups
// ---------------------------------------------------------------------------
type Stamps = { createdAt: IsoDateTime; updatedAt: IsoDateTime };
type SoftDelete = { deletedAt: IsoDateTime | null };

// ---------------------------------------------------------------------------
// Rows (one per table)
// ---------------------------------------------------------------------------
export type ServiceTenantAccessRow = { tenantId: Uuid; enabled: boolean; updatedBy: string | null; updatedAt: IsoDateTime };

export type ServiceSettingsRow = {
  tenantId: Uuid;
  companyName: string | null;
  companyPhone: string | null;
  companyEmail: string | null;
  companyAddress: string | null;
  logoUrl: string | null;
  laborRate: number;
  laborCost: number;
  /** Fraction, e.g. 0.07. Applied to materials only. */
  taxRate: number;
  /** Fraction, e.g. 0.5. */
  targetMargin: number;
  financeApr: number | null;
  financeTermMonths: number | null;
  dayStartHour: number;
  dayEndHour: number;
  timezone: string;
  estimateTerms: string | null;
  invoiceTerms: string | null;
  updatedAt: IsoDateTime;
};

export type ServiceSequenceRow = { tenantId: Uuid; kind: ServiceSequenceKind; nextValue: number };

export type ServiceTechnicianRow = Stamps &
  SoftDelete & {
    id: Uuid;
    tenantId: Uuid;
    userId: Uuid | null;
    name: string;
    initials: string | null;
    trade: string | null;
    serviceRole: ServiceRole;
    colorHue: number | null;
    phone: string | null;
    email: string | null;
    active: boolean;
    sortOrder: number;
    externalRef: string | null;
    /** Effective "View cost & margin" access. Absent on GET for non-managers. */
    viewCostMargin?: boolean;
    /** True when an explicit override is stored; false means the role default is shown. */
    viewCostMarginExplicit?: boolean;
  };

export type ServiceCustomerRow = Stamps &
  SoftDelete & {
    id: Uuid;
    tenantId: Uuid;
    number: number | null;
    name: string;
    customerType: CustomerType;
    phone: string | null;
    email: string | null;
    billingAddress: string | null;
    billingCity: string | null;
    billingState: string | null;
    billingZip: string | null;
    customerSince: number | null;
    notes: string | null;
    doNotService: boolean;
    externalRef: string | null;
    createdBy: string | null;
  };

export type ServiceContactRow = Stamps &
  SoftDelete & {
    id: Uuid;
    tenantId: Uuid;
    customerId: Uuid;
    name: string | null;
    role: string | null;
    phone: string | null;
    email: string | null;
    smsOptIn: boolean;
    isPrimary: boolean;
  };

export type ServiceLocationRow = Stamps &
  SoftDelete & {
    id: Uuid;
    tenantId: Uuid;
    customerId: Uuid;
    label: string;
    address: string;
    city: string | null;
    state: string | null;
    zip: string | null;
    lat: number | null;
    lng: number | null;
    accessNotes: string | null;
    isPrimary: boolean;
    externalRef: string | null;
  };

export type ServicePartRow = Stamps &
  SoftDelete & {
    id: Uuid;
    tenantId: Uuid;
    sku: string;
    name: string;
    category: PartCategory | string;
    unit: PartUnit;
    cost: number;
    price: number;
    laborHours: number;
    warrantyMonths: number;
    active: boolean;
    externalRef: string | null;
  };

export type ServiceServiceRow = Stamps &
  SoftDelete & {
    id: Uuid;
    tenantId: Uuid;
    sku: string;
    name: string;
    cost: number;
    price: number;
    laborHours: number;
    isMembership: boolean;
    active: boolean;
    externalRef: string | null;
  };

export type ServiceEquipmentModelRow = Stamps &
  SoftDelete & {
    id: Uuid;
    tenantId: Uuid;
    sku: string;
    brand: string | null;
    name: string;
    category: string | null;
    cost: number;
    price: number;
    installHours: number;
    warrantyText: string | null;
    active: boolean;
    externalRef: string | null;
  };

export type ServiceModelBomRow = { tenantId: Uuid; modelId: Uuid; partId: Uuid; qty: number; sortOrder: number };

export type ServiceInstalledEquipmentRow = Stamps &
  SoftDelete & {
    id: Uuid;
    tenantId: Uuid;
    locationId: Uuid;
    modelId: Uuid | null;
    description: string | null;
    installYear: number | null;
    serial: string | null;
    whereInstalled: string | null;
    warrantyExpires: IsoDate | null;
    notes: string | null;
    externalRef: string | null;
  };

export type ServiceJobRow = Stamps &
  SoftDelete & {
    id: Uuid;
    tenantId: Uuid;
    number: number;
    customerId: Uuid;
    locationId: Uuid;
    jobType: JobType;
    priority: JobPriority;
    summary: string;
    status: JobStatus;
    technicianId: Uuid | null;
    scheduledStart: IsoDateTime | null;
    durationHours: number;
    arrivalWindowMinutes: number | null;
    membershipId: Uuid | null;
    bookedBy: string | null;
    source: string | null;
    completedAt: IsoDateTime | null;
    canceledReason: string | null;
    externalRef: string | null;
    createdBy: string | null;
  };

export type ServiceJobEventRow = {
  id: Uuid;
  tenantId: Uuid;
  jobId: Uuid;
  /** status:dispatched | status:working | assign | reschedule | note */
  event: string;
  fromValue: string | null;
  toValue: string | null;
  note: string | null;
  actor: string | null;
  createdAt: IsoDateTime;
};

export type ServiceJobAttachmentRow = {
  id: Uuid;
  tenantId: Uuid;
  jobId: Uuid;
  blobUrl: string;
  kind: string | null;
  caption: string | null;
  createdBy: string | null;
  createdAt: IsoDateTime;
  deletedAt: IsoDateTime | null;
};

export type ServiceEstimateRow = Stamps &
  SoftDelete & {
    id: Uuid;
    tenantId: Uuid;
    number: number;
    jobId: Uuid;
    name: string;
    status: EstimateStatus;
    soldOptionId: Uuid | null;
    signedBy: string | null;
    signedAt: IsoDateTime | null;
    signatureIp: string | null;
    declinedAt: IsoDateTime | null;
    presentedAt: IsoDateTime | null;
    createdBy: string | null;
  };

/** snap_* columns are filled on present/sell; prices are locked from then on (CPO decision). */
export type ServiceEstimateOptionRow = Stamps & {
  id: Uuid;
  tenantId: Uuid;
  estimateId: Uuid;
  name: string;
  /** Percent 0–50 (not a fraction). */
  discountPct: number;
  sortOrder: number;
  snapSubtotal: number | null;
  snapDiscount: number | null;
  snapTax: number | null;
  snapTotal: number | null;
  snapCost: number | null;
  snapHours: number | null;
  snappedAt: IsoDateTime | null;
};

export type ServiceEstimateLineRow = Stamps & {
  id: Uuid;
  tenantId: Uuid;
  optionId: Uuid;
  kind: EstimateLineKind;
  modelId: Uuid | null;
  installedEquipmentId: Uuid | null;
  mode: AssemblyMode | null;
  partId: Uuid | null;
  serviceId: Uuid | null;
  qty: number;
  sortOrder: number;
  snapTitle: string | null;
  snapDetail: string[] | null;
  snapPrice: number | null;
  snapCost: number | null;
  snapMaterials: number | null;
  snapHours: number | null;
};

export type ServiceEstimateLinePartRow = { tenantId: Uuid; lineId: Uuid; partId: Uuid; qty: number };

export type ServiceInvoiceRow = {
  id: Uuid;
  tenantId: Uuid;
  number: number;
  jobId: Uuid | null;
  customerId: Uuid;
  locationId: Uuid | null;
  estimateId: Uuid | null;
  optionName: string | null;
  invoiceDate: IsoDate;
  dueDate: IsoDate | null;
  status: InvoiceStatus;
  subtotal: number;
  taxable: number;
  taxRate: number;
  tax: number;
  total: number;
  paidTotal: number;
  paidOn: IsoDate | null;
  externalRef: string | null;
  createdBy: string | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  voidedAt: IsoDateTime | null;
};

export type ServiceInvoiceLineRow = {
  id: Uuid;
  tenantId: Uuid;
  invoiceId: Uuid;
  description: string;
  qty: number;
  amount: number;
  taxable: number;
  sortOrder: number;
};

export type ServicePaymentRow = {
  id: Uuid;
  tenantId: Uuid;
  invoiceId: Uuid;
  /** Negative = refund. Never 0. */
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  receivedOn: IsoDate;
  processor: string | null;
  processorRef: string | null;
  createdBy: string | null;
  createdAt: IsoDateTime;
  voidedAt: IsoDateTime | null;
};

export type ServiceMembershipPlanRow = Stamps & {
  id: Uuid;
  tenantId: Uuid;
  name: string;
  price: number;
  billingInterval: "month" | "year";
  visitsPerTerm: number;
  discountPct: number;
  serviceId: Uuid | null;
  active: boolean;
};

export type ServiceMembershipRow = Stamps & {
  id: Uuid;
  tenantId: Uuid;
  customerId: Uuid;
  locationId: Uuid | null;
  planId: Uuid | null;
  status: MembershipStatus;
  startsOn: IsoDate;
  endsOn: IsoDate | null;
  autoRenew: boolean;
  externalRef: string | null;
};

export type ServiceImportErrorItem = { row: number; field?: string; message: string };
export type ServiceImportBatchRow = {
  id: Uuid;
  tenantId: Uuid;
  entity: ImportEntity;
  filename: string | null;
  rowCount: number | null;
  inserted: number | null;
  updated: number | null;
  skipped: number | null;
  errors: ServiceImportErrorItem[];
  status: ImportStatus;
  createdBy: string | null;
  createdAt: IsoDateTime;
  committedAt: IsoDateTime | null;
};

export type ServiceNotificationRow = {
  id: Uuid;
  tenantId: Uuid;
  jobId: Uuid | null;
  estimateId: Uuid | null;
  invoiceId: Uuid | null;
  channel: NotificationChannel;
  template: string;
  toAddress: string;
  /** dry_run until Mike signs off on a provider. */
  status: string;
  error: string | null;
  createdAt: IsoDateTime;
  sentAt: IsoDateTime | null;
};

// ---------------------------------------------------------------------------
// Display helpers shared across streams
// ---------------------------------------------------------------------------
export function formatJobNumber(n: number | string): string {
  return "#" + String(n);
}
export function formatEstimateNumber(n: number | string): string {
  return "EST-" + String(n);
}
export function formatInvoiceNumber(n: number | string): string {
  return "INV-" + String(n);
}

// ---------------------------------------------------------------------------
// API DTOs
// ---------------------------------------------------------------------------
/** Every /api/service error body. `code` is set for the two states pages must render specially. */
export type ServiceApiError = {
  error: string;
  /** "service_setup_needed" → render <ServiceSetupNeeded/>; "pick_one_tenant" → PickOneTenantNotice. */
  code?: "service_setup_needed" | "pick_one_tenant";
};

/** Who is calling, resolved by requireServiceTenant(). */
export type ServiceActor = {
  tenantId: Uuid;
  tenantName: string;
  userId: string;
  username: string;
  isMaster: boolean;
  /** service_technicians.id when this login is linked to a tech row. */
  techId: Uuid | null;
  /** Masters and unlinked users are "manager" (full UI). Linked techs get their row's role. */
  serviceRole: ServiceRole;
};

/** GET /api/service/settings → { settings }. PUT takes Partial<ServiceSettingsInput>. */
export type ServiceSettingsInput = Omit<ServiceSettingsRow, "tenantId" | "updatedAt">;
export type ServiceSettingsResponse = { settings: ServiceSettingsRow; persisted: boolean };

/** GET /api/service/technicians → { technicians }. POST/PATCH take ServiceTechnicianInput. */
export type ServiceTechnicianInput = {
  name: string;
  initials?: string | null;
  trade?: string | null;
  serviceRole?: ServiceRole;
  colorHue?: number | null;
  phone?: string | null;
  email?: string | null;
  active?: boolean;
  sortOrder?: number;
  userId?: Uuid | null;
  viewCostMargin?: boolean | null;
};
export type ServiceTechniciansResponse = { technicians: ServiceTechnicianRow[] };

/** Dashboard tile + list DTOs (GET /api/service/dashboard?date=YYYY-MM-DD). */
export type ServiceDashboardScheduleItem = {
  jobId: Uuid;
  number: number;
  scheduledStart: IsoDateTime | null;
  durationHours: number;
  customerName: string;
  summary: string;
  technicianId: Uuid | null;
  technicianName: string | null;
  technicianInitials: string | null;
  technicianHue: number | null;
  status: JobStatus;
};
export type ServiceDashboardEstimateItem = {
  estimateId: Uuid;
  number: number;
  jobId: Uuid;
  jobNumber: number;
  customerName: string;
  name: string;
  status: EstimateStatus;
  optionCount: number;
  minTotal: number;
  maxTotal: number;
};
export type ServiceDashboardUnassignedItem = {
  jobId: Uuid;
  number: number;
  customerName: string;
  summary: string;
  priority: JobPriority;
  durationHours: number;
};
export type ServiceDashboard = {
  date: IsoDate;
  timezone: string;
  tiles: {
    jobsOnBoard: { count: number; done: number; unassigned: number };
    soldToday: { total: number; count: number };
    openEstimates: { total: number; count: number };
    /** Balance due: SUM(total − paid) for unpaid/partial invoices. avgTicket is MTD. */
    unpaidInvoices: { total: number; count: number; avgTicket: number };
    /** Invoice totals with invoice_date in the calendar month through `date` (not void). */
    revenueMtd: { invoiced: number; collected: number };
  };
  schedule: ServiceDashboardScheduleItem[];
  waitingEstimates: ServiceDashboardEstimateItem[];
  needsTech: ServiceDashboardUnassignedItem[];
};

/** GET /api/service/reports?from=YYYY-MM-DD&to=YYYY-MM-DD */
export type ServiceRepairReplaceBucket = { lines: number; value: number };
export type ServiceReports = {
  from: IsoDate;
  to: IsoDate;
  repairVsReplace: {
    replacementsQuoted: ServiceRepairReplaceBucket;
    repairsQuoted: ServiceRepairReplaceBucket;
    replacementsSold: ServiceRepairReplaceBucket;
    repairsSold: ServiceRepairReplaceBucket;
  };
  revenue: { invoiced: number; collected: number; invoiceCount: number; avgTicket: number };
  closeRate: { presented: number; sold: number; declined: number; /** 0–100 percent, 1 decimal (e.g. 33.3). */ rate: number };
  revenueByTech: { technicianId: Uuid | null; name: string; invoiced: number; jobs: number }[];
};

/** GET /api/service/setup (Masters): which service_* tables the app role can read. */
export type ServiceSetupStatus = { ready: boolean; missing: string[] };
