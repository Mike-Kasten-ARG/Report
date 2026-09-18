"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  CRM_OPP_VARIANCE_ID_LIMIT,
  crmOpportunityVarianceApiHref,
  uniqueOpportunityCustomerIds,
  type OpportunityVariancePayload,
  type OpportunityVarianceSoftness,
} from "../../lib/crm/opportunityVariance";

type VarianceMap = {
  active: boolean;
  loading: boolean;
  byId: Record<string, OpportunityVarianceSoftness>;
  currentKind: "YTD" | "MTD";
};

const EMPTY: VarianceMap = { active: false, loading: false, byId: {}, currentKind: "YTD" };

const OpportunityVarianceContext = createContext<VarianceMap>(EMPTY);

function useOpportunityVarianceFetch(ids: string[]): Omit<VarianceMap, "active"> {
  const idKey = ids.join("|");
  const sliced = useMemo(
    function () {
      return uniqueOpportunityCustomerIds(
        idKey.split("|").map(function (id) {
          return { nteCustomerId: id };
        }),
        CRM_OPP_VARIANCE_ID_LIMIT
      );
    },
    [idKey]
  );
  const href = crmOpportunityVarianceApiHref(sliced.ids);
  const [byId, setById] = useState<Record<string, OpportunityVarianceSoftness>>({});
  const [currentKind, setCurrentKind] = useState<"YTD" | "MTD">("YTD");
  const [loading, setLoading] = useState(sliced.ids.length > 0);

  useEffect(
    function () {
      if (!sliced.ids.length) {
        setById({});
        setLoading(false);
        return;
      }
      const ac = new AbortController();
      setLoading(true);
      fetch(href, { signal: ac.signal })
        .then(function (res) {
          return res.json().then(function (body: OpportunityVariancePayload & { error?: string }) {
            return { ok: res.ok, body: body };
          });
        })
        .then(function (res) {
          if (ac.signal.aborted) return;
          if (!res.ok || !res.body || !res.body.byNteCustomerId) {
            setById({});
            setLoading(false);
            return;
          }
          setById(res.body.byNteCustomerId);
          if (res.body.currentKind === "MTD" || res.body.currentKind === "YTD") {
            setCurrentKind(res.body.currentKind);
          }
          setLoading(false);
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") return;
          setById({});
          setLoading(false);
        });
      return function () {
        ac.abort();
      };
    },
    [href]
  );

  return { loading: loading, byId: byId, currentKind: currentKind };
}

export function OpportunityVarianceScope({
  opportunities,
  children,
}: {
  opportunities: Array<{ nteCustomerId?: string | null }>;
  children: ReactNode;
}) {
  const ids = useMemo(
    function () {
      return uniqueOpportunityCustomerIds(opportunities, CRM_OPP_VARIANCE_ID_LIMIT).ids;
    },
    [opportunities]
  );
  const fetched = useOpportunityVarianceFetch(ids);
  const value = useMemo(
    function () {
      return { active: true, loading: fetched.loading, byId: fetched.byId, currentKind: fetched.currentKind };
    },
    [fetched.loading, fetched.byId, fetched.currentKind]
  );
  return <OpportunityVarianceContext.Provider value={value}>{children}</OpportunityVarianceContext.Provider>;
}

export function useOpportunityVarianceMap(): VarianceMap {
  return useContext(OpportunityVarianceContext);
}

export function useDeskOpportunityVariance(opportunities: Array<{ nteCustomerId?: string | null }>): VarianceMap {
  const ctx = useContext(OpportunityVarianceContext);
  const ids = useMemo(
    function () {
      return uniqueOpportunityCustomerIds(opportunities, CRM_OPP_VARIANCE_ID_LIMIT).ids;
    },
    [opportunities]
  );
  const local = useOpportunityVarianceFetch(ctx.active ? [] : ids);
  if (ctx.active) return ctx;
  return { active: true, loading: local.loading, byId: local.byId, currentKind: local.currentKind };
}

export function useOpportunitySoftness(nteCustomerId?: string | null): {
  loading: boolean;
  softness: OpportunityVarianceSoftness | null;
  currentKind: "YTD" | "MTD";
} {
  const id = String(nteCustomerId || "").trim();
  const desk = useDeskOpportunityVariance(id ? [{ nteCustomerId: id }] : []);
  return {
    loading: desk.loading,
    softness: id ? desk.byId[id] || null : null,
    currentKind: desk.currentKind,
  };
}
