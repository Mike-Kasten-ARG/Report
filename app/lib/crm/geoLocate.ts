/**
 * CRM geocode + optional public.crm_geo_cache.
 * Probe the cache table first. Never CREATE / ALTER NTE_* or this table
 * from a request handler — owner DDL is app/lib/crm/schema.sql.
 */

import {
  CRM_GEO_CACHE_TABLE,
  addressKey,
  geoText,
  haversineMiles,
  normalizePostal,
  type ComposedAddress,
  type GeoPoint,
} from "./geo";
import { isCrmMissingRelation, isCrmPermissionError, probeCrmTable } from "./schemaErrors";

type NeonSql = ((query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>) & {
  query?: (query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
};

const memory = new Map<string, GeoPoint | null>();
let cacheReady: boolean | null = null;

async function execSql(sql: NeonSql, query: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  if (typeof sql.query === "function") {
    return sql.query(query, params);
  }
  return sql(query, params);
}

export function resetCrmGeoLocateForTests() {
  memory.clear();
  cacheReady = null;
}

export async function probeCrmGeoCache(sql: NeonSql): Promise<boolean> {
  if (cacheReady != null) return cacheReady;
  try {
    await probeCrmTable(sql, CRM_GEO_CACHE_TABLE);
    cacheReady = true;
  } catch (e: unknown) {
    if (isCrmMissingRelation(e) || isCrmPermissionError(e)) {
      cacheReady = false;
    } else {
      cacheReady = false;
    }
  }
  return cacheReady;
}

async function loadCachedPoints(sql: NeonSql, keys: string[]): Promise<Map<string, GeoPoint | null>> {
  const found = new Map<string, GeoPoint | null>();
  if (!keys.length) return found;
  const ready = await probeCrmGeoCache(sql);
  if (!ready) return found;
  const params: unknown[] = [];
  const placeholders: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    params.push(keys[i]);
    placeholders.push("$" + params.length);
  }
  try {
    const rows = await execSql(
      sql,
      "SELECT address_key, lat, lng FROM public." +
        CRM_GEO_CACHE_TABLE +
        " WHERE address_key IN (" +
        placeholders.join(", ") +
        ")",
      params
    );
    for (let i = 0; i < rows.length; i++) {
      const key = geoText(rows[i].address_key);
      if (!key) continue;
      const lat = Number(rows[i].lat);
      const lng = Number(rows[i].lng);
      found.set(key, Number.isFinite(lat) && Number.isFinite(lng) ? { lat: lat, lng: lng } : null);
    }
  } catch {
    cacheReady = false;
  }
  return found;
}

async function rememberCache(
  sql: NeonSql,
  rows: Array<{ key: string; point: GeoPoint | null; customerId?: string; contactId?: string }>
): Promise<void> {
  if (!rows.length) return;
  const ready = await probeCrmGeoCache(sql);
  if (!ready) return;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    try {
      await execSql(
        sql,
        "INSERT INTO public." +
          CRM_GEO_CACHE_TABLE +
          " (customer_id, contact_id, address_key, lat, lng, updated_at)" +
          " VALUES ($1, $2, $3, $4, $5, now())" +
          " ON CONFLICT (address_key) DO UPDATE SET" +
          " lat = EXCLUDED.lat, lng = EXCLUDED.lng," +
          " customer_id = COALESCE(EXCLUDED.customer_id, public." +
          CRM_GEO_CACHE_TABLE +
          ".customer_id)," +
          " contact_id = COALESCE(EXCLUDED.contact_id, public." +
          CRM_GEO_CACHE_TABLE +
          ".contact_id)," +
          " updated_at = now()",
        [
          row.customerId || null,
          row.contactId || null,
          row.key,
          row.point ? row.point.lat : null,
          row.point ? row.point.lng : null,
        ]
      );
    } catch {
      cacheReady = false;
      return;
    }
  }
}

async function geocodeUsZip(zip: string): Promise<GeoPoint | null> {
  const res = await fetch("https://api.zippopotam.us/us/" + zip, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(function () {
    return null;
  })) as { places?: Array<{ latitude?: string; longitude?: string }> } | null;
  const place = data && data.places && data.places[0];
  const lat = Number(place && place.latitude);
  const lng = Number(place && place.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat: lat, lng: lng };
}

