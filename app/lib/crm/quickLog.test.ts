import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CrmMobileQuickLog from "../../components/crm/CrmMobileQuickLog";
import { CRM_NAV } from "./nav";
import { gatedProductIdForPath, isCrmPath, isMasterOnlyAppPath } from "../products";
import {
  CRM_ACTIVITIES_API,
  CRM_QUICK_LOG_HREF,
  CRM_QUICK_LOG_SLOT,
  CRM_QUICK_LOG_TYPES,
  buildCrmQuickLogPayload,
  crmActivityWriteApi,
  crmQuickLogHref,
  crmQuickLogSubmitLabel,
  crmQuickLogTypeLabel,
  parseCrmQuickLogType,
} from "./quickLog";

const here = dirname(fileURLToPath(import.meta.url));

test("quick-log routes stay off CRM_NAV and on the CRM product gate", function () {
  assert.equal(CRM_QUICK_LOG_HREF, "/crm/log");
  assert.equal(CRM_ACTIVITIES_API, "/api/crm/activities");
  assert.equal(crmActivityWriteApi(), "/api/crm/activities");
  assert.equal(CRM_QUICK_LOG_SLOT, "mobile-quick-log");
  assert.deepEqual(CRM_QUICK_LOG_TYPES, ["call", "email", "note"]);
  assert.equal(
    CRM_NAV.some(function (item) {
      return item.path === CRM_QUICK_LOG_HREF || item.id === "log";
    }),
    false
  );
  assert.equal(isCrmPath(CRM_QUICK_LOG_HREF), true);
  assert.equal(isMasterOnlyAppPath(CRM_QUICK_LOG_HREF), true);
  assert.equal(isMasterOnlyAppPath(CRM_ACTIVITIES_API), true);
  assert.equal(gatedProductIdForPath(CRM_ACTIVITIES_API), "crm");
  assert.equal(gatedProductIdForPath(CRM_QUICK_LOG_HREF), "crm");
});

test("quick-log types are call|email|note and meeting falls back to note", function () {
  assert.equal(parseCrmQuickLogType("call"), "call");
  assert.equal(parseCrmQuickLogType("phone"), "call");
  assert.equal(parseCrmQuickLogType("EMAIL"), "email");
  assert.equal(parseCrmQuickLogType("mail"), "email");
  assert.equal(parseCrmQuickLogType("meeting"), "note");
  assert.equal(parseCrmQuickLogType(""), "note");
  assert.equal(crmQuickLogTypeLabel("call"), "Call");
  assert.equal(crmQuickLogTypeLabel("email"), "Email");
  assert.equal(crmQuickLogTypeLabel("note"), "Note");
  assert.equal(crmQuickLogSubmitLabel("call"), "Log call");
  assert.equal(crmQuickLogSubmitLabel("email"), "Log email");
  assert.equal(crmQuickLogSubmitLabel(""), "Log note");
});

test("quick-log href and payload stay account|contact writes", function () {
  assert.equal(crmQuickLogHref(), "/crm/log");
  assert.equal(
    crmQuickLogHref({ entityType: "account", entityId: "a1", entityName: "Acme", noteType: "call" }),
    "/crm/log?entityType=account&entityId=a1&entityName=Acme&noteType=call"
  );
  assert.equal(crmQuickLogHref({ entityType: "opportunity", entityId: "o1" }), "/crm/log?entityId=o1");
  const payload = buildCrmQuickLogPayload({
    entityType: "CONTACT",
    entityId: "c1",
    entityName: "Pat",
    nteCustomerId: "a1",
    noteType: "phone",
    body: "  Left voicemail  ",
  });
  assert.deepEqual(payload, {
    entityType: "contact",
    entityId: "c1",
    entityName: "Pat",
    nteCustomerId: "a1",
    noteType: "call",
    body: "Left voicemail",
  });
  assert.equal(buildCrmQuickLogPayload({ entityType: "account", entityId: "a9", body: "hi" }).nteCustomerId, "a9");
  assert.throws(function () {
    buildCrmQuickLogPayload({ entityType: "opportunity", entityId: "o1", body: "hi" });
  }, /account or contact/);
  assert.throws(function () {
    buildCrmQuickLogPayload({ entityType: "account", entityId: "a1", body: "   " });
  }, /required/);
});

