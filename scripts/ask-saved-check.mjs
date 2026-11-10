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

const schemaSql = read("app/lib/askSaved/schema.sql");
const store = read("app/lib/askSaved/store.ts");
const normalize = read("app/lib/askSaved/normalize.ts");
const types = read("app/lib/askSaved/types.ts");
const listApi = read("app/api/ask/saved/route.ts");
const itemApi = read("app/api/ask/saved/[id]/route.ts");
const savedSession = read("app/lib/askSaved/session.ts");
const savedUrls = read("app/lib/askSaved/urls.ts");
const askUi = read("app/components/AskMike.tsx");
const voiceUi = read("app/components/AskMikeVoiceTalk.tsx");
const voiceLib = read("app/lib/askMikeVoice.ts");
const savedUi = read("app/components/AskMikeSaved.tsx");
const actions = read("app/lib/audit/actions.ts");
const tabs = read("app/lib/nav/tabs.ts");

check("schema tenant + user", /tenant_id uuid NOT NULL/.test(schemaSql) && /user_id text NOT NULL/.test(schemaSql));
check("schema mode + pin", /mode text NOT NULL DEFAULT 'normal'/.test(schemaSql) && /pinned boolean NOT NULL DEFAULT false/.test(schemaSql));
check("schema recent index", /pinned DESC, last_used_at DESC/.test(schemaSql));
check("probe before ddl", /SELECT 1 FROM public.ask_mike_saved_prompts LIMIT 0/.test(store));
check(
  "store list scoped",
  (/tenant_id = \$\{tenantIds\[0\]\}::uuid/.test(store) || /tenant_id = \$\{tenantId\}::uuid/.test(store)) &&
    /user_id = \$\{owner\}/.test(store)
);
check("store list combined memberships", /tenant_id = ANY\(\$\{tenantIds\}::uuid\[\]\)/.test(store));
check("store list order", /ORDER BY pinned DESC, last_used_at DESC, updated_at DESC/.test(store));
check(
  "store writes scoped",
  /AND user_id = \$\{owner\}/.test(store) &&
    (/AND tenant_id = \$\{tenantId\}::uuid/.test(store) || /AND tenant_id = \$\{writeTenantId\}::uuid/.test(store))
);
check("modes", /"normal"/.test(types) && /"Predict"/.test(types));
check("normalize predict alias", /raw === "predict"/.test(normalize) && /modeFromAskUi/.test(normalize));
check("sort pinned then recent", /Pinned first, then most recently used/.test(normalize));
check(
  "list API ask-mike gate",
  /requireAskSavedSession\(request\)/.test(listApi) &&
    /requireApiSessionTenant\(request\)/.test(savedSession) &&
    /createSavedPrompt/.test(listApi)
);
check("item API tenant+user", /askSavedTenantIds/.test(itemApi) && /scoped\.tenant\.userId/.test(itemApi));
check("saved UI sends tenant when set", /askSavedCollectionUrl\(tenantId\)/.test(savedUi) && /useSelectedTenantId/.test(savedUi));
check("saved URLs stamp ?tenant=", /TENANT_QUERY_PARAM/.test(savedUrls) && /askSavedCollectionUrl/.test(savedUrls));
check("item API pin/edit/delete", /pinned/.test(itemApi) && /DELETE/.test(itemApi) && /lastUsed/.test(itemApi));
check("ask chrome Saved + Save", /Saved/.test(askUi) && /setSavedOpen/.test(askUi) && /AskMikeSaved/.test(askUi));
check(
  "mobile voice-to-talk is shared on Ask Mike composer",
  /useAskMikeVoiceTalk/.test(askUi) &&
    /AskMikeVoiceButton/.test(askUi) &&
    /AskMikeVoiceStatus/.test(askUi) &&
    /sm:hidden/.test(voiceUi) &&
    /webkitSpeechRecognition/.test(voiceLib)
);
check("rerun honors Predict", /askUiFromMode\(item\.mode\)/.test(askUi) && /predict: nextMode === "predict"/.test(askUi));
check("saved UI pin rename delete run", /Unpin/.test(savedUi) && /Save changes/.test(savedUi) && /Confirm/.test(savedUi) && /onRerun/.test(savedUi));
check("audit actions", /ASK_SAVED_CREATE/.test(actions) && /ask\.saved\.create/.test(actions));
check("ask API prefix covers saved", /pathMatchesPrefix\(path, "\/api\/ask"\)/.test(tabs));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Ask Mike saved list check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
