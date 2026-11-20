import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { isIconName } from "../icons";
import {
  ASK_MIKE_ADMIN_API_PREFIX,
  ASK_MIKE_ADMIN_CHROME_LABEL,
  ASK_MIKE_ADMIN_DENIED_HREF,
  ASK_MIKE_ADMIN_EMPTY_BODY,
  ASK_MIKE_ADMIN_EMPTY_TITLE,
  ASK_MIKE_ADMIN_ERROR_TITLE,
  ASK_MIKE_ADMIN_SAVE_ERROR_TITLE,
  ASK_MIKE_ADMIN_HREF,
  ASK_MIKE_ADMIN_KICKER,
  ASK_MIKE_ADMIN_LOGIN_HREF,
  ASK_MIKE_ADMIN_NAV,
  ASK_MIKE_ADMIN_AR_HREF,
  ASK_MIKE_ADMIN_USAGE_HREF,
  ASK_MIKE_ADMIN_USERS_HREF,
  askMikeAdminActor,
  askMikeAdminApiHref,
  askMikeAdminHref,
  askMikeAdminNavActive,
  askMikeAdminOverviewTiles,
  askMikeAdminPageDenyHref,
  canAccessAskMikeAdmin,
  canShowAskMikeAdminChrome,
  isAskMikeAdminApiPath,
  isAskMikeAdminPath,
  readyAskMikeAdminNav,
} from "./askMikeAdmin";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("Ask Mike Admin route and deny hrefs are stable", function () {
  assert.equal(ASK_MIKE_ADMIN_HREF, "/admin");
  assert.equal(ASK_MIKE_ADMIN_USERS_HREF, "/admin/users");
  assert.equal(ASK_MIKE_ADMIN_USAGE_HREF, "/admin/usage");
  assert.equal(ASK_MIKE_ADMIN_AR_HREF, "/admin/ar");
  assert.equal(askMikeAdminHref("ar"), "/admin/ar");
  assert.equal(askMikeAdminApiHref("ar"), "/api/admin/ar");
  assert.equal(askMikeAdminHref("usage"), "/admin/usage");
  assert.equal(askMikeAdminApiHref("usage"), "/api/admin/usage");
  assert.equal(ASK_MIKE_ADMIN_DENIED_HREF, "/forbidden");
  assert.equal(ASK_MIKE_ADMIN_LOGIN_HREF, "/login");
  assert.equal(ASK_MIKE_ADMIN_API_PREFIX, "/api/admin");
  assert.equal(askMikeAdminHref(), "/admin");
  assert.equal(askMikeAdminHref("schedules"), "/admin/schedules");
  assert.equal(askMikeAdminHref("/saved/"), "/admin/saved");
  assert.equal(askMikeAdminApiHref("schedules"), "/api/admin/schedules");
  assert.equal(askMikeAdminPageDenyHref(true), "/forbidden");
  assert.equal(askMikeAdminPageDenyHref(false), "/login");
});

test("only Auth.js Master opens Ask Mike Admin — CRM role=master is not enough", function () {
  assert.equal(canAccessAskMikeAdmin({ isMaster: true }), true);
  assert.equal(canAccessAskMikeAdmin({ is_master: true }), true);
  assert.equal(canAccessAskMikeAdmin({ isMaster: false }), false);
  assert.equal(canAccessAskMikeAdmin({ is_master: false }), false);
  assert.equal(canAccessAskMikeAdmin(null), false);
  assert.equal(canAccessAskMikeAdmin(undefined), false);
  assert.equal(canAccessAskMikeAdmin({}), false);
  assert.equal(canAccessAskMikeAdmin({ isMaster: false, is_master: false } as { isMaster: boolean; is_master: boolean; role?: string }), false);
  const crmMaster = { role: "master" } as { role: string };
  assert.equal(canAccessAskMikeAdmin(crmMaster as { isMaster?: boolean }), false);
  assert.equal(canShowAskMikeAdminChrome({ isMaster: true }), true);
  assert.equal(canShowAskMikeAdminChrome({ isMaster: false }), false);
  assert.equal(canShowAskMikeAdminChrome(null), false);
  assert.equal(canShowAskMikeAdminChrome(crmMaster as { isMaster?: boolean }), false);
});

test("path helpers stay on /admin and /api/admin", function () {
  assert.equal(isAskMikeAdminPath("/admin"), true);
  assert.equal(isAskMikeAdminPath("/admin/users"), true);
  assert.equal(isAskMikeAdminPath("/admin/saved"), true);
  assert.equal(isAskMikeAdminPath("/administration"), false);
  assert.equal(isAskMikeAdminPath("/master-settings"), false);
  assert.equal(isAskMikeAdminPath("/forbidden"), false);
  assert.equal(isAskMikeAdminApiPath("/api/admin"), true);
  assert.equal(isAskMikeAdminApiPath("/api/admin/users"), true);
  assert.equal(isAskMikeAdminApiPath("/api/master-settings/users"), false);
});

