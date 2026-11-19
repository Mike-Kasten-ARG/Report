import { getSql } from "../db";
import {
  collectionsSetupErrorMessage,
  collectionsTablesReadable,
  isCollectionsMissingRelation,
  isCollectionsPermissionError,
} from "./dbAccess";
import {
  collectionsClientError,
  isCollectionsClientError,
} from "./clientError";
import {
  bodyFromParagraphs,
  isSeededLetterKey,
  paragraphsFromBody,
  seedLetterMasters,
  type CollectionLetterMaster,
  type LetterTypeWrite,
} from "./letterTypes";

export function letterTypeDbSetupError(e: any) {
  return collectionsSetupErrorMessage(
    e,
    "TODO(backend): create public.collection_letter_types as the database owner (see app/lib/collections/letter-types.sql), then GRANT SELECT/INSERT/UPDATE to the app role."
  );
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function boolish(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "t" || value === "true" || value === 1 || value === "1") return true;
  if (value === false || value === "f" || value === "false" || value === 0 || value === "0") return false;
  return fallback;
}

function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value));
  if (!isNaN(d.getTime())) return d.toISOString();
  return null;
}

export function mapLetterTypeRow(row: unknown): CollectionLetterMaster | null {
  if (!row || typeof row !== "object") return null;
  const rec = row as Record<string, unknown>;
  const id = text(rec.id);
  const key = text(rec.key) || id;
  const name = text(rec.name) || key;
  if (!id && !key) return null;
  let paragraphs: string[] = [];
  if (Array.isArray(rec.paragraphs)) {
    paragraphs = paragraphsFromBody(rec.paragraphs.join("\n\n"));
  } else if (typeof rec.paragraphs === "string") {
    try {
      const parsed = JSON.parse(rec.paragraphs);
      if (Array.isArray(parsed)) paragraphs = paragraphsFromBody(parsed.join("\n\n"));
      else paragraphs = paragraphsFromBody(rec.paragraphs);
    } catch {
      paragraphs = paragraphsFromBody(rec.paragraphs);
    }
  }
  const sortRaw = Number(rec.sort_order != null ? rec.sort_order : rec.sortOrder);
  return {
    id: id || key,
    name: name,
    key: key || id,
    subject: text(rec.subject),
    greeting: text(rec.greeting),
    paragraphs: paragraphs,
    closing: String(rec.closing == null ? "" : rec.closing),
    body: bodyFromParagraphs(paragraphs),
    active: boolish(rec.active, true),
    seeded: boolish(rec.seeded, isSeededLetterKey(id || key)),
    sortOrder: Number.isFinite(sortRaw) ? sortRaw : 100,
    updatedAt: isoOrNull(rec.updated_at != null ? rec.updated_at : rec.updatedAt),
  };
}

export function letterTypePublicJson(row: CollectionLetterMaster): { id: string; name: string; key: string } {
  return { id: row.id, name: row.name, key: row.key };
}

export function letterTypeMasterJson(row: CollectionLetterMaster) {
  return {
    id: row.id,
    name: row.name,
    key: row.key,
    subject: row.subject,
    greeting: row.greeting,
    paragraphs: row.paragraphs.slice(),
    closing: row.closing,
    body: row.body,
    active: row.active,
    seeded: row.seeded,
    sortOrder: row.sortOrder,
    updatedAt: row.updatedAt,
  };
}

