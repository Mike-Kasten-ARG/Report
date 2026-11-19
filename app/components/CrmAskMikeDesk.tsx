"use client";

import { Fragment, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import type { SavedPrompt } from "../lib/askSaved/types";
import { askUiFromMode } from "../lib/askSaved/normalize";
import { openAskMike } from "../lib/askMikeOpen";
import {
  CRM_PREP_ACCOUNT_CHIP_LABEL,
  CRM_PREP_ACCOUNT_QUESTION,
  isPrepAccountQuestion,
} from "../lib/crm/accountTalkTrack";
import { fetchCrmAccountPrepContext } from "../lib/crm/accountPrepClient";
import { CRM_PREP_MEETING_CHIP_LABEL, isPrepMeetingQuestion } from "../lib/crm/meetingBrief";
import { openCrmMeetingPrep } from "../lib/crm/meetingPrepOpen";
import {
  crmAccountIdFromPath,
  crmAskContextNote,
  crmAskDeskAudienceCopy,
  crmAskStarters,
  crmAskSurface,
} from "../lib/crm/askMike";
import AskMikeSaved from "./AskMikeSaved";

/**
 * Pipeline desk on every CRM route.
 * Saved list + Run reuse AskMikeSaved. Does not replace page cores.
 */
export function CrmAskMikeButton() {
  return (
    <button
      type="button"
      onClick={function () {
        openAskMike("");
      }}
      className="inline-flex min-h-11 shrink-0 items-center rounded-lg bg-m-accent px-3 text-sm font-semibold text-m-on-accent hover:opacity-90"
      title="Ask Mike CRM"
    >
      Ask Mike
    </button>
  );
}

export default function CrmAskMikeDesk() {
  const pathname = usePathname() || "";
  const { data, status } = useSession();
  const user = data && data.user;
  const surface = crmAskSurface(pathname);
  const accountId = crmAccountIdFromPath(pathname);
  const starters = crmAskStarters(surface, { accountId: accountId });
  const audienceCopy = crmAskDeskAudienceCopy({
    isMaster: !!(user && user.isMaster),
    userType: user && user.userType,
    pending: status === "loading",
  });
  const [savedOpen, setSavedOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const [prepping, setPrepping] = useState(false);

  async function runPrepAccount() {
    if (!accountId || prepping) return;
    setPrepping(true);
    try {
      const context = await fetchCrmAccountPrepContext(accountId);
      openAskMike(CRM_PREP_ACCOUNT_QUESTION, { prepContext: context });
    } catch {
      openAskMike(CRM_PREP_ACCOUNT_QUESTION);
    } finally {
      setPrepping(false);
    }
  }

  function rerunSaved(item: SavedPrompt) {
    const nextMode = askUiFromMode(item.mode);
    setSavedOpen(false);
    setComposing(true);
    void fetch("/api/ask/saved/" + item.id, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lastUsed: true }),
    }).catch(function () {
      return null;
    });
    openAskMike(item.prompt, { predict: nextMode === "predict" });
    window.setTimeout(function () {
      setComposing(false);
    }, 400);
  }

  return (
    <section
      aria-label="Ask Mike in CRM"
      className="border-t border-m-accent/25 bg-gradient-to-r from-m-dark via-m-card/80 to-m-dark"
    >
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:px-6">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-m-accent">Pipeline desk</p>
          <p className="text-sm font-semibold text-white">{crmAskContextNote(surface)}</p>
          <p className="text-[11px] text-m-text-muted">{audienceCopy}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={function () {
              setSavedOpen(!savedOpen);
            }}
            aria-expanded={savedOpen}
            aria-controls="ask-mike-saved"
            className={
              "min-h-9 px-3 py-1.5 rounded-full border text-[11px] " +
              (savedOpen
                ? "border-m-accent bg-m-accent text-m-on-accent"
                : "border-m-border text-m-text-muted hover:text-white")
            }
          >
            Saved
          </button>
          <button
            type="button"
            onClick={function () {
              openAskMike("", { saved: savedOpen });
            }}
            className="min-h-9 px-3 py-1.5 rounded-full bg-m-accent text-m-on-accent text-[11px] font-semibold"
          >
            Ask
          </button>
          <button
            type="button"
            onClick={function () {
              openAskMike("", { predict: true, saved: savedOpen });
            }}
            className="min-h-9 px-3 py-1.5 rounded-full border border-m-border text-m-text-muted text-[11px] font-semibold hover:text-white hover:border-m-accent/60"
          >
            Predict
          </button>
        </div>
      </div>
      {!savedOpen ? (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-m-border/60 px-3 py-2 sm:px-6">
          {starters.map(function (starter) {
            const isPrep = isPrepAccountQuestion(starter.question);
            const isMeeting = isPrepMeetingQuestion(starter.question);
            const disabled = ((isPrep || isMeeting) && !accountId) || (isPrep && prepping);
            return (
              <Fragment key={starter.label}>
                <button
                  type="button"
                  data-crm-prep-chip={isPrep ? "true" : undefined}
                  data-crm-meeting-prep={isMeeting ? "true" : undefined}
                  disabled={disabled}
                  aria-busy={isPrep && prepping ? true : undefined}
                  aria-label={isMeeting ? CRM_PREP_MEETING_CHIP_LABEL : isPrep ? CRM_PREP_ACCOUNT_CHIP_LABEL : starter.label}
                  title={
                    isMeeting
                      ? "60-second meeting Brief"
                      : isPrep
                        ? "5-beat talk track for this account"
                        : starter.label
                  }
                  onClick={function () {
                    if (isMeeting) {
                      if (accountId) openCrmMeetingPrep({ accountId: accountId });
                      return;
                    }
                    if (isPrep) {
                      void runPrepAccount();
                      return;
                    }
                    openAskMike(starter.question);
                  }}
                  className={
                    "min-h-8 px-2.5 py-1 rounded-full border text-[11px] " +
                    (isPrep || isMeeting
                      ? "border-m-accent/70 bg-m-accent/15 text-white hover:border-m-accent"
                      : "border-m-border bg-m-dark/50 text-m-text hover:text-white hover:border-m-accent/60") +
                    (disabled ? " opacity-60 cursor-not-allowed" : "")
                  }
                >
                  {isPrep && prepping ? "Prepping…" : starter.label}
                </button>
                {isPrep || isMeeting ? (
                  <span aria-hidden="true" className="hidden h-5 w-px self-center bg-m-border/80 sm:inline-block" />
                ) : null}
              </Fragment>
            );
          })}
        </div>
      ) : null}
      <AskMikeSaved
        open={savedOpen}
        currentPrompt=""
        currentUiMode="ask"
        composing={composing}
        draftTick={0}
        onRerun={rerunSaved}
      />
    </section>
  );
}