test("quick-log page is chrome-first and activities aliases the existing write API", function () {
  const page = readFileSync(join(here, "../../crm/log/page.tsx"), "utf8");
  assert.match(page, /CrmPageHeader/);
  assert.match(page, /CrmMobileQuickLog/);
  assert.doesNotMatch(page, /listCrmActivity/);
  assert.doesNotMatch(page, /from "\.\.\/\.\.\/lib\/crm\/activity"/);
  const client = readFileSync(join(here, "../../components/crm/CrmMobileQuickLog.tsx"), "utf8");
  assert.match(client, /data-crm-slot=\{CRM_QUICK_LOG_SLOT\}/);
  assert.match(client, /postCrmQuickLog/);
  assert.match(client, /min-h-12/);
  assert.match(client, /Today/);
  assert.doesNotMatch(client, /meeting/);
  assert.doesNotMatch(client, /commission/i);
  assert.doesNotMatch(client, /collections/i);
  assert.doesNotMatch(client, /Hermes/i);
  const api = readFileSync(join(here, "../../api/crm/activities/route.ts"), "utf8");
  assert.match(api, /export \{ GET, POST \} from "\.\.\/activity\/route"/);
  assert.doesNotMatch(api, /CREATE TABLE/);
  const writeClient = readFileSync(join(here, "quickLogClient.ts"), "utf8");
  assert.match(writeClient, /CRM_ACTIVITIES_API/);
  assert.match(writeClient, /method: "POST"/);
  assert.doesNotMatch(writeClient, /\/api\/collections/);
  assert.doesNotMatch(writeClient, /commission/i);
});

test("postCrmQuickLog posts call|email|note to /api/crm/activities", async function () {
  const { postCrmQuickLog } = await import("./quickLogClient");
  const calls: Array<{ url: string; init: RequestInit }> = [];
  async function fetcher(url: string | URL | Request, init?: RequestInit): Promise<Response> {
    calls.push({ url: String(url), init: init || {} });
    return {
      ok: true,
      status: 200,
      json: async function () {
        return {
          note: {
            id: "n1",
            customer_id: "a1",
            type: "call",
            subject: "Left voicemail",
            body: "Left voicemail",
            created_at: "2026-09-18T05:00:00.000Z",
          },
          lastTouchAt: "2026-09-18T05:00:00.000Z",
        };
      },
    } as Response;
  }
  const result = await postCrmQuickLog(
    { entityType: "account", entityId: "a1", entityName: "Acme", noteType: "call", body: "Left voicemail" },
    fetcher as typeof fetch
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/crm/activities");
  assert.equal(calls[0].init.method, "POST");
  const sent = JSON.parse(String(calls[0].init.body || "{}"));
  assert.equal(sent.noteType, "call");
  assert.equal(sent.entityType, "account");
  assert.equal(result.status, 200);
  assert.equal(result.note && result.note.noteType, "call");
  assert.equal(result.note && result.note.entityId, "a1");
});

test("CrmMobileQuickLog paints call|email|note chips for a prefilled account", function () {
  const html = renderToStaticMarkup(
    createElement(CrmMobileQuickLog, {
      entityType: "account",
      entityId: "a1",
      entityName: "Acme",
      noteType: "call",
    })
  );
  assert.match(html, /data-crm-slot="mobile-quick-log"/);
  assert.match(html, /Acme/);
  assert.match(html, />Call</);
  assert.match(html, />Email</);
  assert.match(html, />Note</);
  assert.match(html, /Log call/);
  assert.doesNotMatch(html, /Meeting/);
  assert.doesNotMatch(html, /commission/i);
});
