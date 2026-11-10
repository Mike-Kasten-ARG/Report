"use client";

import { useEffect, useRef, useState } from "react";
import { askStarterCases } from "../lib/askEval";
import { GL_ROLE_DENIED, sessionHasGlAccess } from "../lib/glAccess";
import { askUiFromMode } from "../lib/askSaved/normalize";
import type { SavedPrompt } from "../lib/askSaved/types";
import { askSavedItemUrl } from "../lib/askSaved/urls";
import {
  overlayAskLinkList,
  overlayAskVisibleSalesmanLinks,
  polishAskAnswer,
  sanitizeAskHref,
  isAskSkuLinkTurn,
  scopeAskProseDashLinks,
} from "../lib/ask/display";
import { askMikeDemoEnabled, formatAskMikeScopeNote } from "../lib/ask/scopeNote";
import { displayCrmPrepAccountPrompt, isPrepAccountQuestion } from "../lib/crm/accountTalkTrack";
import { displayCrmPrepMeetingPrompt, isPrepMeetingQuestion } from "../lib/crm/meetingBrief";
import { displayWhyDownPrompt } from "../lib/bi/whyDown";
import { openCrmMeetingPrep } from "../lib/crm/meetingPrepOpen";
import { useDemoModeHint } from "../lib/demo/DemoModeHint";
import { readRawClientDemoValue } from "../lib/demo/persist";
import { useDemoMode } from "../lib/demo/useDemoMode";
import { useSelectedTenantId } from "../lib/useTenantScope";
import { useSession } from "next-auth/react";
import { COPY } from "../lib/copy/format";
import AskMikeSaved from "./AskMikeSaved";
import AskMikeSendToMe from "./AskMikeSendToMe";
import {
  planVoiceSendToMe,
  shouldOpenSendToMeAfterAsk,
  stepVoiceRequest,
  type VoiceRequestState,
} from "../lib/askMikeVoice";
import { AskMikeVoiceButton, AskMikeVoiceStatus, useAskMikeVoiceTalk } from "./AskMikeVoiceTalk";
import MikeChart, { type MikeChartSpec } from "./MikeChart";
import { PredictionCredibility } from "./PredictionCredibility";

type Source = { label: string; href: string; metric?: string };
type NextStep = { label: string; href: string };
type PredictItem = {
  id: string;
  type: string;
  typeLabel: string;
  title: string;
  forecast: string;
  confidence: string;
  confidencePct: number;
  drivers: string[];
  action: string;
  href: string;
  method?: string;
  insufficientData?: boolean;
  dataUsed?: string[];
  minSample?: { required: number; actual: number; unit: string } | null;
  confidenceReason?: string;
  calculatedAt?: string;
};
type PredictGroup = {
  type: string;
  typeLabel: string;
  skipped: boolean;
  skipReason: string | null;
  items: PredictItem[];
};
type Msg = {
  role: "user" | "assistant";
  content: string;
  chart?: MikeChartSpec | null;
  sources?: Source[];
  nextSteps?: NextStep[];
  error?: boolean;
  retryQuestion?: string;
  tenantId?: string;
  salesman?: string;
};

const ASK_WELCOME =
  "I'm Mike. Ask about invoices, margin, scorecards, purchasing, returns, inventory, operations, orders, AR/AP, or GL. I only quote numbers the dashboards already compute.";

function askWelcomeMsg(welcome?: string): Msg {
  return {
    role: "assistant",
    content: welcome || ASK_WELCOME,
  };
}

function readPrepSoftNote(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const row = value as { sourceNote?: unknown };
  return typeof row.sourceNote === "string" ? row.sourceNote : "";
}

function errorCopy(status: number, message: string) {
  if (status === 403 && message === GL_ROLE_DENIED) return message;
  if (status === 401 || status === 403) {
    return "Ask Mike is not available for this user or tenant. Check that you are signed in and have Ask Mike access.";
  }
  if (status === 503) {
    return message || "Ask Mike has no model credentials right now. Ask an admin to set OPENAI_API_KEY or AI Gateway, then retry.";
  }
  if (status === 400) {
    return message || "Ask a question first.";
  }
  return message || "Ask Mike could not reach the dashboards. Retry, or open the matching dash from the sidebar.";
}