test("overview nav is the only ready Coder 1 item and stays exact on /admin", function () {
  assert.deepEqual(readyAskMikeAdminNav(), [
    { id: "overview", name: "Overview", path: "/admin", owner: "coder-1", ready: true },
    { id: "usage", name: "Usage", path: "/admin/usage", owner: "coder-4", ready: true },
    { id: "ar", name: "AR", path: "/admin/ar", owner: "coder-3", ready: true },
    { id: "tenants", name: "Tenants", path: "/admin/tenants", owner: "coder-2", ready: true },
    { id: "users", name: "Users", path: "/admin/users", owner: "coder-3", ready: true },
    { id: "crm-users", name: "CRM Users", path: "/admin/crm-users", owner: "coder-3", ready: true },
  ]);
  let coder1 = 0;
  for (let i = 0; i < ASK_MIKE_ADMIN_NAV.length; i++) {
    if (ASK_MIKE_ADMIN_NAV[i].owner === "coder-1") coder1 += 1;
  }
  assert.equal(coder1, 1);
  assert.equal(ASK_MIKE_ADMIN_NAV.length, 6);
  assert.equal(askMikeAdminNavActive("/admin/ar", ASK_MIKE_ADMIN_AR_HREF), true);
  assert.equal(askMikeAdminNavActive("/admin/ar", ASK_MIKE_ADMIN_HREF), false);
  assert.equal(askMikeAdminNavActive("/admin", ASK_MIKE_ADMIN_HREF), true);
  assert.equal(askMikeAdminNavActive("/admin/", ASK_MIKE_ADMIN_HREF), true);
  assert.equal(askMikeAdminNavActive("/admin/users", ASK_MIKE_ADMIN_HREF, [ASK_MIKE_ADMIN_HREF, ASK_MIKE_ADMIN_USERS_HREF]), false);
  assert.equal(askMikeAdminNavActive("/admin/usage", ASK_MIKE_ADMIN_HREF), false);
  assert.equal(askMikeAdminNavActive("/admin/usage", ASK_MIKE_ADMIN_USAGE_HREF), true);
  assert.equal(askMikeAdminNavActive("/admin/users", ASK_MIKE_ADMIN_USERS_HREF), true);
  assert.equal(askMikeAdminNavActive("/admin/crm-users", ASK_MIKE_ADMIN_USERS_HREF), false);
  assert.equal(askMikeAdminNavActive("/admin/crm-users", "/admin/crm-users"), true);
  assert.equal(askMikeAdminNavActive("/admin/tenants", ASK_MIKE_ADMIN_HREF, [ASK_MIKE_ADMIN_HREF, "/admin/tenants"]), false);
  assert.equal(askMikeAdminNavActive("/admin/tenants", "/admin/tenants"), true);
  assert.equal(askMikeAdminNavActive("/crm", ASK_MIKE_ADMIN_HREF), false);
});

test("askMikeAdminActor mirrors crmAuthenticatedActor and records Master", function () {
  assert.deepEqual(askMikeAdminActor({ userId: "u1", username: "mike", isMaster: true }), {
    actorId: "u1",
    actorLabel: "mike",
    isMaster: true,
  });
  assert.deepEqual(askMikeAdminActor({ userId: "u2", name: "Pat" }), {
    actorId: "u2",
    actorLabel: "Pat",
    isMaster: false,
  });
});

test("overview launchpad lists ready sibling pages and keeps empty copy", function () {
  assert.deepEqual(askMikeAdminOverviewTiles(), [
    {
      id: "usage",
      name: "Usage",
      path: "/admin/usage",
      blurb: "Usage by tenant for BI, CRM, and Collections.",
      icon: "bar-chart-3",
    },
    {
      id: "ar",
      name: "AR",
      path: "/admin/ar",
      blurb: "Internal M Cubed bank, payables, invoices, and billing templates.",
      icon: "banknote",
    },
    {
      id: "tenants",
      name: "Tenants",
      path: "/admin/tenants",
      blurb: "Tenant catalog, company tags, and product access.",
      icon: "building-2",
    },
    {
      id: "users",
      name: "Users",
      path: "/admin/users",
      blurb: "User master, memberships, and roles.",
      icon: "user",
    },
    {
      id: "crm-users",
      name: "CRM Users",
      path: "/admin/crm-users",
      blurb: "CRM user master — tenant-scoped CRM access and book role.",
      icon: "user",
    },
  ]);
  assert.equal(ASK_MIKE_ADMIN_CHROME_LABEL, "Admin");
  assert.equal(ASK_MIKE_ADMIN_KICKER, "Ask Mike Admin");
  assert.equal(ASK_MIKE_ADMIN_EMPTY_TITLE, "Nothing to show yet");
  assert.match(ASK_MIKE_ADMIN_EMPTY_BODY, /no rows/);
  assert.equal(ASK_MIKE_ADMIN_ERROR_TITLE, "This page could not load");
  assert.equal(ASK_MIKE_ADMIN_SAVE_ERROR_TITLE, "Couldn't save");
  assert.equal(isIconName("banknote"), true);
  const tiles = askMikeAdminOverviewTiles();
  const arTile = tiles.filter(function (tile) {
    return tile.id === "ar";
  })[0];
  assert.equal(arTile.icon, "banknote");
});

