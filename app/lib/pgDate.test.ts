import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { types } from "@neondatabase/serverless";
import {
  PG_DATE_ARRAY_OID,
  PG_DATE_OID,
  parsePgDate,
  parsePgDateArray,
  parsePgTextArray,
  registerPgDateParser,
} from "./pgDate";

test("Postgres DATE oid 1082 stays a YYYY-MM-DD string", function () {
  assert.equal(PG_DATE_OID, 1082);
  assert.equal(parsePgDate("2026-10-16"), "2026-10-16");
  assert.equal(types.getTypeParser(PG_DATE_OID)("2026-10-23"), "2026-10-23");
  assert.equal(typeof types.getTypeParser(PG_DATE_OID)("2026-10-16"), "string");
  assert.equal(types.getTypeParser(PG_DATE_OID)("2026-10-16") instanceof Date, false);
});

test("Postgres DATE[] oid 1182 stays a string array", function () {
  assert.equal(PG_DATE_ARRAY_OID, 1182);
  const parsed = parsePgDateArray("{2026-10-16,2026-10-23}");
  assert.deepEqual(parsed, ["2026-10-16", "2026-10-23"]);
  assert.equal(typeof parsed[0], "string");
  assert.equal(Object.prototype.toString.call(parsed[0]), "[object String]");
  assert.deepEqual(types.getTypeParser(PG_DATE_ARRAY_OID)("{2026-03-08,2026-11-01}"), [
    "2026-03-08",
    "2026-11-01",
  ]);
  assert.deepEqual(parsePgTextArray("{2026-10-23,NULL}"), ["2026-10-23", null]);
  assert.deepEqual(parsePgDateArray("{2026-10-23,NULL}"), ["2026-10-23", null]);
  assert.deepEqual(parsePgTextArray("{}"), []);
  assert.deepEqual(parsePgTextArray('{"2026-10-23","2026-11-01"}'), ["2026-10-23", "2026-11-01"]);
  const src = readFileSync("app/lib/pgDate.ts", "utf8");
  assert.doesNotMatch(src, /arrayParser/);
});

test("DATE parsers register eagerly at module load", function () {
  const src = readFileSync("app/lib/pgDate.ts", "utf8");
  assert.match(src, /registerPgDateParser\(\);\s*$/m);
  assert.equal(types.getTypeParser(PG_DATE_OID)("2026-10-16"), "2026-10-16");
  assert.deepEqual(types.getTypeParser(PG_DATE_ARRAY_OID)("{2026-10-16}"), ["2026-10-16"]);
  registerPgDateParser();
});

test("getSql and CRM neon helpers register the DATE string parser", function () {
  const db = readFileSync("app/lib/db.ts", "utf8");
  const crm = readFileSync("app/lib/crm/db.ts", "utf8");
  const contacts = readFileSync("app/lib/crm/contactsDb.ts", "utf8");
  const accounts = readFileSync("app/lib/crm/accountsSql.ts", "utf8");
  assert.match(db, /registerPgDateParser/);
  assert.match(crm, /registerPgDateParser/);
  assert.match(contacts, /registerPgDateParser/);
  assert.match(accounts, /registerPgDateParser/);
  assert.match(db, /getSql[\s\S]*registerPgDateParser/);
  assert.match(crm, /getCrmSql[\s\S]*registerPgDateParser/);
  assert.match(accounts, /getCrmAccountsSql[\s\S]*registerPgDateParser/);
});
