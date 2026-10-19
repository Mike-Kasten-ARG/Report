import { isUuid } from "../askSaved/ids";
import { ArHttpError } from "./errors";
import { asText, getArSql } from "./sql";

export function requireUuid(raw: unknown, field = "id"): string {
  const id = asText(raw);
  if (!isUuid(id)) throw new ArHttpError(404, "Not found");
  return id;
}

export function requireSafeInteger(raw: unknown, field: string): number {
  if (typeof raw === "bigint") {
    if (raw > BigInt(Number.MAX_SAFE_INTEGER) || raw < BigInt(Number.MIN_SAFE_INTEGER)) {
      throw new ArHttpError(400, field + " must be a safe integer");
    }
    return Number(raw);
  }
  if (typeof raw === "number") {
    if (!Number.isSafeInteger(raw)) throw new ArHttpError(400, field + " must be a safe integer");
    return raw;
  }
  if (typeof raw === "string" && /^-?\d+$/.test(raw.trim())) {
    const n = Number(raw.trim());
    if (!Number.isSafeInteger(n)) throw new ArHttpError(400, field + " must be a safe integer");
    return n;
  }
  throw new ArHttpError(400, field + " is required");
}

export function requireRequiredNumber(raw: unknown, field: string): number {
  if (typeof raw !== "number" && typeof raw !== "bigint") {
    throw new ArHttpError(400, field + " is required");
  }
  return requireSafeInteger(raw, field);
}

export function requirePositiveCents(raw: unknown, field = "amountCents"): number {
  const n = requireSafeInteger(raw, field);
  if (n <= 0) throw new ArHttpError(400, field + " must be a positive integer");
  return n;
}

export function requireBoolean(raw: unknown, field: string): boolean {
  if (raw === true || raw === false) return raw;
  throw new ArHttpError(400, field + " must be a boolean");
}

export function optionalBoolean(raw: unknown, field: string): boolean | undefined {
  if (raw === undefined || raw === null) return undefined;
  return requireBoolean(raw, field);
}

export async function requireExistingTenantId(raw: unknown): Promise<string | null> {
  if (raw == null || String(raw).trim() === "") return null;
  const id = asText(raw);
  if (!isUuid(id)) throw new ArHttpError(400, "tenantId is invalid");
  const sql = getArSql();
  const rows = await sql`
    SELECT id FROM public.tenants
    WHERE id = ${id}::uuid
      AND deleted_at IS NULL
    LIMIT 1
  `;
  if (!rows || !rows[0]) throw new ArHttpError(400, "tenantId not found");
  return id;
}