export async function ensureLetterTypeSchema() {
  const sql = getSql();
  if (
    await collectionsTablesReadable(async function () {
      await sql`SELECT 1 FROM public.collection_letter_types LIMIT 0`;
    }, letterTypeDbSetupError)
  ) {
    return;
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.collection_letter_types (
        id text PRIMARY KEY,
        name text NOT NULL,
        key text NOT NULL UNIQUE,
        subject text NOT NULL DEFAULT '',
        greeting text NOT NULL DEFAULT '',
        paragraphs jsonb NOT NULL DEFAULT '[]'::jsonb,
        closing text NOT NULL DEFAULT '',
        active boolean NOT NULL DEFAULT true,
        seeded boolean NOT NULL DEFAULT false,
        sort_order integer NOT NULL DEFAULT 100,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_letter_types_active_sort_idx
      ON public.collection_letter_types (active, sort_order, name)
    `;
  } catch (e: any) {
    throw new Error(letterTypeDbSetupError(e));
  }
}

async function seedLetterTypesIfMissing() {
  const sql = getSql();
  const seeds = seedLetterMasters();
  for (let i = 0; i < seeds.length; i++) {
    const seed = seeds[i];
    const paragraphsJson = JSON.stringify(seed.paragraphs);
    await sql`
      INSERT INTO public.collection_letter_types (
        id, name, key, subject, greeting, paragraphs, closing, active, seeded, sort_order, created_at, updated_at
      )
      SELECT
        ${seed.id},
        ${seed.name},
        ${seed.key},
        ${seed.subject},
        ${seed.greeting},
        ${paragraphsJson}::jsonb,
        ${seed.closing},
        true,
        true,
        ${seed.sortOrder},
        now(),
        now()
      WHERE NOT EXISTS (
        SELECT 1 FROM public.collection_letter_types
        WHERE id = ${seed.id} OR key = ${seed.key}
      )
    `;
  }
}

async function loadMastersFromDb(): Promise<CollectionLetterMaster[]> {
  await ensureLetterTypeSchema();
  try {
    await seedLetterTypesIfMissing();
  } catch (e: any) {
    if (!isCollectionsPermissionError(e) && !isCollectionsMissingRelation(e)) throw e;
    // SELECT grant without INSERT: list existing rows; do not invent a create.
  }
  const sql = getSql();
  const rows = await sql`
    SELECT id, name, key, subject, greeting, paragraphs, closing, active, seeded, sort_order, updated_at
    FROM public.collection_letter_types
    ORDER BY sort_order ASC, name ASC, key ASC
  `;
  const out: CollectionLetterMaster[] = [];
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapLetterTypeRow(rows[i]);
    if (mapped) out.push(mapped);
  }
  return out;
}

export async function listLetterTypeMasters(opts?: {
  activeOnly?: boolean;
  /** Default true for master UI. Print-pack PDF sets false so missing DB is an honest error. */
  seedFallback?: boolean;
}): Promise<CollectionLetterMaster[]> {
  try {
    const rows = await loadMastersFromDb();
    if (opts && opts.activeOnly) {
      const active: CollectionLetterMaster[] = [];
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].active) active.push(rows[i]);
      }
      return active;
    }
    return rows;
  } catch (e: any) {
    if (isCollectionsPermissionError(e) || isCollectionsMissingRelation(e)) {
      if (opts && opts.seedFallback === false) {
        throw new Error(letterTypeDbSetupError(e));
      }
      const seeds = seedLetterMasters();
      if (opts && opts.activeOnly) return seeds;
      return seeds;
    }
    throw e;
  }
}

function findMaster(rows: CollectionLetterMaster[], idOrKey: string): CollectionLetterMaster | null {
  const needle = text(idOrKey);
  if (!needle) return null;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.id === needle || row.key === needle) return row;
  }
  return null;
}

export async function getLetterTypeMaster(idOrKey: string): Promise<CollectionLetterMaster | null> {
  const rows = await loadMastersFromDb();
  return findMaster(rows, idOrKey);
}

async function nextSortOrder(): Promise<number> {
  const sql = getSql();
  const rows = await sql`SELECT COALESCE(MAX(sort_order), 0)::int AS n FROM public.collection_letter_types`;
  const n = rows[0] && (rows[0] as { n?: unknown }).n;
  const max = Number(n);
  return (Number.isFinite(max) ? max : 0) + 10;
}

export async function createLetterTypeMaster(write: LetterTypeWrite): Promise<CollectionLetterMaster> {
  try {
    await ensureLetterTypeSchema();
    await seedLetterTypesIfMissing();
    const existing = await getLetterTypeMaster(write.key);
    if (existing) {
      throw collectionsClientError(400, "A letter type with that key already exists.");
    }
    const sql = getSql();
    const sortOrder = write.sortOrder != null ? write.sortOrder : await nextSortOrder();
    const paragraphsJson = JSON.stringify(write.paragraphs);
    await sql`
      INSERT INTO public.collection_letter_types (
        id, name, key, subject, greeting, paragraphs, closing, active, seeded, sort_order, created_at, updated_at
      )
      VALUES (
        ${write.key},
        ${write.name},
        ${write.key},
        ${write.subject},
        ${write.greeting},
        ${paragraphsJson}::jsonb,
        ${write.closing},
        ${write.active},
        false,
        ${sortOrder},
        now(),
        now()
      )
    `;
    const saved = await getLetterTypeMaster(write.key);
    if (!saved) throw new Error("Letter type was not saved.");
    return saved;
  } catch (e: any) {
    if (isCollectionsClientError(e)) throw e;
    const known = String((e && e.message) || "");
    if (known === "Letter type was not saved.") throw e;
    if (isCollectionsPermissionError(e) || isCollectionsMissingRelation(e)) {
      throw new Error(letterTypeDbSetupError(e));
    }
    if (/duplicate|unique/i.test(known)) {
      throw collectionsClientError(400, "A letter type with that key already exists.");
    }
    throw e;
  }
}

export async function updateLetterTypeMaster(
  idOrKey: string,
  write: LetterTypeWrite
): Promise<CollectionLetterMaster> {
  try {
    await ensureLetterTypeSchema();
    await seedLetterTypesIfMissing();
    const existing = await getLetterTypeMaster(idOrKey);
    if (!existing) throw collectionsClientError(404, "Letter type not found.");
    const sql = getSql();
    const sortOrder = write.sortOrder != null ? write.sortOrder : existing.sortOrder;
    const paragraphsJson = JSON.stringify(write.paragraphs);
    const rows = await sql`
      UPDATE public.collection_letter_types
      SET
        name = ${write.name},
        subject = ${write.subject},
        greeting = ${write.greeting},
        paragraphs = ${paragraphsJson}::jsonb,
        closing = ${write.closing},
        active = ${write.active},
        sort_order = ${sortOrder},
        updated_at = now()
      WHERE id = ${existing.id}
      RETURNING id, name, key, subject, greeting, paragraphs, closing, active, seeded, sort_order, updated_at
    `;
    const mapped = rows[0] ? mapLetterTypeRow(rows[0]) : null;
    if (!mapped) throw new Error("Letter type was not updated.");
    return mapped;
  } catch (e: any) {
    if (isCollectionsClientError(e)) throw e;
    if (isCollectionsPermissionError(e) || isCollectionsMissingRelation(e)) {
      throw new Error(letterTypeDbSetupError(e));
    }
    throw e;
  }
}
