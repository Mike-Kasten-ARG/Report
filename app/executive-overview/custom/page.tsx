"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import MorningBriefSubnav from "../../components/MorningBriefSubnav";
import { UiError } from "../../components/UiStates";
import { openAskMike } from "../../lib/askMikeOpen";
import { ASK_MIKE_TAB_ID, canAccessTab } from "../../lib/nav/tabs";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

type Source = { label: string; href?: string; metric?: string };
type NextStep = { label: string; href?: string };
type CustomSection = {
  id: string;
  name: string;
  prompt: string;
  mode: string;
  predict: boolean;
  answer: string | null;
  sources: Source[];
  nextSteps: NextStep[];
  error: string | null;
};

type CustomPayload = {
  enabled?: boolean;
  ready?: boolean;
  asOf?: string;
  timezone?: string;
  sections?: CustomSection[];
  dbError?: string;
  error?: string;
  promptCount?: number;
};

export default function CustomBriefPage() {
  const query = useInvoiceQuery();
  const { data: session } = useSession();
  const canAskMike = canAccessTab(
    {
      isMaster: !!(session && session.user && session.user.isMaster),
      allowedTabs: session && session.user ? session.user.allowedTabs : null,
    },
    ASK_MIKE_TAB_ID
  );
  const canBriefing = canAccessTab(
    {
      isMaster: !!(session && session.user && session.user.isMaster),
      allowedTabs: session && session.user ? session.user.allowedTabs : null,
    },
    "briefing"
  );
  const [data, setData] = useState<CustomPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    function () {
      const ac = new AbortController();
      setLoading(true);
      setError(null);
      fetch("/api/executive-overview/custom" + query.suffix, { signal: ac.signal })
        .then(function (r) {
          return r.json().then(function (body) {
            return { ok: r.ok, body: body };
          });
        })
        .then(function (out) {
          if (out.body && out.body.error && !Array.isArray(out.body.sections)) {
            setError(String(out.body.error));
            setData(null);
            setLoading(false);
            return;
          }
          setData(out.body || {});
          setLoading(false);
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") return;
          setError(err && err.message ? String(err.message) : "Failed to load Custom Brief");
          setLoading(false);
        });
      return function () {
        ac.abort();
      };
    },
    [query.suffix]
  );

  useEffect(
    function () {
      return load();
    },
    [load]
  );

  const sections = (data && Array.isArray(data.sections) ? data.sections : []) as CustomSection[];
  const enabled = !!(data && data.enabled);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-1">
        <h1 className="text-2xl font-semibold tracking-tight text-white">☕ Custom Brief</h1>
        <div className="flex flex-wrap gap-2">
          {canAskMike ? (
            <button
              type="button"
              onClick={function () {
                openAskMike("", { saved: true });
              }}
              className="ui-btn"
            >
              Customize in Ask Mike
            </button>
          ) : null}
          <button type="button" onClick={load} disabled={loading} className="ui-btn-primary">
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>
      </div>
      <MorningBriefSubnav suffix={query.hrefSuffix} />
      <p className="text-sm text-m-text-muted mb-4 leading-relaxed">
        As of {data && data.asOf ? data.asOf : "—"} · America/New_York · built from Ask Mike saved prompts
      </p>

      {error && !data ? <UiError title="" error={error} /> : null}

      {loading && !data ? (
        <div className="bg-m-card rounded-xl p-6 border border-m-border mb-6" role="status">
          <p className="text-sm text-m-text-muted">Loading Custom Brief…</p>
        </div>
      ) : null}

      {data && data.dbError ? (
        <div className="bg-m-card rounded-xl p-6 border border-m-border mb-6">
          <p className="text-[11px] uppercase tracking-widest text-m-accent font-semibold">Custom Brief</p>
          <p className="text-sm text-white mt-2">Custom Brief is not available until briefing columns are applied.</p>
          <p className="text-xs text-m-text-muted mt-2">{data.dbError}</p>
        </div>
      ) : null}

      {data && !enabled && !data.dbError ? (
        <div className="bg-m-card rounded-xl p-6 border border-m-accent/40 mb-6">
          <p className="text-[11px] uppercase tracking-widest text-m-accent font-semibold">Not enabled</p>
          <p className="text-white text-base leading-relaxed mt-3">
            Custom Brief is off. Save the questions you want in Ask Mike, then turn Custom Brief on in Briefing
            settings and pick those saved prompts.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {canAskMike ? (
              <button
                type="button"
                onClick={function () {
                  openAskMike("", { saved: true });
                }}
                className="ui-btn-primary"
              >
                Open Ask Mike saved prompts
              </button>
            ) : (
              <p className="text-sm text-m-text-muted">Ask Mike is required to save the prompts this brief runs.</p>
            )}
            {canBriefing ? (
              <Link href={"/briefing" + query.hrefSuffix} className="ui-btn">
                Open Briefing settings
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      {enabled && !sections.length && !loading ? (
        <div className="bg-m-card rounded-xl p-6 border border-m-border mb-6">
          <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold">No prompts selected</p>
          <p className="text-sm text-white mt-2">
            Custom Brief is on, but no Ask Mike saved prompts are selected yet.
          </p>
          {canBriefing ? (
            <Link href={"/briefing" + query.hrefSuffix} className="inline-block mt-3 text-sm text-m-accent">
              Choose saved prompts in Briefing settings →
            </Link>
          ) : (
            <p className="text-sm text-m-text-muted mt-2">Ask someone with Briefing settings access to pick the prompts.</p>
          )}
        </div>
      ) : null}

      {sections.map(function (section) {
        return (
          <article key={section.id} className="bg-m-card rounded-xl p-6 border border-m-accent/40 mb-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-widest text-m-accent font-semibold">Ask Mike</p>
                <h2 className="text-white text-lg font-semibold mt-1">{section.name}</h2>
                {section.predict ? (
                  <span className="inline-flex items-center rounded-full border border-m-accent/50 px-2 py-0.5 text-[10px] uppercase tracking-wide font-semibold text-m-accent mt-2">
                    Predict
                  </span>
                ) : null}
              </div>
              {canAskMike && section.prompt ? (
                <button
                  type="button"
                  onClick={function () {
                    openAskMike(section.prompt, { predict: section.predict });
                  }}
                  className="ui-btn"
                >
                  Rerun in Ask Mike
                </button>
              ) : null}
            </div>
            {section.prompt ? (
              <p className="text-sm text-m-text-muted mt-3 italic">“{section.prompt}”</p>
            ) : null}
            {section.error ? (
              <p className="text-sm text-amber-200 mt-4">{section.error}</p>
            ) : (
              <p className="text-white text-base leading-relaxed mt-4 whitespace-pre-wrap">
                {section.answer || "Mike did not return an answer."}
              </p>
            )}
            {section.sources && section.sources.length ? (
              <ul className="mt-4 space-y-1">
                {section.sources.map(function (src, idx) {
                  return (
                    <li key={section.id + "-src-" + idx} className="text-xs text-m-text-muted">
                      {src.href ? (
                        <Link href={src.href} className="text-m-accent hover:text-white">
                          {src.label}
                        </Link>
                      ) : (
                        src.label
                      )}
                      {src.metric ? " · " + src.metric : ""}
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {section.nextSteps && section.nextSteps.length ? (
              <div className="mt-4">
                <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-2">Next</p>
                <ol className="space-y-1">
                  {section.nextSteps.map(function (step, idx) {
                    return (
                      <li key={section.id + "-step-" + idx} className="text-sm text-white/90">
                        {step.href ? (
                          <Link href={step.href} className="hover:text-m-accent">
                            {step.label}
                          </Link>
                        ) : (
                          step.label
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
