/**
 * Customer → Email xref seam for Collections letter blast.
 *
 * The real xref is not loaded yet. Do not invent a permanent email store
 * (no new address-book table, no fake CRM scrape). Keep `loadCustomerEmailXref`
 * as the only read seam so the forthcoming Customer→Email xref can drop in.
 *
 * UI states this module is responsible for:
 *   - xref_not_loaded  (current default)
 *   - missing          (xref loaded, this customer has no email)
 *   - invalid          (typed override is not a valid email — block)
 *   - found            (xref or a request-only override)
 */

export const CUSTOMER_EMAIL_XREF_SOURCE = "customer_email_xref";
export const CUSTOMER_EMAIL_XREF_PATH = "Customer → Email xref";

/** Flip when the forthcoming xref is queryable. Stub stays false until then. */
export const CUSTOMER_EMAIL_XREF_LOADED = false;

export type CustomerEmailStatus = "found" | "missing" | "xref_not_loaded" | "invalid";
export type CustomerEmailSource = "xref" | "stub" | "override";

export type CustomerEmailResolution = {
  customerId: string;
  email: string | null;
  status: CustomerEmailStatus;
  source: CustomerEmailSource;
  label: string;
  path: string;
};

export type CustomerEmailXrefLoad = {
  loaded: boolean;
  emails: Record<string, string | null>;
};

export function customerEmailStatusLabel(status: CustomerEmailStatus): string {
  if (status === "found") return "Ready";
  if (status === "missing") return "Missing email";
  if (status === "invalid") return "Invalid email";
  return "Xref not loaded";
}

export function normalizeCustomerEmail(value: unknown): string | null {
  const raw = String(value == null ? "" : value).trim().toLowerCase();
  if (!raw || raw.length > 254) return null;
  const at = raw.indexOf("@");
  if (at <= 0) return null;
  const dot = raw.indexOf(".", at + 1);
  if (dot <= at + 1 || dot >= raw.length - 1) return null;
  if (raw.indexOf(" ") >= 0) return null;
  return raw;
}

export function emptyCustomerEmailXref(): CustomerEmailXrefLoad {
  return { loaded: false, emails: {} };
}

/**
 * Forthcoming Customer→Email xref loader.
 * When the xref lands, query it by tenant + customerIds and return
 * `{ loaded: true, emails: { [customerId]: email | null } }`.
 * A missing customer is `null` (status "missing"), not a fabricated address.
 */
export async function loadCustomerEmailXref(_opts: {
  tenantId: string;
  customerIds: string[];
}): Promise<CustomerEmailXrefLoad> {
  return emptyCustomerEmailXref();
}

export function resolveCustomerEmail(opts: {
  customerId: string;
  xref?: CustomerEmailXrefLoad | null;
  overrideEmail?: string | null;
  invalidOverride?: string | null;
}): CustomerEmailResolution {
  const customerId = String(opts.customerId || "").trim();
  const invalidRaw = String(opts.invalidOverride == null ? "" : opts.invalidOverride).trim();
  if (invalidRaw) {
    return {
      customerId: customerId,
      email: null,
      status: "invalid",
      source: "override",
      label: invalidRaw + " · invalid — blocked",
      path: CUSTOMER_EMAIL_XREF_PATH,
    };
  }
  const override = normalizeCustomerEmail(opts.overrideEmail);
  if (override) {
    return {
      customerId: customerId,
      email: override,
      status: "found",
      source: "override",
      label: override + " · this send only",
      path: CUSTOMER_EMAIL_XREF_PATH,
    };
  }

  const xref = opts.xref;
  if (!xref || !xref.loaded) {
    return {
      customerId: customerId,
      email: null,
      status: "xref_not_loaded",
      source: "stub",
      label: customerEmailStatusLabel("xref_not_loaded"),
      path: CUSTOMER_EMAIL_XREF_PATH,
    };
  }

  const key = customerId.toLowerCase();
  let email: string | null = null;
  if (Object.prototype.hasOwnProperty.call(xref.emails, customerId)) {
    email = normalizeCustomerEmail(xref.emails[customerId]);
  } else if (Object.prototype.hasOwnProperty.call(xref.emails, key)) {
    email = normalizeCustomerEmail(xref.emails[key]);
  } else {
    const ids = Object.keys(xref.emails);
    for (let i = 0; i < ids.length; i++) {
      if (ids[i].toLowerCase() === key) {
        email = normalizeCustomerEmail(xref.emails[ids[i]]);
        break;
      }
    }
  }

  if (email) {
    return {
      customerId: customerId,
      email: email,
      status: "found",
      source: "xref",
      label: email,
      path: CUSTOMER_EMAIL_XREF_PATH,
    };
  }

  return {
    customerId: customerId,
    email: null,
    status: "missing",
    source: "xref",
    label: customerEmailStatusLabel("missing"),
    path: CUSTOMER_EMAIL_XREF_PATH,
  };
}
