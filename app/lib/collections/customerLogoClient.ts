import { CUSTOMER_LOGOS_PATH } from "./customerLogos";

export type CustomerLogoPayload = {
  customerId: string;
  logoUrl: string;
  updatedAt: string | null;
  updatedBy?: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function parseCustomerLogoPayload(payload: unknown): CustomerLogoPayload | null {
  const wrapped = asRecord(payload);
  const row = wrapped && wrapped.logo ? asRecord(wrapped.logo) : wrapped;
  if (!row) return null;
  const customerId = text(row.customerId || row.customer_id);
  const logoUrl = text(row.logoUrl || row.logo_url);
  if (!customerId || !logoUrl) return null;
  return {
    customerId: customerId,
    logoUrl: logoUrl,
    updatedAt: text(row.updatedAt || row.updated_at) || null,
    updatedBy: text(row.updatedBy || row.updated_by) || null,
  };
}

export async function fetchCustomerLogo(
  customerId: string,
  fetcher: typeof fetch = fetch
): Promise<{ logo: CustomerLogoPayload | null; error: string | null; status: number }> {
  const id = text(customerId);
  if (!id) return { logo: null, error: "Customer # is required.", status: 400 };
  try {
    const res = await fetcher(CUSTOMER_LOGOS_PATH + "?customerId=" + encodeURIComponent(id), {
      cache: "no-store",
    });
    const payload = await res.json().catch(function () {
      return null;
    });
    const row = asRecord(payload);
    if (!res.ok) {
      return {
        logo: null,
        error: text(row && row.error) || "Logo unavailable (" + res.status + ")",
        status: res.status,
      };
    }
    return { logo: parseCustomerLogoPayload(payload), error: null, status: res.status };
  } catch (e: any) {
    return {
      logo: null,
      error: e && e.message ? String(e.message) : "Logo request failed",
      status: 0,
    };
  }
}

export async function uploadCustomerLogoFile(
  customerId: string,
  file: File,
  fetcher: typeof fetch = fetch
): Promise<{ logo: CustomerLogoPayload | null; error: string | null; status: number }> {
  const id = text(customerId);
  if (!id) return { logo: null, error: "Customer # is required.", status: 400 };
  if (!file) return { logo: null, error: "Choose a PNG or JPEG logo.", status: 400 };
  try {
    const form = new FormData();
    form.set("customerId", id);
    form.set("file", file);
    const res = await fetcher(CUSTOMER_LOGOS_PATH, { method: "POST", body: form });
    const payload = await res.json().catch(function () {
      return null;
    });
    const row = asRecord(payload);
    if (!res.ok) {
      return {
        logo: null,
        error: text(row && row.error) || "Upload failed (" + res.status + ")",
        status: res.status,
      };
    }
    return { logo: parseCustomerLogoPayload(payload), error: null, status: res.status };
  } catch (e: any) {
    return {
      logo: null,
      error: e && e.message ? String(e.message) : "Upload failed",
      status: 0,
    };
  }
}

export async function saveCustomerLogoUrl(
  customerId: string,
  logoUrl: string,
  fetcher: typeof fetch = fetch
): Promise<{ logo: CustomerLogoPayload | null; error: string | null; status: number }> {
  const id = text(customerId);
  const url = text(logoUrl);
  if (!id) return { logo: null, error: "Customer # is required.", status: 400 };
  if (!url) return { logo: null, error: "Paste an https:// image URL.", status: 400 };
  try {
    const res = await fetcher(CUSTOMER_LOGOS_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customerId: id, logoUrl: url }),
    });
    const payload = await res.json().catch(function () {
      return null;
    });
    const row = asRecord(payload);
    if (!res.ok) {
      return {
        logo: null,
        error: text(row && row.error) || "Save failed (" + res.status + ")",
        status: res.status,
      };
    }
    return { logo: parseCustomerLogoPayload(payload), error: null, status: res.status };
  } catch (e: any) {
    return {
      logo: null,
      error: e && e.message ? String(e.message) : "Save failed",
      status: 0,
    };
  }
}

export async function removeCustomerLogo(
  customerId: string,
  fetcher: typeof fetch = fetch
): Promise<{ ok: boolean; error: string | null; status: number }> {
  const id = text(customerId);
  if (!id) return { ok: false, error: "Customer # is required.", status: 400 };
  try {
    const res = await fetcher(CUSTOMER_LOGOS_PATH + "?customerId=" + encodeURIComponent(id), {
      method: "DELETE",
    });
    const payload = await res.json().catch(function () {
      return null;
    });
    const row = asRecord(payload);
    if (!res.ok) {
      return {
        ok: false,
        error: text(row && row.error) || "Remove failed (" + res.status + ")",
        status: res.status,
      };
    }
    return { ok: true, error: null, status: res.status };
  } catch (e: any) {
    return {
      ok: false,
      error: e && e.message ? String(e.message) : "Remove failed",
      status: 0,
    };
  }
}
