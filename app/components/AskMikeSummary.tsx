"use client";

import Link from "next/link";
import { openAskMike } from "../lib/askMikeOpen";

type Source = { label: string; href: string; metric?: string };
type Action = { label: string; href: string };
type FollowUp = { label: string; question: string };
type Risk = { id: string; severity: string; title: string; metric: string; why: string; href: string };

function healthChipClass(health: string) {
  if (health === "Healthy") return "bg-green-500/20 text-green-300 border-green-500/40";
  if (health === "Mixed" || health === "Unscored") return "bg-yellow-500/20 text-yellow-200 border-yellow-500/40";
  if (health === "At risk" || health === "Needs attention") return "bg-orange-500/20 text-orange-200 border-orange-500/40";
  return "bg-red-500/20 text-red-300 border-red-500/40";
}

function gradeChipClass(letter: string) {
  if (letter === "A" || letter === "B+" || letter === "B") return "bg-green-500/20 text-green-300 border-green-500/40";
  if (letter === "C+" || letter === "C") return "bg-yellow-500/20 text-yellow-200 border-yellow-500/40";
  return "bg-red-500/20 text-red-300 border-red-500/40";
}

function severityChipClass(label: string) {
  if (label === "critical") return "bg-red-500/20 text-red-300 border-red-500/40";
  if (label === "high") return "bg-orange-500/20 text-orange-200 border-orange-500/40";
  return "bg-yellow-500/15 text-yellow-200 border-yellow-500/30";
}

export default function AskMikeSummary({
  name,
  letter,
  score,
  scoreHref,
  scoreTitle,
  prompt,
  brief,
  sources,
  mikeSource,
  canAskMike,
  entityWord,
}: {
  name: string;
  letter: string;
  score: number | null;
  scoreHref: string;
  scoreTitle?: string;
  prompt?: string;
  brief: {
    health?: string;
    headline?: string;
    drivers?: string[];
    risks?: Risk[];
    actions?: Action[];
    followUps?: FollowUp[];
    text?: string;
  } | null;
  sources: Source[];
  mikeSource?: string;
  canAskMike: boolean;
  entityWord?: string;
}) {
  const health = (brief && brief.health) || "";
  const drivers = brief && Array.isArray(brief.drivers) ? brief.drivers : [];
  const actions = brief && Array.isArray(brief.actions) ? brief.actions : [];
  const risks = brief && Array.isArray(brief.risks) ? brief.risks : [];
  const followUps = brief && Array.isArray(brief.followUps) ? brief.followUps : [];

  return (
    <div className="bg-m-card rounded-xl p-6 border border-m-accent/40 mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-[#c2185b] font-semibold">Ask Mike Summary</p>
          <p className="text-sm text-m-text-muted mt-2 italic">
            “{prompt || "How healthy is " + (name || "this " + (entityWord || "customer")) + ", and what should I do next?"}”
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {health ? (
            <span className={"inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold " + healthChipClass(health)}>
              {health}
            </span>
          ) : null}
          <Link
            href={scoreHref}
            className={"inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold hover:bg-white/5 " + gradeChipClass(letter || "—")}
            title={scoreTitle || "Open scorecard"}
          >
            {letter || "—"}
            {score != null ? " · " + Number(score).toFixed(1) : ""}
          </Link>
        </div>
      </div>

      <p className="text-white text-base leading-relaxed mt-4">
        {(brief && (brief.headline || brief.text)) || "Mike is still reading this account from the tenant dashes."}
      </p>

      {drivers.length ? (
        <div className="mt-5">
          <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-2">What&apos;s driving it</p>
          <ul className="space-y-1.5">
            {drivers.map(function (driver, idx) {
              return (
                <li key={idx} className="text-sm text-white/85 pl-4 relative">
                  <span className="absolute left-0 text-m-accent">•</span>
                  {driver}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {risks.length ? (
        <div className="mt-5">
          <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-2">Risks</p>
          <ul className="space-y-2">
            {risks.map(function (risk) {
              return (
                <li key={risk.id}>
                  <Link href={risk.href} className="block rounded-xl border border-m-border bg-m-dark/60 px-3 py-2 hover:border-m-accent/50">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wide font-semibold " +
                          severityChipClass(risk.severity)
                        }
                      >
                        {risk.severity}
                      </span>
                      <p className="text-sm text-white font-medium">{risk.title}</p>
                    </div>
                    {risk.metric ? <p className="text-sm text-white/80 mt-1">{risk.metric}</p> : null}
                    <p className="text-xs text-m-text-muted mt-1">{risk.why}</p>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {actions.length ? (
        <div className="mt-5">
          <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-2">Recommended actions</p>
          <ol className="space-y-2">
            {actions.map(function (action, idx) {
              return (
                <li key={idx} className="text-sm text-white/90 flex gap-2">
                  <span className="text-m-text-muted w-4 shrink-0">{idx + 1}.</span>
                  {action.href ? (
                    <Link href={action.href} className="hover:text-m-accent">
                      {action.label}
                    </Link>
                  ) : (
                    <span>{action.label}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      {sources.length ? (
        <div className="mt-5 flex flex-wrap gap-1.5">
          {sources.slice(0, 6).map(function (src, idx) {
            return (
              <Link
                key={idx}
                href={src.href}
                title={src.metric || src.label}
                className="text-[10px] px-2 py-0.5 rounded-full border border-m-border bg-m-dark text-m-text-muted hover:text-white hover:border-m-accent/50"
              >
                from {src.label}
              </Link>
            );
          })}
        </div>
      ) : null}

      {canAskMike && followUps.length ? (
        <div className="mt-5">
          <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-2">Ask Mike a follow-up</p>
          <div className="flex flex-wrap gap-1.5">
            {followUps.map(function (item) {
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => openAskMike(item.question)}
                  className="min-h-11 text-[11px] px-3 py-2 rounded-full border border-m-border text-m-text-muted hover:text-white hover:border-m-accent/50"
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {mikeSource === "rules" ? (
        <p className="text-[10px] text-m-text-muted mt-3">Rule-based read while Ask Mike credentials are unavailable.</p>
      ) : null}
    </div>
  );
}
