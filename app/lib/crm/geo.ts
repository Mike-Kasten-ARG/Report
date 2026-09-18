/**
 * CRM proximity helpers (pure).
 *
 * Distance is great-circle miles (haversine, mean Earth radius 3958.7613 mi)
 * from the browser geolocation point to a geocoded address centroid.
 *
 * Address preference (existing Inform columns only — never ALTER NTE_*):
 *   Accounts  ship_to_address1/city/state/postal_code, else bill_to_*
 *   Contacts  addr1/city/state/zip, else the linked account ship_to_*, else bill_to_*
 *
 * v1 geocodes ZIP (5-digit US) first, then city+state. Street is stored on the
 * composed address for the cache key when ZIP is missing, not used for a
 * separate street-level pin.
 */

export const CRM_GEO_EARTH_MI = 3958.7613;
export const CRM_GEO_ACCOUNT_SCAN = 4000;
export const CRM_GEO_CONTACT_SCAN = 2500;
export const CRM_GEO_CACHE_TABLE = "crm_geo_cache";

export type GeoPoint = { lat: number; lng: number };

export type ComposedAddress = {
  line1: string;
  city: string;
  state: string;
  postal: string;
  country: string;
  source: "contact" | "ship_to" | "bill_to" | "";
  key: string;
  label: string;
};

export type CustomerGeoColumns = {
  shipAddress1: string | null;
  shipCity: string | null;
  shipState: string | null;
  shipPostal: string | null;
  shipCountry: string | null;
  billAddress1: string | null;
  billCity: string | null;
  billState: string | null;
  billPostal: string | null;
  billCountry: string | null;
};

export type ContactGeoColumns = {
  address1: string | null;
  city: string | null;
  state: string | null;
  postal: string | null;
  country: string | null;
};

export type AccountGeoSelect = { column: string; alias: string };

const SHIP_LINE1 = ["ship_to_address1", "shipto_address1", "ship_address1"];
const SHIP_CITY = ["ship_to_city", "shipto_city", "ship_city"];
const SHIP_STATE = ["ship_to_state", "shipto_state", "ship_state"];
const SHIP_POSTAL = ["ship_to_postal_code", "ship_to_zip", "shipto_postal_code", "ship_zip"];
const SHIP_COUNTRY = ["ship_to_country", "shipto_country", "ship_country"];

const BILL_LINE1 = ["bill_to_address1", "billto_address1", "bill_address1"];
const BILL_CITY = ["bill_to_city", "billto_city", "bill_city"];
const BILL_STATE = ["bill_to_state", "billto_state", "bill_state"];
const BILL_POSTAL = ["bill_to_postal_code", "bill_to_zip", "billto_postal_code", "bill_zip"];
const BILL_COUNTRY = ["bill_to_country", "billto_country", "bill_country"];

const CONTACT_LINE1 = ["addr1", "address1", "address", "street"];
const CONTACT_CITY = ["city"];
const CONTACT_STATE = ["state"];
const CONTACT_POSTAL = ["zip", "postal_code", "postalcode", "zip_code"];
const CONTACT_COUNTRY = ["country"];

