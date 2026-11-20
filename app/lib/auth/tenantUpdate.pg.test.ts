import assert from "node:assert/strict";
import { test } from "node:test";
import { AUDIT_ACTIONS } from "../audit/actions";
import { buildTenantIdentityUpdateQuery } from "./tenantUpdate";

const SS_ID = "33333333-3333-3333-3333-333333333333";
const ACTOR_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

async function seedIdentityTables(db: { exec: (sql: string) => Promise<unknown> }) {
  await db.exec(
    "CREATE SCHEMA IF NOT EXISTS public;" +
      "CREATE TABLE public.tenants (" +
      "  id uuid PRIMARY KEY," +
      "  name text," +
      "  slug text," +
      "  company_tag text," +
      "  active boolean," +
      "  deleted_at timestamptz" +
      ");" +
      "CREATE TABLE public.audit_events (" +
      "  tenant_id uuid," +
      "  actor_user_id uuid," +
      "  actor_username text," +
      "  action text," +
      "  entity_type text," +
      "  entity_id text," +
      "  summary text," +
      "  before_json jsonb," +
      "  after_json jsonb," +
      "  ip text," +
      "  user_agent text" +
      ");" +
      "INSERT INTO public.tenants (id, name, slug, company_tag, active, deleted_at) VALUES (" +
      "  '" +
      SS_ID +
      "'::uuid, 'Supply Solutions', 'ss', 'ss', true, NULL);"
  );
}

test("tenant identity save SQL runs on Postgres-shaped binds (unused $n is 42P18)", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await seedIdentityTables(db);

    let untypedCode = "";
    let untypedMessage = "";
    try {
      await db.query("SELECT $1::text, $3::text", ["a", "b", "c"]);
    } catch (err) {
      untypedCode = String((err as { code?: unknown }).code || "");
      untypedMessage = String((err as { message?: unknown }).message || err);
      if (!untypedCode && /42P08|42P18/.test(untypedMessage)) {
        untypedCode = untypedMessage.indexOf("42P08") >= 0 ? "42P08" : "42P18";
      }
    }
    assert.equal(
      untypedCode === "42P08" || untypedCode === "42P18" || /could not determine data type of parameter \$2/i.test(untypedMessage),
      true,
      untypedMessage || "unreferenced $2 must raise 42P18 (or PG 42P08)"
    );

    const query = buildTenantIdentityUpdateQuery({
      tenantId: SS_ID,
      name: "Supply Co",
      slug: "ss",
      companyTag: "ss",
      slugChanging: false,
      tagChanging: false,
      nameChanging: true,
      actorUserId: ACTOR_ID,
      actorUsername: "master",
      ip: "203.0.113.9",
      userAgent: "TenantEditTest/1.0",
    });
    const gappedText = query.text
      .replace(/\$12::boolean/g, "$13::boolean")
      .replace(/\$11::text/g, "$12::text")
      .replace(/\$10::text/g, "$11::text");
    const gappedValues = query.values.slice();
    gappedValues.splice(
      9,
      0,
      JSON.stringify({ name: "Supply Co", slug: "ss", companyTag: "ss" })
    );
    let gapCode = "";
    let gapMessage = "";
    try {
      await db.query(gappedText, gappedValues);
    } catch (err) {
      gapCode = String((err as { code?: unknown }).code || "");
      gapMessage = String((err as { message?: unknown }).message || err);
    }
    assert.equal(
      gapCode === "42P18" || /could not determine data type of parameter \$10/i.test(gapMessage),
      true,
      gapMessage || "N1 leftover $10 afterJson bind must raise 42P18"
    );

    const result = await db.query(query.text, query.values);
    const row = (result.rows && result.rows[0] ? result.rows[0] : {}) as {
      status?: unknown;
      name?: unknown;
      slug?: unknown;
      company_tag?: unknown;
      audit_n?: unknown;
    };
    assert.equal(String(row.status || ""), "ok");
    assert.equal(String(row.name || ""), "Supply Co");
    assert.equal(String(row.slug || ""), "ss");
    assert.equal(String(row.company_tag || ""), "ss");
    assert.equal(Number(row.audit_n), 1);

    const aud = await db.query(
      "SELECT action, after_json->>'name' AS name, ip, user_agent FROM public.audit_events"
    );
    const audRow = (aud.rows && aud.rows[0] ? aud.rows[0] : {}) as {
      action?: unknown;
      name?: unknown;
      ip?: unknown;
      user_agent?: unknown;
    };
    assert.equal(String(audRow.action || ""), AUDIT_ACTIONS.TENANT_UPDATE);
    assert.equal(String(audRow.name || ""), "Supply Co");
    assert.equal(String(audRow.ip || ""), "203.0.113.9");
    assert.equal(String(audRow.user_agent || ""), "TenantEditTest/1.0");
  } finally {
    await db.close();
  }
});