export default function AskMike({
  open,
  onClose,
  year,
  month,
  salesman,
  branch,
  productLine,
  priceGroup,
  customer,
  vendor,
  product,
  pendingQuestion,
  pendingPredict,
  pendingSaved,
  pendingPrepContext,
  pendingWhyDownContext,
  onPendingConsumed,
  starters,
  welcome,
  contextNote,
  surface,
}: {
  open: boolean;
  onClose: () => void;
  year: string;
  month: string;
  salesman: string;
  branch: string;
  productLine?: string;
  priceGroup?: string;
  customer?: string;
  vendor?: string;
  product?: string;
  pendingQuestion?: string;
  pendingPredict?: boolean;
  pendingSaved?: boolean;
  pendingPrepContext?: unknown;
  pendingWhyDownContext?: unknown;
  onPendingConsumed?: () => void;
  starters?: { label: string; question: string }[];
  welcome?: string;
  contextNote?: string;
  surface?: string;
}) {
  const tenantId = useSelectedTenantId();
  const { data: session, status: sessionStatus } = useSession();
  const demo = useDemoMode();
  const demoHint = useDemoModeHint();
  const sessionUser = session && session.user;
  const demoOn = askMikeDemoEnabled({
    isMaster: !!(sessionUser && sessionUser.isMaster),
    sessionDemoMode: !!(sessionUser && sessionUser.demoMode) || demo.enabled,
    hint: demoHint || demo.enabled,
    cookieValue: typeof document !== "undefined" ? readRawClientDemoValue() : undefined,
    pending: sessionStatus === "loading" && !sessionUser,
  });
  const [scopeWhy, setScopeWhy] = useState<unknown>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<"ask" | "predict">("ask");
  const [predictLoading, setPredictLoading] = useState(false);
  const [predictError, setPredictError] = useState<string | null>(null);
  const [predictGroups, setPredictGroups] = useState<PredictGroup[] | null>(null);
  const [predictDisclaimer, setPredictDisclaimer] = useState("");
  const prepContextRef = useRef<unknown>(null);
  const whyDownContextRef = useRef<unknown>(null);
  const askScopeRef = useRef<{ tenantId: string; salesman: string; ready: boolean }>({
    tenantId: "",
    salesman: "",
    ready: false,
  });
  const [prepSoftNote, setPrepSoftNote] = useState("");
  const [savedOpen, setSavedOpen] = useState(false);
  const [savedDraftTick, setSavedDraftTick] = useState(0);
  const hasGlAccess = sessionHasGlAccess(sessionUser);
  const chips =
    starters && starters.length
      ? starters
      : askStarterCases({ hasGlAccess: hasGlAccess }).map(function (row) {
          return { label: row.chip, question: row.question };
        });
  const collectionsSurface = surface === "collections";
  const crmSurface = surface === "crm";
  const scopedDesk = collectionsSurface || crmSurface;
  const hidePredict = collectionsSurface;
  const [messages, setMessages] = useState<Msg[]>([askWelcomeMsg(welcome)]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const onlyWelcome = messages.length === 1 && messages[0].role === "assistant";
  const sendSurface = collectionsSurface ? "collections" : crmSurface ? "crm" : "bi";
  let hasSendAnswer = false;
  let seenSendUser = false;
  for (let mi = 0; mi < messages.length; mi++) {
    if (messages[mi].role === "user") seenSendUser = true;
    else if (seenSendUser && messages[mi].role === "assistant" && !messages[mi].error) {
      hasSendAnswer = true;
      break;
    }
  }
  const sendHistory = messages
    .filter(function (m) {
      return !!(m.content && (m.role === "user" || m.role === "assistant") && (m.tenantId || m.salesman));
    })
    .slice(-50)
    .map(function (m) {
      return {
        role: m.role,
        content: m.content,
        tenantId: m.tenantId || "",
        salesman: m.salesman || "",
      };
    });
  const predictOn = !hidePredict && mode === "predict";
  const [sendToMeVoice, setSendToMeVoice] = useState<VoiceRequestState>({
    requestId: 0,
    lastHandledId: 0,
    pending: false,
  });
  const hasSendAnswerRef = useRef(hasSendAnswer);
  const sendToMeAfterAskRef = useRef(false);
  const openRef = useRef(open);
  hasSendAnswerRef.current = hasSendAnswer;
  openRef.current = open;
  const voice = useAskMikeVoiceTalk({
    value: input,
    onChange: setInput,
    enabled: open && !loading,
    onSendToMe: function (hit) {
      const plan = planVoiceSendToMe({
        remainder: hit && hit.remainder ? hit.remainder : "",
        nextInput: hit && hit.next ? hit.next : "",
        hasAnswer: hasSendAnswerRef.current,
      });
      if (plan.action === "askThenConfirm") {
        setInput("");
        sendToMeAfterAskRef.current = true;
        void send(plan.question);
        return;
      }
      setSendToMeVoice(function (state) {
        const next = stepVoiceRequest(state, "voice");
        return { requestId: next.requestId, lastHandledId: next.lastHandledId, pending: next.pending };
      });
    },
  });

  useEffect(
    function () {
      if (open) return;
      sendToMeAfterAskRef.current = false;
      setSendToMeVoice(function (state) {
        const next = stepVoiceRequest(state, "close");
        return { requestId: next.requestId, lastHandledId: next.lastHandledId, pending: next.pending };
      });
    },
    [open]
  );

  useEffect(() => {
    setPredictGroups(null);
    setPredictError(null);
  }, [year, month, salesman, branch, productLine, priceGroup, tenantId]);

  useEffect(() => {
    const prev = askScopeRef.current;
    if (!prev.ready) {
      askScopeRef.current = { tenantId: tenantId || "", salesman: salesman || "", ready: true };
      return;
    }
    const nextTenant = tenantId || "";
    const nextSalesman = salesman || "";
    const tenantChanged = prev.tenantId !== nextTenant;
    const salesmanChanged = prev.salesman !== nextSalesman;
    askScopeRef.current = { tenantId: nextTenant, salesman: nextSalesman, ready: true };
    if (!tenantChanged && !salesmanChanged) return;
    if (tenantChanged && !prev.tenantId && nextTenant && !salesmanChanged) return;
    setMessages([askWelcomeMsg(welcome)]);
  }, [tenantId, salesman, welcome]);

  useEffect(() => {
    if (!open) return;
    if (pendingSaved) setSavedOpen(true);
    if (pendingPredict && !hidePredict) setMode("predict");
    if (
      (pendingSaved || pendingPredict) &&
      !String(pendingQuestion || "").trim() &&
      onPendingConsumed
    ) {
      onPendingConsumed();
    }
  }, [open, pendingSaved, pendingPredict, pendingQuestion, hidePredict]);

  useEffect(() => {
    if (hidePredict) return;
    if (!open || !predictOn || predictGroups || predictLoading) return;
    setPredictLoading(true);
    setPredictError(null);
    const params = new URLSearchParams();
    if (crmSurface) {
      params.set("surface", "crm");
    } else {
      if (year && year !== "all") params.set("year", year);
      if (month && month !== "all") params.set("month", month);
      if (salesman && salesman !== "all") params.set("salesman", salesman);
      if (branch && branch !== "all") params.set("branch", branch);
      if (productLine && productLine !== "all") params.set("productLine", productLine);
      if (priceGroup && priceGroup !== "all") params.set("priceGroup", priceGroup);
    }
    fetch("/api/predict" + (params.toString() ? "?" + params.toString() : ""))
      .then(function (res) {
        return res.json().then(function (data) {
          return { ok: res.ok, data: data };
        });
      })
      .then(function (out) {
        if (!out.ok || out.data.error) {
          setPredictError(String(out.data.error || "Could not load forecasts"));
          setPredictGroups([]);
          return;
        }
        setPredictDisclaimer(String(out.data.disclaimer || ""));
        setPredictGroups(Array.isArray(out.data.groups) ? out.data.groups : []);
      })
      .catch(function (e) {
        setPredictError(e && e.message ? String(e.message) : "Could not load forecasts");
        setPredictGroups([]);
      })
      .finally(function () {
        setPredictLoading(false);
      });
  }, [hidePredict, crmSurface, open, predictOn, predictGroups, predictLoading, year, month, salesman, branch, productLine, priceGroup, tenantId]);

  useEffect(() => {
    if (!open) setScopeWhy(null);
  }, [open]);

  useEffect(() => {
    if (!open || !pendingWhyDownContext) return;
    whyDownContextRef.current = pendingWhyDownContext;
    setScopeWhy(pendingWhyDownContext);
  }, [open, pendingWhyDownContext]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const next = String(pendingQuestion || "").trim();
    if (!next || loading) return;
    if (pendingPredict && !hidePredict) setMode("predict");
    if (pendingPrepContext) {
      prepContextRef.current = pendingPrepContext;
      setPrepSoftNote(readPrepSoftNote(pendingPrepContext));
    }
    if (pendingWhyDownContext) {
      whyDownContextRef.current = pendingWhyDownContext;
      setScopeWhy(pendingWhyDownContext);
    }
    send(next, pendingPredict && !hidePredict ? { predict: true } : undefined);
    if (onPendingConsumed) onPendingConsumed();
  }, [open, pendingQuestion, pendingPredict, pendingPrepContext, pendingWhyDownContext, hidePredict]);

  async function send(question?: string, opts?: { predict?: boolean }) {
    const text = (question ?? input).trim();
    if (!text || loading) {
      if (!text) sendToMeAfterAskRef.current = false;
      return;
    }
    const usePredict = opts && typeof opts.predict === "boolean" ? opts.predict : predictOn;
    setInput("");
    const next = [
      ...messages,
      {
        role: "user" as const,
        content: text,
        tenantId: tenantId || "",
        salesman: salesman || "",
      },
    ];
    setMessages(next);
    setLoading(true);
    if (crmSurface && customer && isPrepAccountQuestion(text) && !isPrepMeetingQuestion(text) && !prepContextRef.current) {
      try {
        const client = await import("../lib/crm/accountPrepClient");
        const context = await client.fetchCrmAccountPrepContext(customer);
        prepContextRef.current = context;
        setPrepSoftNote(readPrepSoftNote(context));
      } catch {
        setPrepSoftNote("Variance, open opps, or CRM notes may be unavailable. Skip missing beats.");
      }
    }
    try {
      const history = next
        .filter((m) => m.content && m.role)
        .slice(0, -1)
        .slice(-8)
        .map((m) => ({
          role: m.role,
          content: m.content,
          tenantId: m.tenantId || tenantId || "",
          salesman: m.salesman || salesman || "",
        }));
      const askParams = new URLSearchParams();
      if (tenantId) askParams.set("tenant", tenantId);
      if (salesman && salesman !== "all") askParams.set("salesman", salesman);
      const askQs = askParams.toString() ? "?" + askParams.toString() : "";
      const res = await fetch("/api/ask" + askQs, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text,
          year,
          month,
          salesman,
          branch,
          productLine: productLine || "all",
          priceGroup: priceGroup || "all",
          customer: customer || "",
          vendor: vendor || "",
          product: product || "",
          predict: usePredict,
          history,
          surface: surface || "",
          prepContext: prepContextRef.current || null,
          whyDownContext: whyDownContextRef.current || null,
        }),
      });
      let data: any = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (!res.ok) {
        sendToMeAfterAskRef.current = false;
        setMessages([
          ...next,
          {
            role: "assistant",
            content: errorCopy(res.status, String(data.error || "")),
            error: true,
            retryQuestion: text,
            tenantId: tenantId || "",
            salesman: salesman || "",
          },
        ]);
        return;
      }
      const rawAnswer = polishAskAnswer(String(data.answer || "").trim());
      const answer = demoOn ? overlayAskVisibleSalesmanLinks(rawAnswer) : rawAnswer;
      const sources = Array.isArray(data.sources) ? data.sources : [];
      const nextSteps = Array.isArray(data.nextSteps) ? data.nextSteps : [];
      const answerOk = !!rawAnswer;
      setMessages([
        ...next,
        {
          role: "assistant",
          content: answer || "I do not have that number from the dashboards. Try one of the dashes below.",
          chart: data.chart || null,
          sources: demoOn ? overlayAskLinkList(sources) : sources,
          nextSteps: demoOn ? overlayAskLinkList(nextSteps) : nextSteps,
          error: !answerOk,
          tenantId: tenantId || "",
          salesman: salesman || "",
        },
      ]);
      if (
        shouldOpenSendToMeAfterAsk({
          pending: sendToMeAfterAskRef.current,
          answerOk: answerOk,
          cancelled: !openRef.current,
        })
      ) {
        sendToMeAfterAskRef.current = false;
        setSendToMeVoice(function (state) {
          const nextVoice = stepVoiceRequest(state, "voice");
          return {
            requestId: nextVoice.requestId,
            lastHandledId: nextVoice.lastHandledId,
            pending: nextVoice.pending,
          };
        });
      } else {
        sendToMeAfterAskRef.current = false;
      }
    } catch (e: any) {
      sendToMeAfterAskRef.current = false;
      setMessages([
        ...next,
        {
          role: "assistant",
          content: e.message || "Ask Mike could not reach the server. Check your connection and retry.",
          error: true,
          retryQuestion: text,
          tenantId: tenantId || "",
          salesman: salesman || "",
        },
      ]);
    } finally {
      prepContextRef.current = null;
      whyDownContextRef.current = null;
      setLoading(false);
    }
  }

  function rerunSaved(item: SavedPrompt) {
    const nextMode = askUiFromMode(item.mode);
    setMode(nextMode);
    setSavedOpen(false);
    void fetch(askSavedItemUrl(item.id, tenantId || item.tenantId), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lastUsed: true }),
    }).catch(function () {
      return null;
    });
    void send(item.prompt, { predict: nextMode === "predict" });
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex h-[100dvh] min-h-[100dvh] w-full justify-end">
      <button
        type="button"
        className="absolute inset-0 h-full min-h-[100dvh] w-full bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Close Ask Mike"
      />
      <section
        className="relative z-[1] w-full sm:max-w-lg h-[100dvh] max-h-[100dvh] bg-m-sidebar border-l border-m-border flex flex-col"
        style={{
          paddingTop: "env(safe-area-inset-top, 0px)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        <header className="relative p-4 border-b border-m-border flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-white">
              {collectionsSurface ? "Ask Mike · Collections" : crmSurface ? "Ask Mike · CRM" : "Ask Mike"}
            </h2>
            {hidePredict ? null : (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setMode("ask")}
                className={
                  "min-h-9 text-[11px] px-3 py-1.5 rounded-full border " +
                  (!predictOn
                    ? "border-m-accent bg-m-accent text-m-on-accent"
                    : "border-m-border text-m-text-muted hover:text-white")
                }
              >
                Ask
              </button>
              <button
                type="button"
                onClick={() => setMode("predict")}
                className={
                  "min-h-9 text-[11px] px-3 py-1.5 rounded-full border " +
                  (predictOn
                    ? "border-m-accent bg-m-accent text-m-on-accent"
                    : "border-m-border text-m-text-muted hover:text-white")
                }
              >
                Predict
              </button>
            </div>
            )}
            <p className="text-xs text-m-text-muted mt-1" data-testid="ask-mike-scope">
              {formatAskMikeScopeNote({
                surface: surface,
                contextNote: contextNote,
                demoMode: demoOn,
                year: year,
                month: month,
                salesman: salesman,
                branch: branch,
                productLine: productLine,
                priceGroup: priceGroup,
                customer: customer,
                vendor: vendor,
                product: product,
                whyDownContext: scopeWhy || pendingWhyDownContext,
              })}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <AskMikeSendToMe
              surface={sendSurface}
              tenantId={tenantId}
              isMaster={!!(sessionUser && sessionUser.isMaster)}
              salesman={salesman}
              history={sendHistory}
              hasAnswer={hasSendAnswer}
              openRequestId={sendToMeVoice.requestId}
              voiceRequestPending={sendToMeVoice.pending}
              onVoiceRequestConsumed={function () {
                setSendToMeVoice(function (state) {
                  const next = stepVoiceRequest(state, "cancel");
                  return { requestId: next.requestId, lastHandledId: next.lastHandledId, pending: next.pending };
                });
              }}
            />
            <button
              type="button"
              onClick={() => setSavedOpen(!savedOpen)}
              aria-expanded={savedOpen}
              aria-controls="ask-mike-saved"
              className={
                "ui-btn " +
                (savedOpen
                  ? "border-m-accent bg-m-accent text-m-on-accent hover:border-m-accent"
                  : "")
              }
            >
              Saved
            </button>
            <button
              onClick={onClose}
              className="ui-btn shrink-0 text-m-text hover:text-white"
            >
              Close
            </button>
          </div>
        </header>
        <AskMikeSaved
          open={savedOpen}
          currentPrompt={input}
          currentUiMode={mode}
          composing={loading}
          draftTick={savedDraftTick}
          onRerun={rerunSaved}
        />
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "text-right" : "text-left"}>
              <div
                className={`ask-bubble inline-block max-w-[95%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${
                  m.role === "user"
                    ? "bg-m-accent text-m-on-accent"
                    : m.error
                    ? "ask-bubble-error"
                    : "bg-m-card text-m-text border border-m-border"
                }`}
              >
                {displayWhyDownPrompt(
                  crmSurface
                    ? displayCrmPrepMeetingPrompt(
                        displayCrmPrepAccountPrompt(
                          isAskSkuLinkTurn(m.sources, m.nextSteps)
                            ? scopeAskProseDashLinks(polishAskAnswer(m.content), m.nextSteps, m.sources)
                            : polishAskAnswer(m.content)
                        )
                      )
                    : demoOn
                    ? overlayAskVisibleSalesmanLinks(
                        isAskSkuLinkTurn(m.sources, m.nextSteps)
                          ? scopeAskProseDashLinks(polishAskAnswer(m.content), m.nextSteps, m.sources)
                          : polishAskAnswer(m.content)
                      )
                    : isAskSkuLinkTurn(m.sources, m.nextSteps)
                    ? scopeAskProseDashLinks(polishAskAnswer(m.content), m.nextSteps, m.sources)
                    : polishAskAnswer(m.content)
                )}
              </div>
              {m.role === "assistant" && m.error && m.retryQuestion ? (
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => send(m.retryQuestion)}
                    className="text-[11px] px-2 py-1 rounded border border-m-accent/60 text-[#ffb4c6] hover:text-white"
                  >
                    Retry
                  </button>
                </div>
              ) : null}
              {m.chart && m.role === "assistant" && <MikeChart chart={m.chart} />}
              {m.role === "assistant" && m.sources && m.sources.length ? (
                <div className="mt-2 flex flex-wrap gap-1 justify-start">
                  {m.sources.slice(0, 6).map((src, j) => (
                    <a
                      key={j}
                      href={sanitizeAskHref(demoOn ? overlayAskVisibleSalesmanLinks(src.href) : src.href)}
                      title={src.metric || src.label}
                      className="text-[10px] px-2 py-0.5 rounded-full border border-m-border bg-m-card text-m-text-muted hover:text-white hover:border-m-accent/50"
                    >
                      from {src.label}
                    </a>
                  ))}
                </div>
              ) : null}
              {m.role === "assistant" && m.nextSteps && m.nextSteps.length ? (
                <div className="mt-2 space-y-1">
                  <p className="text-[10px] uppercase tracking-wide text-m-text-muted">Next steps</p>
                  {m.nextSteps.slice(0, 3).map((item, j) => (
                    <a
                      key={j}
                      href={sanitizeAskHref(demoOn ? overlayAskVisibleSalesmanLinks(item.href) : item.href)}
                      className="block text-xs px-2 py-1.5 rounded border border-m-border bg-m-dark text-m-text hover:text-white hover:border-m-accent/60"
                    >
                      {item.label}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {predictOn ? (
            <div className="rounded-lg border border-m-accent/40 bg-m-card px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-m-accent font-semibold">Forecasts — not facts</p>
              <p className="text-xs text-m-text-muted mt-1">
                {predictDisclaimer ||
                  (crmSurface
                    ? "Rule-based CRM predictions from the tenant pipeline, quotes, accounts, contacts, and prospects."
                    : "Forecasts are estimates from recent history, not booked results.")}
              </p>
              {predictLoading ? <p className="text-xs text-m-text-muted mt-2">Loading labeled forecasts…</p> : null}
              {predictError ? <p className="text-xs text-red-300 mt-2">{predictError}</p> : null}
              {predictGroups
                ? predictGroups.map(function (group) {
                    return (
                      <div key={group.type} className="mt-3 border-t border-m-border pt-2">
                        <p className="text-[11px] font-semibold text-white">{group.typeLabel}</p>
                        {group.skipped ? (
                          <p className="text-[11px] text-m-text-muted mt-1">
                            {COPY.insufficientData}
                            {group.skipReason ? " · " + group.skipReason : ""}
                          </p>
                        ) : !group.items.length ? (
                          <p className="text-[11px] text-m-text-muted mt-1">{COPY.emptyForecasts}</p>
                        ) : (
                          group.items.slice(0, 3).map(function (item) {
                            return (
                              <div key={item.id} className="mt-2 rounded border border-m-border bg-m-dark px-2 py-2">
                                <p className="text-[10px] uppercase tracking-wide text-m-accent font-semibold">{COPY.forecast}</p>
                                <p className="text-xs text-white mt-1">{item.forecast}</p>
                                {item.href ? (
                                  <a
                                    href={sanitizeAskHref(item.href)}
                                    className="inline-block mt-1 text-xs text-m-accent hover:text-white"
                                  >
                                    {item.action}
                                  </a>
                                ) : (
                                  <p className="text-xs text-white mt-1">{item.action}</p>
                                )}
                                <PredictionCredibility item={item} />
                              </div>
                            );
                          })
                        )}
                      </div>
                    );
                  })
                : null}
            </div>
          ) : null}
          {onlyWelcome && !loading && !predictOn ? (
            <div>
              <p className="text-[10px] uppercase tracking-wide text-m-text-muted mb-2">Try a question</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {chips.map((starter) => {
                  const isPrep = crmSurface && isPrepAccountQuestion(starter.question);
                  const isMeeting = crmSurface && isPrepMeetingQuestion(starter.question);
                  return (
                    <button
                      key={starter.label}
                      type="button"
                      data-crm-prep-chip={isPrep ? "true" : undefined}
                      data-crm-meeting-prep={isMeeting ? "true" : undefined}
                      onClick={() => {
                        if (isMeeting && customer) {
                          openCrmMeetingPrep({ accountId: customer });
                          return;
                        }
                        send(starter.question);
                      }}
                      className={
                        "min-h-9 text-[11px] px-3 py-2 rounded-full border " +
                        (isPrep
                          ? "border-m-accent/70 bg-m-accent/15 text-white hover:border-m-accent"
                          : "border-m-border text-m-text-muted hover:text-white hover:border-m-accent/50")
                      }
                    >
                      {starter.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          {crmSurface && prepSoftNote ? (
            <p className="text-[11px] text-m-text-muted" data-crm-prep-soft="true">
              {prepSoftNote}
            </p>
          ) : null}
          {loading && (
            <div className="rounded-lg border border-m-border bg-m-card px-3 py-2 text-sm text-m-text-muted">
              {collectionsSurface
                ? "Mike is querying Collections…"
                : crmSurface && isPrepAccountQuestion((messages[messages.length - 1] && messages[messages.length - 1].content) || "")
                ? "Prepping this account…"
                : crmSurface
                ? "Mike is querying CRM…"
                : "Reading your books…"}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
        <form
          className="p-4 border-t border-m-border"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={3}
            placeholder={
              collectionsSurface
                ? "e.g. who's past due, who broke PTP, what should we chase today?"
                : crmSurface && predictOn
                ? "e.g. which opps will slip, which quotes expire, which prospects stall?"
                : crmSurface
                ? "e.g. what's open on the pipeline, which quotes expire, who is on credit hold?"
                : predictOn
                ? "e.g. which SKUs are forecast to stock out? which accounts look like churn?"
                : "e.g. YTD GP%, top return customers, open PO $, AR overdue"
            }
            className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-m-text mb-3 focus:outline-none focus:border-m-accent"
          />
          <AskMikeVoiceStatus state={voice.state} hint={voice.hint} />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setSavedOpen(true);
                setSavedDraftTick((n) => n + 1);
              }}
              aria-label="Save current prompt"
              className="min-h-11 px-3 py-2 rounded border border-m-border text-sm text-m-text hover:text-white"
            >
              Save
            </button>
            <AskMikeVoiceButton
              state={voice.state}
              aria={voice.copy.aria}
              hint={voice.hint}
              disabled={voice.disabled}
              onToggle={voice.toggle}
            />
            <button
              type="submit"
              disabled={loading}
              className="flex-1 min-h-11 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium disabled:opacity-50"
            >
              {loading ? "Asking…" : "Ask Mike"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