export function geoText(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function normalizeIdentName(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function pickNamedColumn(available: Iterable<string>, candidates: string[]): string | null {
  const byNorm: Record<string, string> = {};
  const list = Array.from(available);
  for (let i = 0; i < list.length; i++) {
    const name = String(list[i] || "").trim();
    if (!name) continue;
    const key = normalizeIdentName(name);
    if (!key || byNorm[key]) continue;
    byNorm[key] = name;
  }
  for (let i = 0; i < candidates.length; i++) {
    const hit = byNorm[normalizeIdentName(candidates[i])];
    if (hit) return hit;
  }
  return null;
}

export function pickCustomerGeoColumns(available: Iterable<string>): CustomerGeoColumns {
  return {
    shipAddress1: pickNamedColumn(available, SHIP_LINE1),
    shipCity: pickNamedColumn(available, SHIP_CITY),
    shipState: pickNamedColumn(available, SHIP_STATE),
    shipPostal: pickNamedColumn(available, SHIP_POSTAL),
    shipCountry: pickNamedColumn(available, SHIP_COUNTRY),
    billAddress1: pickNamedColumn(available, BILL_LINE1),
    billCity: pickNamedColumn(available, BILL_CITY),
    billState: pickNamedColumn(available, BILL_STATE),
    billPostal: pickNamedColumn(available, BILL_POSTAL),
    billCountry: pickNamedColumn(available, BILL_COUNTRY),
  };
}

export function pickContactGeoColumns(available: Iterable<string>): ContactGeoColumns {
  return {
    address1: pickNamedColumn(available, CONTACT_LINE1),
    city: pickNamedColumn(available, CONTACT_CITY),
    state: pickNamedColumn(available, CONTACT_STATE),
    postal: pickNamedColumn(available, CONTACT_POSTAL),
    country: pickNamedColumn(available, CONTACT_COUNTRY),
  };
}

export function customerGeoHasAddress(cols: CustomerGeoColumns): boolean {
  return !!(
    cols.shipPostal ||
    cols.shipCity ||
    cols.billPostal ||
    cols.billCity
  );
}

export function normalizePostal(value: unknown): string {
  const digits = geoText(value).replace(/\D/g, "");
  if (digits.length >= 5) return digits.slice(0, 5);
  return "";
}

export function addressKey(parts: {
  line1?: string;
  city?: string;
  state?: string;
  postal?: string;
  country?: string;
}): string {
  const postal = normalizePostal(parts.postal);
  const country = geoText(parts.country).toLowerCase() || "us";
  if (postal) return country + "|zip|" + postal;
  const city = geoText(parts.city).toLowerCase();
  const state = geoText(parts.state).toLowerCase();
  if (city && state) return country + "|city|" + city + "|" + state;
  const line1 = geoText(parts.line1).toLowerCase();
  if (line1 && (city || state)) return country + "|line|" + line1 + "|" + city + "|" + state;
  return "";
}

export function addressLabel(parts: {
  city?: string;
  state?: string;
  postal?: string;
}): string {
  const city = geoText(parts.city);
  const state = geoText(parts.state);
  const postal = normalizePostal(parts.postal) || geoText(parts.postal);
  const left = [city, state].filter(Boolean).join(", ");
  return [left, postal].filter(Boolean).join(" ");
}

function usableAddress(parts: { city?: string; state?: string; postal?: string }): boolean {
  if (normalizePostal(parts.postal)) return true;
  return !!(geoText(parts.city) && geoText(parts.state));
}

export function composeAddress(opts: {
  source: ComposedAddress["source"];
  line1?: unknown;
  city?: unknown;
  state?: unknown;
  postal?: unknown;
  country?: unknown;
}): ComposedAddress | null {
  const line1 = geoText(opts.line1);
  const city = geoText(opts.city);
  const state = geoText(opts.state);
  const postal = normalizePostal(opts.postal);
  const country = geoText(opts.country);
  if (!usableAddress({ city: city, state: state, postal: postal })) return null;
  const key = addressKey({ line1: line1, city: city, state: state, postal: postal, country: country });
  if (!key) return null;
  return {
    line1: line1,
    city: city,
    state: state,
    postal: postal,
    country: country,
    source: opts.source,
    key: key,
    label: addressLabel({ city: city, state: state, postal: postal }),
  };
}

export function composeCustomerAddress(
  row: Record<string, unknown>,
  cols: CustomerGeoColumns,
  read: (row: Record<string, unknown>, column: string | null) => unknown = readColumn
): ComposedAddress | null {
  const ship = composeAddress({
    source: "ship_to",
    line1: read(row, cols.shipAddress1),
    city: read(row, cols.shipCity),
    state: read(row, cols.shipState),
    postal: read(row, cols.shipPostal),
    country: read(row, cols.shipCountry),
  });
  if (ship) return ship;
  return composeAddress({
    source: "bill_to",
    line1: read(row, cols.billAddress1),
    city: read(row, cols.billCity),
    state: read(row, cols.billState),
    postal: read(row, cols.billPostal),
    country: read(row, cols.billCountry),
  });
}

export function composeContactAddress(
  contactRow: Record<string, unknown>,
  contactCols: ContactGeoColumns,
  accountRow?: Record<string, unknown> | null,
  accountCols?: CustomerGeoColumns | null,
  read: (row: Record<string, unknown>, column: string | null) => unknown = readColumn
): ComposedAddress | null {
  const own = composeAddress({
    source: "contact",
    line1: read(contactRow, contactCols.address1),
    city: read(contactRow, contactCols.city),
    state: read(contactRow, contactCols.state),
    postal: read(contactRow, contactCols.postal),
    country: read(contactRow, contactCols.country),
  });
  if (own) return own;
  if (!accountRow || !accountCols) return null;
  return composeCustomerAddress(accountRow, accountCols, read);
}

export function readColumn(row: Record<string, unknown>, column: string | null): unknown {
  if (!column || !row) return undefined;
  if (Object.prototype.hasOwnProperty.call(row, column)) return row[column];
  const wanted = column.toLowerCase();
  const keys = Object.keys(row);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === wanted) return row[keys[i]];
  }
  return undefined;
}

