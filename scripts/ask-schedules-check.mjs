#!/usr/bin/env node
import { readFileSync } from "fs";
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

const schemaSql = read("app/lib/askSchedules/schema.sql");
const store = read("app/lib/askSchedules/store.ts");
const normalize = read("app/lib/askSchedules/normalize.ts");
const types = read("app/lib/askSchedules/types.ts");
const sendMail = read("app/lib/askSchedules/sendMail.ts");
const listApi = read("app/api/ask/schedules/route.ts");
const itemApi = read("app/api/ask/schedules/[id]/route.ts");
const testApi = read("app/api/ask/schedules/[id]/send-test/route.ts");
const cron = read("app/api/cron/ask-schedules/route.ts");
const vercel = read("vercel.json");
const askRun = read("app/lib/ask/run.ts");
const askRoute = read("app/api/ask/route.ts");
const savedUi = read("app/components/AskMikeSaved.tsx");
const scheduleUi = read("app/components/AskMikeSchedules.tsx");
const actions = read("app/lib/audit/actions.ts");
const pkg = read("package.json");

check("schema tenant + user + prompt", /tenant_id uuid NOT NULL/.test(schemaSql) && /user_id text NOT NULL/.test(schemaSql) && /saved_prompt_id uuid NOT NULL/.test(schemaSql));
check("schema cadence + ny tz", /cadence text NOT NULL DEFAULT 'weekdays'/.test(schemaSql) && /America\/New_York/.test(schemaSql));
check("schema owner email + extras", /owner_email text NOT NULL/.test(schemaSql) && /extra_recipients jsonb/.test(schemaSql));
check("schema send log", /ask_mike_schedule_send_log/.test(schemaSql));
check("probe before ddl", /SELECT 1 FROM public.ask_mike_schedules LIMIT 0/.test(store));
check(
  "store list scoped",
  (/tenant_id = \$\{tenantIds\[0\]\}::uuid/.test(store) || /tenant_id = \$\{tenantId\}::uuid/.test(store)) &&
    /user_id = \$\{owner\}/.test(store)
);
check("store list combined memberships", /tenant_id = ANY\(\$\{tenantIds\}::uuid\[\]\)/.test(store));
check("store join saved prompt", /INNER JOIN public.ask_mike_saved_prompts/.test(store));
check("cadence daily|weekdays", /"daily"/.test(types) && /"weekdays"/.test(types));
check("due uses NY clock", /America\/New_York/.test(types) && /isAskScheduleDue/.test(normalize));
check(
  "list API ask-mike gate",
  /requireAskSavedSession\(request\)/.test(listApi) && /createAskSchedule/.test(listApi)
);
check("item API pause edit delete", /enabled/.test(itemApi) && /DELETE/.test(itemApi) && /updateAskSchedule/.test(itemApi));
check("test send", /sendTestAskScheduleMail/.test(testApi));
check("cron auth + runner", /CRON_SECRET/.test(cron) && /runScheduledAskMail/.test(cron));
check("vercel cron 15 min", /ask-schedules/.test(vercel) && /\*\/15 \* \* \* \*/.test(vercel));
check("ask runner extracted", /export async function runAskQuestion/.test(askRun) && /runAskQuestion/.test(askRoute));
check("cron uses live tenant tools", /internalBriefRequest/.test(sendMail) && /runAskQuestion/.test(sendMail) && /sendBriefEmail/.test(sendMail));
check("ui near saved", /AskMikeSchedules/.test(savedUi) && /Schedule/.test(savedUi));
check("ui create edit pause delete", /New schedule/.test(scheduleUi) && /Pause/.test(scheduleUi) && /Save changes/.test(scheduleUi) && /Confirm/.test(scheduleUi));
check("ui empty states", /Save a prompt first/.test(scheduleUi) && /No schedules yet/.test(scheduleUi));
check("audit actions", /ASK_SCHEDULE_CREATE/.test(actions) && /ask\.schedule\.send/.test(actions));
check("npm check script", /ask-schedules-check/.test(pkg));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Ask Mike schedules check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