test("shell, deny page, and middleware reuse existing Master session gates", function () {
  const contract = read("app/lib/auth/askMikeAdmin.ts");
  const gate = read("app/lib/auth/askMikeAdminGate.ts");
  const layout = read("app/admin/layout.tsx");
  const page = read("app/admin/page.tsx");
  const chrome = read("app/components/admin/AskMikeAdminChrome.tsx");
  const entry = read("app/components/admin/AskMikeAdminEntry.tsx");
  const empty = read("app/components/admin/AskMikeAdminEmptyState.tsx");
  const error = read("app/components/admin/AskMikeAdminErrorState.tsx");
  const sidebar = read("app/components/Sidebar.tsx");
  const crmChrome = read("app/components/CrmChrome.tsx");
  const collections = read("app/components/CollectionsShell.tsx");
  const tenants = read("app/admin/tenants/page.tsx");
  const tenantDetail = read("app/admin/tenants/[id]/page.tsx");
  const usersPage = read("app/admin/users/page.tsx");
  const usersList = read("app/components/admin/UserMasterList.tsx");
  const crmUsersPage = read("app/admin/crm-users/page.tsx");
  const crmUsersList = read("app/components/admin/CrmUserMasterList.tsx");
  const denied = read("app/forbidden/page.tsx");
  const middleware = read("middleware.ts");
  const usersApi = read("app/api/admin/users/route.ts");
  const arPage = read("app/admin/ar/page.tsx");
  const arLayout = read("app/admin/ar/layout.tsx");
  const arGuard = read("app/lib/mcubedAr/guard.ts");
  const tabs = read("app/lib/nav/tabs.ts");
  assert.doesNotMatch(contract, /from ["']\.\.\/\.\.\/\.\.\/auth["']/);
  assert.doesNotMatch(contract, /from ["']\.\/sessionTenant["']/);
  assert.match(contract, /sessionAllowsMaster/);
  assert.match(contract, /from "\.\/productAccess"/);
  assert.match(contract, /canShowAskMikeAdminChrome/);
  assert.match(gate, /requireMasterAdmin/);
  assert.match(gate, /from "\.\/sessionTenant"/);
  assert.match(gate, /from "\.\/askMikeAdmin"/);
  assert.match(layout, /requireAskMikeAdminPage/);
  assert.match(layout, /askMikeAdminGate/);
  assert.match(layout, /AskMikeAdminChrome/);
  assert.match(page, /Ask Mike Admin/);
  assert.match(page, /askMikeAdminOverviewTiles/);
  assert.match(page, /AskMikeAdminEmptyState/);
  assert.match(chrome, /ASK_MIKE_ADMIN_NAV|readyAskMikeAdminNav/);
  assert.match(chrome, /AskMikeAdminEmptyState/);
  assert.match(entry, /canShowAskMikeAdminChrome/);
  assert.match(entry, /data-testid="ask-mike-admin-chrome-entry"/);
  assert.match(empty, /UiEmpty/);
  assert.match(error, /role="alert"/);
  assert.match(sidebar, /AskMikeAdminEntry/);
  assert.match(crmChrome, /AskMikeAdminEntry/);
  assert.match(collections, /AskMikeAdminEntry/);
  assert.match(tenants, /AskMikeAdminEmptyState/);
  assert.match(tenants, /AskMikeAdminErrorState/);
  assert.match(tenantDetail, /AskMikeAdminErrorState/);
  assert.match(usersPage + usersList, /AskMikeAdminEmptyState/);
  assert.match(usersPage + usersList, /AskMikeAdminErrorState/);
  assert.match(crmUsersPage + crmUsersList, /AskMikeAdminEmptyState/);
  assert.match(crmUsersPage + crmUsersList, /AskMikeAdminErrorState/);
  assert.match(denied, /Master only/);
  assert.match(denied, /does not have Master access/);
  assert.match(middleware, /redirectTo\(req, "\/forbidden"\)/);
  assert.match(middleware, /path === "\/forbidden"/);
  assert.match(usersApi, /requireAskMikeAdminApi/);
  assert.match(arPage, /requireMcubedArAdminPage/);
  assert.match(arLayout, /requireMcubedArAdminPage/);
  assert.match(arGuard, /requireMcubedArAdminPage/);
  assert.match(arGuard, /canAccessMcubedArAdmin/);
  assert.doesNotMatch(arPage + arLayout + arGuard, /CREATE TABLE/i);
  assert.doesNotMatch(arPage + arLayout + arGuard, /NTE_/);
  assert.match(tabs, /\{ name: "Ask Mike Admin", path: "\/admin" \}/);
  assert.doesNotMatch(contract + gate + layout + page + chrome + denied, /CREATE TABLE/i);
  assert.doesNotMatch(contract + gate + layout + page + chrome + denied, /ALTER TABLE/i);
  assert.doesNotMatch(contract + gate + layout + page, /NTE_/);
  assert.doesNotMatch(contract + gate + layout + page + chrome + entry, /Hermes|Hoya|Fractional CFO|commission/i);
  assert.doesNotMatch(contract + gate, /new Auth|createSession|jwt\.sign/);
});