export function accountGeoSelects(cols: CustomerGeoColumns): AccountGeoSelect[] {
  const pairs: Array<[string | null, string]> = [
    [cols.shipAddress1, "account_ship_to_address1"],
    [cols.shipCity, "account_ship_to_city"],
    [cols.shipState, "account_ship_to_state"],
    [cols.shipPostal, "account_ship_to_postal_code"],
    [cols.shipCountry, "account_ship_to_country"],
    [cols.billAddress1, "account_bill_to_address1"],
    [cols.billCity, "account_bill_to_city"],
    [cols.billState, "account_bill_to_state"],
    [cols.billPostal, "account_bill_to_postal_code"],
    [cols.billCountry, "account_bill_to_country"],
  ];
  const out: AccountGeoSelect[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < pairs.length; i++) {
    const column = pairs[i][0];
    const alias = pairs[i][1];
    if (!column || seen[alias]) continue;
    seen[alias] = true;
    out.push({ column: column, alias: alias });
  }
  return out;
}

export function accountGeoRowFromAliases(row: Record<string, unknown>): Record<string, unknown> {
  return {
    ship_to_address1: readColumn(row, "account_ship_to_address1"),
    ship_to_city: readColumn(row, "account_ship_to_city"),
    ship_to_state: readColumn(row, "account_ship_to_state"),
    ship_to_postal_code: readColumn(row, "account_ship_to_postal_code"),
    ship_to_country: readColumn(row, "account_ship_to_country"),
    bill_to_address1: readColumn(row, "account_bill_to_address1"),
    bill_to_city: readColumn(row, "account_bill_to_city"),
    bill_to_state: readColumn(row, "account_bill_to_state"),
    bill_to_postal_code: readColumn(row, "account_bill_to_postal_code"),
    bill_to_country: readColumn(row, "account_bill_to_country"),
  };
}

export const ACCOUNT_GEO_ALIAS_COLUMNS: CustomerGeoColumns = {
  shipAddress1: "ship_to_address1",
  shipCity: "ship_to_city",
  shipState: "ship_to_state",
  shipPostal: "ship_to_postal_code",
  shipCountry: "ship_to_country",
  billAddress1: "bill_to_address1",
  billCity: "bill_to_city",
  billState: "bill_to_state",
  billPostal: "bill_to_postal_code",
  billCountry: "bill_to_country",
};

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMiles(from: GeoPoint, to: GeoPoint): number {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * CRM_GEO_EARTH_MI * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function formatMiles(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "";
  if (value < 10) return value.toFixed(1) + " mi";
  return Math.round(value).toLocaleString("en-US") + " mi";
}

export function parseGeoOrigin(latRaw: unknown, lngRaw: unknown): GeoPoint | null {
  const lat = typeof latRaw === "number" ? latRaw : parseFloat(geoText(latRaw));
  const lng = typeof lngRaw === "number" ? lngRaw : parseFloat(geoText(lngRaw));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat: lat, lng: lng };
}

export function parseNearSort(value: unknown): boolean {
  const raw = geoText(value).toLowerCase();
  return raw === "near" || raw === "nearest" || raw === "distance" || raw === "closest";
}

export function sortByDistance<T>(
  rows: T[],
  distanceOf: (row: T) => number | null | undefined
): T[] {
  const ranked = rows.slice();
  ranked.sort(function (left, right) {
    const a = distanceOf(left);
    const b = distanceOf(right);
    const aOk = a != null && Number.isFinite(a);
    const bOk = b != null && Number.isFinite(b);
    if (aOk && bOk) return (a as number) - (b as number);
    if (aOk) return -1;
    if (bOk) return 1;
    return 0;
  });
  return ranked;
}

export function parseGeoSearchParams(searchParams: URLSearchParams): {
  near: boolean;
  origin: GeoPoint | null;
} {
  const origin = parseGeoOrigin(
    searchParams.get("lat") || searchParams.get("latitude"),
    searchParams.get("lng") || searchParams.get("lon") || searchParams.get("longitude")
  );
  const near = parseNearSort(searchParams.get("sort")) && !!origin;
  return { near: near, origin: near ? origin : null };
}