async function geocodeCensusLine(line: string): Promise<GeoPoint | null> {
  const url =
    "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=" +
    encodeURIComponent(line);
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) return null;
  const data = (await res.json().catch(function () {
    return null;
  })) as {
    result?: { addressMatches?: Array<{ coordinates?: { x?: number; y?: number } }> };
  } | null;
  const match = data && data.result && data.result.addressMatches && data.result.addressMatches[0];
  const coords = match && match.coordinates;
  const lat = Number(coords && coords.y);
  const lng = Number(coords && coords.x);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat: lat, lng: lng };
}

export async function geocodeComposedAddress(address: ComposedAddress): Promise<GeoPoint | null> {
  const zip = normalizePostal(address.postal);
  if (zip) {
    const byZip = await geocodeUsZip(zip);
    if (byZip) return byZip;
  }
  const cityState = [address.city, address.state].filter(Boolean).join(", ");
  if (cityState) {
    const line = [address.line1, cityState, zip || address.postal].filter(Boolean).join(", ");
    return geocodeCensusLine(line);
  }
  return null;
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Math.max(1, Math.min(limit, items.length || 1));
  async function worker() {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await fn(items[i]);
    }
  }
  const jobs: Promise<void>[] = [];
  for (let i = 0; i < workers; i++) jobs.push(worker());
  await Promise.all(jobs);
  return out;
}

export async function resolveAddressPoints(
  sql: NeonSql,
  addresses: ComposedAddress[],
  opts?: { customerId?: string; contactId?: string }
): Promise<Map<string, GeoPoint | null>> {
  const unique: ComposedAddress[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < addresses.length; i++) {
    const key = addresses[i].key || addressKey(addresses[i]);
    if (!key || seen[key]) continue;
    seen[key] = true;
    unique.push(addresses[i].key ? addresses[i] : { ...addresses[i], key: key });
  }

  const resolved = new Map<string, GeoPoint | null>();
  const missing: ComposedAddress[] = [];
  for (let i = 0; i < unique.length; i++) {
    const key = unique[i].key;
    if (memory.has(key)) {
      resolved.set(key, memory.get(key) || null);
    } else {
      missing.push(unique[i]);
    }
  }

  const cached = await loadCachedPoints(
    sql,
    missing.map(function (row) {
      return row.key;
    })
  );
  const still: ComposedAddress[] = [];
  for (let i = 0; i < missing.length; i++) {
    const key = missing[i].key;
    if (cached.has(key)) {
      const point = cached.get(key) || null;
      memory.set(key, point);
      resolved.set(key, point);
    } else {
      still.push(missing[i]);
    }
  }

  const fresh = await mapPool(still, 8, async function (address) {
    try {
      const point = await geocodeComposedAddress(address);
      return { key: address.key, point: point };
    } catch {
      return { key: address.key, point: null };
    }
  });

  const writes: Array<{ key: string; point: GeoPoint | null; customerId?: string; contactId?: string }> = [];
  for (let i = 0; i < fresh.length; i++) {
    memory.set(fresh[i].key, fresh[i].point);
    resolved.set(fresh[i].key, fresh[i].point);
    writes.push({
      key: fresh[i].key,
      point: fresh[i].point,
      customerId: opts && opts.customerId,
      contactId: opts && opts.contactId,
    });
  }
  await rememberCache(sql, writes);
  return resolved;
}

export async function attachDistances<T>(
  sql: NeonSql,
  rows: T[],
  opts: {
    origin: GeoPoint;
    addressOf: (row: T) => ComposedAddress | null;
  }
): Promise<Array<{ row: T; address: ComposedAddress | null; distanceMiles: number | null }>> {
  const addresses: ComposedAddress[] = [];
  for (let i = 0; i < rows.length; i++) {
    const address = opts.addressOf(rows[i]);
    if (address) addresses.push(address);
  }
  const points = await resolveAddressPoints(sql, addresses);
  const out: Array<{ row: T; address: ComposedAddress | null; distanceMiles: number | null }> = [];
  for (let i = 0; i < rows.length; i++) {
    const address = opts.addressOf(rows[i]);
    const point = address ? points.get(address.key) || null : null;
    out.push({
      row: rows[i],
      address: address,
      distanceMiles: point ? haversineMiles(opts.origin, point) : null,
    });
  }
  return out;
}
