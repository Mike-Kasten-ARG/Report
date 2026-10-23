#!/usr/bin/env node
import { existsSync, readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const checks = [];

function check(name, ok, detail) {
  checks.push({ name: name, ok: !!ok, detail: detail || "" });
}

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function exists(rel) {
  return existsSync(join(root, rel));
}

const pack = read("app/lib/briefing/custom-brief.sql");
const shared = read("app/lib/briefing/customBriefShared.ts");
const runner = read("app/lib/briefing/customBrief.ts");
const probe = read("app/lib/briefing/customBriefProbe.ts");
const settings = read("app/lib/briefing/settings.ts");
const settingsApi = read("app/api/briefing/settings/route.ts");
const customApi = read("app/api/executive-overview/custom/route.ts");
const coreApi = read("app/api/executive-overview/core/route.ts");
const briefPage = read("app/executive-overview/page.tsx");
const customPage = read("app/executive-overview/custom/page.tsx");
const briefingUi = read("app/briefing/page.tsx");
const settingsUi = read("app/components/CustomBriefSettings.tsx");
const tabs = read("app/lib/nav/tabs.ts");
const compose = read("app/lib/briefing/compose.ts");
const run = read("app/lib/briefing/run.ts");
const vercel = read("vercel.json");
const pkg = read("package.json");

check("sql pack alters custom brief columns", /ADD COLUMN IF NOT EXISTS custom_brief_enabled/.test(pack) && /custom_brief_prompt_ids/.test(pack) && /custom_brief_user_id/.test(pack));
check("sql pack has no Hermes", pack.toLowerCase().indexOf("hermes") < 0);
check("probe columns before use", /SELECT custom_brief_enabled, custom_brief_prompt_ids, custom_brief_user_id/.test(probe));
check("request path does not ALTER custom columns", settings.indexOf("ADD COLUMN IF NOT EXISTS custom_brief_") < 0 && probe.indexOf("ALTER TABLE") < 0 && runner.indexOf("ALTER TABLE") < 0);
check("saved prompt ids capped + uuid", /CUSTOM_BRIEF_PROMPT_MAX = 5/.test(shared) && /isUuid/.test(shared));
check("picker helpers cap and empty reason", /addCustomBriefPromptId/.test(shared) && /moveCustomBriefPromptId/.test(shared) && /customBriefEmptyReason/.test(shared));
check("NY timezone", /America\/New_York/.test(shared));
check("runner reuses runAskQuestion", /runAskQuestion/.test(runner) && /surface: "custom-brief"/.test(runner));
check("runner fail soft", /sectionFromMissingPrompt/.test(runner) && /sectionFromAskError/.test(runner));
check("nav Custom Brief subtab", /name: "Custom Brief"/.test(tabs) && /path: "\/executive-overview\/custom"/.test(tabs));
check("custom API is isolated", /requireApiSessionTab\("executive-overview"\)/.test(customApi) && /runCustomBriefSections/.test(customApi) && /maxDuration = 60/.test(customApi));
check(
  "on-screen custom brief passes the viewer session",
  /sessionTenant:\s*scoped\.tenant/.test(customApi) &&
    /salesmanScope:\s*scoped\.tenant\.salesmanScope/.test(customApi) &&
    /sessionTenant:\s*opts\.sessionTenant/.test(runner)
);
check("morning brief page does not fetch custom API", briefPage.indexOf("/api/executive-overview/custom") < 0 && /MorningBriefSubnav/.test(briefPage));
check("core lambda does not load custom brief", coreApi.indexOf("custom-brief") < 0 && coreApi.indexOf("customBrief") < 0);
check("custom page loads isolated API", /\/api\/executive-overview\/custom/.test(customPage) && customPage.indexOf("/api/executive-overview/core") < 0);
check("custom page fail-soft chrome", /Customize in Ask Mike/.test(customPage) && /Not enabled/.test(customPage) && /Loading Custom Brief/.test(customPage));
check("custom page empty prompts state", /No prompts selected/.test(customPage) && /Choose saved prompts in Briefing settings/.test(customPage) && /emptyReason/.test(customPage));
check("briefing settings enable + picker", /CustomBriefSettings/.test(briefingUi) && /customBriefEnabled/.test(briefingUi));
check("briefing picker max 5 + schedules", /CUSTOM_BRIEF_PROMPT_MAX/.test(settingsUi) && /AskMikeSchedules/.test(settingsUi) && /Schedule email/.test(settingsUi) && /Move up/.test(settingsUi));
check("settings API persists custom brief", /customBriefEnabled/.test(settingsApi) && /customBriefPromptIds/.test(settingsApi) && /listCustomBriefPickerPrompts/.test(settingsApi));
check("custom API emptyReason", /customBriefEmptyReason/.test(customApi) && /emptyReason/.test(customApi));
check("emailed brief includes custom fail-soft", /loadCustomBriefEmailSections/.test(compose) && /customBriefEnabled/.test(run));
check("ask schedules reused not a third stack", /AskMikeSchedules/.test(customPage) && /AskMikeSchedules/.test(settingsUi) && vercel.indexOf("/api/cron/ask-schedules") >= 0 && settingsUi.indexOf("CREATE TABLE") < 0 && shared.indexOf("custom_brief_schedules") < 0);
check("no user-facing Hermes", runner.toLowerCase().indexOf("hermes") < 0 && customPage.toLowerCase().indexOf("hermes") < 0 && briefingUi.toLowerCase().indexOf("hermes") < 0 && settingsUi.toLowerCase().indexOf("hermes") < 0);
check("npm test includes custom brief unit tests", /scripts\/run-tests\.mjs/.test(pkg) && exists("app/lib/briefing/customBrief.test.ts"));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Custom Brief check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
