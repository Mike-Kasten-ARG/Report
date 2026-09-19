/**
 * Import health product rollup: Ask Mike BI vs Ask Mike CRM.
 * Overall uses licensed + configured (activated) products only.
 * Empty CRM INFORM / nte_customer must not fail BI or tenant overall
 * when CRM is not licensed or not configured.
 */

import { CRM_PRODUCT_NAME, PRODUCT_NAME } from "./brand";

export type ImportHealthProductId = "bi" | "crm";

export type ImportHealthProductHealth = "fresh" | "stale" | "failed" | "partial" | "running" | "queued";

export type ImportHealthProductState = ImportHealthProductHealth | "not_licensed" | "not_configured";

export type ImportHealthProduct = {
  id: ImportHealthProductId;
  label: string;
  licensed: boolean;
  configured: boolean;
  activated: boolean;
  status: ImportHealthProductState;
  summary: string;
  note: string;
};

export type ImportHealthProducts = {
  bi: ImportHealthProduct;
  crm: ImportHealthProduct;
};

export function isCrmInformDomainId(id: string) {
  return id === "crm-inform";
}

export function isImportHealthProductHealth(status: string): status is ImportHealthProductHealth {
  return (
    status === "fresh" ||
    status === "stale" ||
    status === "failed" ||
    status === "partial" ||
    status === "running" ||
    status === "queued"
  );
}

export function summarizeProduct(status: ImportHealthProductState): string {
  if (status === "not_licensed") return "Not licensed";
  if (status === "not_configured") return "Not configured";
  if (status === "failed") return "Failed";
  if (status === "partial") return "Partial";
  if (status === "stale") return "Stale";
  if (status === "running") return "Running";
  if (status === "queued") return "Queued";
  return "Healthy";
}

export function classifyBiProduct(status: ImportHealthProductHealth): ImportHealthProduct {
  const note =
    status === "fresh"
      ? "Ask Mike BI Inform extracts look healthy for this tenant."
      : status === "failed"
        ? "An Ask Mike BI Inform domain failed to land."
        : status === "partial"
          ? "Some Ask Mike BI Inform tables landed incompletely."
          : status === "stale"
            ? "Ask Mike BI last-success is older than 24 hours, or a job is running-stale. Calendar book-through alone is not Fresh."
            : status === "running"
              ? "An Ask Mike BI extract is still running."
              : status === "queued"
                ? "An Ask Mike BI extract is queued."
                : "";
  return {
    id: "bi",
    label: PRODUCT_NAME,
    licensed: true,
    configured: true,
    activated: true,
    status: status,
    summary: summarizeProduct(status),
    note: note,
  };
}

export function classifyCrmProduct(input: {
  licensed: boolean;
  configured: boolean;
  present?: boolean;
  domainStatus?: ImportHealthProductHealth | null;
  domainNote?: string;
  probeFailed?: boolean;
  probeDetail?: string;
}): ImportHealthProduct {
  const licensed = !!input.licensed;
  const configured = !!input.configured;
  const present = !!input.present;
  let status: ImportHealthProductState;
  let activated = false;
  let note = "";

  if (!licensed) {
    status = "not_licensed";
    note =
      "Ask Mike CRM is not licensed for this tenant. Empty CRM INFORM / nte_customer does not fail Ask Mike BI or tenant overall.";
  } else if (!configured) {
    status = "not_configured";
    note =
      "Ask Mike CRM is licensed but CRM Inform is not configured. It does not fail Ask Mike BI or tenant overall.";
  } else if (input.probeFailed) {
    status = "failed";
    activated = true;
    note = input.probeDetail
      ? input.probeDetail
      : "CRM Inform warehouse could not be read. Ask Mike CRM accounts and contacts may still load on their own APIs.";
  } else if (!present) {
    status = "not_configured";
    note =
      "Ask Mike CRM is licensed, but CRM INFORM tables are not on the warehouse for this tenant. Not configured does not fail Ask Mike BI.";
  } else {
    status = input.domainStatus || "partial";
    activated = true;
    note = input.domainNote || "";
    if (status === "failed" && !note) {
      note = "CRM INFORM is empty or failed while Ask Mike CRM is licensed and configured.";
    }
  }

  return {
    id: "crm",
    label: CRM_PRODUCT_NAME,
    licensed: licensed,
    configured: configured,
    activated: activated,
    status: status,
    summary: summarizeProduct(status),
    note: note,
  };
}

export function activatedProductStatuses(products: ImportHealthProducts): ImportHealthProductHealth[] {
  const out: ImportHealthProductHealth[] = [];
  if (products.bi.activated && isImportHealthProductHealth(products.bi.status)) {
    out.push(products.bi.status);
  }
  if (products.crm.activated && isImportHealthProductHealth(products.crm.status)) {
    out.push(products.crm.status);
  }
  return out;
}

export function domainHasPresentTables(tables: { present?: boolean }[] | null | undefined) {
  if (!tables || !tables.length) return false;
  for (let i = 0; i < tables.length; i++) {
    if (tables[i].present) return true;
  }
  return false;
}
