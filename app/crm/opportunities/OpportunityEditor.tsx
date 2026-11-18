"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import OpportunityContactPicker from "../../components/crm/OpportunityContactPicker";
import { contactIdAfterAccountChange } from "../../lib/crm/accountOpportunities";
import {
  CRM_OPPORTUNITY_STAGES,
  requireStageChangeNextAction,
  type CrmOpportunity,
  type CrmOpportunityStage,
} from "../../lib/crm/opportunityModel";
import { CRM_OPPORTUNITIES_API_HREF, crmOpportunityApiHref, crmOpportunityHref } from "../../lib/crm/opportunityRoutes";
import { crmDisplayLabel, crmApiUiErrorText } from "../../lib/crm/userFacing";
import { PUBLIC_UI_ERROR_MESSAGE } from "../../lib/http/publicErrorMessage";

export type AccountOption = { nteCustomerId: string; name: string };

export default function OpportunityEditor({
  mode,
  opportunity,
  accounts,
  initialNteCustomerId,
  initialOpen,
  initialContactName,
}: {
  mode: "create" | "edit";
  opportunity?: CrmOpportunity | null;
  accounts: AccountOption[];
  initialNteCustomerId?: string;
  initialOpen?: boolean;
  initialContactName?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(!!initialOpen);
  const [name, setName] = useState(opportunity ? opportunity.name : "");
  const [nteCustomerId, setNteCustomerId] = useState(
    opportunity ? opportunity.nteCustomerId : String(initialNteCustomerId || "").trim()
  );
  const [contactId, setContactId] = useState(opportunity ? opportunity.contactId : "");
  const [contactLabel, setContactLabel] = useState(String(initialContactName || ""));
  const [contactAccountId, setContactAccountId] = useState(
    opportunity && opportunity.contactId ? opportunity.nteCustomerId : ""
  );
  const [stage, setStage] = useState<CrmOpportunityStage>(opportunity ? opportunity.stage : "Lead");
  const [amount, setAmount] = useState(opportunity && opportunity.amount != null ? String(opportunity.amount) : "");
  const [closeDate, setCloseDate] = useState(opportunity ? opportunity.closeDate : "");
  const [owner, setOwner] = useState(opportunity ? opportunity.owner : "");
  const [probability, setProbability] = useState(
    opportunity && opportunity.probability != null ? String(Math.round(opportunity.probability)) : ""
  );
  const [notes, setNotes] = useState(opportunity ? opportunity.notes : "");
  const [lostReason, setLostReason] = useState(opportunity ? opportunity.lostReason : "");
  const [nextAction, setNextAction] = useState(opportunity ? opportunity.nextAction : "");
  const [nextActionDue, setNextActionDue] = useState(opportunity ? opportunity.nextActionDue : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function accountChoices(): AccountOption[] {
    const out = accounts.slice();
    if (nteCustomerId) {
      let found = false;
      for (let i = 0; i < out.length; i++) {
        if (out[i].nteCustomerId === nteCustomerId) {
          found = true;
          break;
        }
      }
      if (!found) {
        out.unshift({
          nteCustomerId: nteCustomerId,
          name: crmDisplayLabel(opportunity && opportunity.accountName, "", "Account"),
        });
      }
    }
    return out;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const previousStage = opportunity ? opportunity.stage : "";
    const gate = requireStageChangeNextAction({
      from: previousStage,
      to: stage,
      nextAction: nextAction,
      nextActionDue: nextActionDue,
    });
    if (gate) {
      setError(gate);
      return;
    }
    setBusy(true);
    setError("");
    const payload = {
      name: name,
      nteCustomerId: nteCustomerId,
      contactId: contactId,
      stage: stage,
      amount: amount === "" ? null : amount,
      closeDate: closeDate,
      owner: owner,
      probability: probability === "" ? null : probability,
      notes: notes,
      lostReason: lostReason,
      nextAction: nextAction,
      nextActionDue: nextActionDue,
    };
    try {
      const url = mode === "create" ? CRM_OPPORTUNITIES_API_HREF : crmOpportunityApiHref(opportunity && opportunity.id);
      const res = await fetch(url, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) {
        setError(crmApiUiErrorText(data.error || "Save failed", res.status));
        return;
      }
      const id = data.opportunity && data.opportunity.id ? String(data.opportunity.id) : "";
      if (mode === "create" && id) {
        router.push(crmOpportunityHref(id));
        return;
      }
      router.refresh();
      setOpen(false);
    } catch {
      setError(PUBLIC_UI_ERROR_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className={mode === "create" ? "ui-btn-primary px-4" : "ui-btn px-4"}
        onClick={function () {
          setOpen(true);
        }}
      >
        {mode === "create" ? "New opportunity" : "Edit opportunity"}
      </button>
    );
  }

  return (
    <form onSubmit={onSubmit} className="ui-card mt-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-m-text">{mode === "create" ? "New opportunity" : "Edit opportunity"}</h2>
        {open ? (
          <button type="button" className="text-sm text-m-text-muted hover:text-m-text" onClick={function () { setOpen(false); }}>
            Cancel
          </button>
        ) : null}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Name</span>
          <input className="ui-input" value={name} required onChange={function (e) { setName(e.target.value); }} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Account</span>
          <select
            className="ui-input"
            value={nteCustomerId}
            required
            onChange={function (e) {
              const next = e.target.value;
              const kept = contactIdAfterAccountChange({
                previousAccountId: nteCustomerId,
                nextAccountId: next,
                contactId: contactId,
                contactAccountId: contactAccountId,
              });
              setNteCustomerId(next);
              if (!kept) {
                setContactId("");
                setContactLabel("");
                setContactAccountId("");
              }
            }}
          >
            <option value="">Select account</option>
            {accountChoices().map(function (account) {
              return (
                <option key={account.nteCustomerId} value={account.nteCustomerId}>
                  {crmDisplayLabel(account.name, account.nteCustomerId, "Account")}
                </option>
              );
            })}
          </select>
        </label>
        <div className="block sm:col-span-2">
          <OpportunityContactPicker
            nteCustomerId={nteCustomerId}
            contactId={contactId}
            contactLabel={contactLabel}
            onChange={function (next) {
              setContactId(next.contactId);
              setContactLabel(next.contactLabel);
              setContactAccountId(next.contactAccountId);
            }}
          />
        </div>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Stage</span>
          <select className="ui-input" value={stage} onChange={function (e) { setStage(e.target.value as CrmOpportunityStage); }}>
            {CRM_OPPORTUNITY_STAGES.map(function (option) {
              return (
                <option key={option} value={option}>
                  {option}
                </option>
              );
            })}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Amount</span>
          <input className="ui-input" inputMode="decimal" value={amount} onChange={function (e) { setAmount(e.target.value); }} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Expected close</span>
          <input className="ui-input" type="date" value={closeDate} onChange={function (e) { setCloseDate(e.target.value); }} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Owner</span>
          <input className="ui-input" value={owner} onChange={function (e) { setOwner(e.target.value); }} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Probability %</span>
          <input className="ui-input" inputMode="numeric" value={probability} onChange={function (e) { setProbability(e.target.value); }} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Next action</span>
          <input
            className="ui-input"
            value={nextAction}
            required={stage !== "Lead" && stage !== (opportunity && opportunity.stage)}
            onChange={function (e) { setNextAction(e.target.value); }}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Next action due</span>
          <input
            className="ui-input"
            type="date"
            value={nextActionDue}
            required={stage !== "Lead" && stage !== (opportunity && opportunity.stage)}
            onChange={function (e) { setNextActionDue(e.target.value); }}
          />
        </label>
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Notes</span>
          <textarea className="ui-input min-h-24" value={notes} onChange={function (e) { setNotes(e.target.value); }} />
        </label>
        {stage === "Lost" ? (
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Lost reason</span>
            <input className="ui-input" value={lostReason} onChange={function (e) { setLostReason(e.target.value); }} />
          </label>
        ) : null}
      </div>
      {error ? (
        <p className="mt-3 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-4">
        <button type="submit" className="ui-btn-primary px-4" disabled={busy}>
          {busy ? "Saving…" : mode === "create" ? "Create opportunity" : "Save changes"}
        </button>
      </div>
    </form>
  );
}