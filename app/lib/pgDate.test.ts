import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { types } from "@neondatabase/serverless";
import { PG_DATE_OID, parsePgDate, registerPgDateParser } from "./pgDate";

test("Postgres DATE oid 1082 stays a YYYY-MM-DD string", function () {
  registerPgDateParser();
  assert.equal(PG_DATE_OID, 1082);
  assert.equal(parsePgDate("2026-10-16"), "2026-10-16");
  assert.equal(types.getTypeParser(PG_DATE_OID)("2026-10-23"), "2026-10-23");
  assert.equal(typeof types.getTypeParser(PG_DATE_OID)("2026-10-16"), "string");
  assert.equal(types.getTypeParser(PG_DATE_OID)("2026-10-16") instanceof Date, false);
});

test("getSql and CRM neon helpers register the DATE string parser", function () {
  const db = readFileSync("app/lib/db.ts", "utf8");
  const crm = readFileSync("app/lib/crm/db.ts", "utf8");
  const contacts = readFileSync("app/lib/crm/contactsDb.ts", "utf8");
  const accounts = readFileSync("app/lib/crm/accounts.ts", "utf8");
  assert.match(db, /registerPgDateParser/);
  assert.match(crm, /registerPgDateParser/);
  assert.match(contacts, /registerPgDateParser/);
  assert.match(accounts, /registerPgDateParser/);
  assert.match(db, /getSql[\s\S]*registerPgDateParser/);
  assert.match(crm, /getCrmSql[\s\S]*registerPgDateParser/);
});
