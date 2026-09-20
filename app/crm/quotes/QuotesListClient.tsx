"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmListPending from "../../components/crm/CrmListPending";
import { CrmTrust } from "../../components/crm/CrmTrust";
import CrmUiError from "../../components/crm/CrmUiError";
import { quotesEmptyCopy } from "../../lib/crm/chromeLoad";
import type { CrmQuote } from "../../lib/crm/opportunityModel";
import { formatCrmMoney } from "../../lib/crm/opportunityModel";
import { CRM_QUOTES_HREF, crmQuotesHref } from "../../lib/crm/opportunityRoutes";
import { emptyWarehouseQuoteSummary } from "../../lib/crm/quoteConversion";
import { fetchCrmQuotes, type CrmQuotesSummary } from "../../lib/crm/quotesClient";
import { demoCacheFlag } from "../../lib/format/dashCache";
import { CRM_QUOTES_CACHE_KIND, listCacheSuffix, readListCache, writeListCache } from "../../lib/format/listCache";
import QuotesConversionPanel from "./QuotesConversionPanel";
import QuotesTable from "./QuotesTable";

type QuotesCachePayload = {
  quotes: CrmQuote[];
  truncated: boolean;
  summary: CrmQuotesSummary;
};

const EMPTY_SUMMARY: CrmQuotesSummary = emptyWarehouseQuoteSummary();

export default function QuotesListClient({ q, status, owner }: { q: string; status: string; owner?: string }) {
  const [quotes, setQuotes] = useState<CrmQuote[]>([]);
  const [summary, setSummary] = useState<CrmQuotesSummary>(EMPTY_SUMMARY);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(
    function () {
      let cancelled = false;
      setError("");
      const demoOn = demoCacheFlag();
      const suffix = listCacheSuffix([q, status, owner]);
      const cached = readListCache<QuotesCachePayload>(CRM_QUOTES_CACHE_KIND, suffix, demoOn);
      if (cached && cached.data && Array.isArray(cached.data.quotes) && cached.data.quotes.length) {
        setQuotes(cached.data.quotes);
        setTruncated(!!cached.data.truncated);
        setSummary(cached.data.summary || EMPTY_SUMMARY);
        setCachedAt(cached.cachedAt);
        setFromCache(true);
        setLoading(false);
        setRefreshing(true);
      } else {
        setFromCache(false);
        setCachedAt(null);
        setLoading(true);
        setRefreshing(true);
      }
      fetchCrmQuotes({ q: q, status: status, owner: owner, lite: true })
        .then(function (lite) {
          if (cancelled) return;
          setQuotes(lite.quotes);
          setTruncated(lite.truncated);
          if (lite.summary && lite.summary.total) setSummary(lite.summary);
          setError(lite.error);
          setLoading(false);
          setFetchedAt(new Date().toISOString());
          if (!lite.error) setFromCache(false);
          if (!lite.error && lite.quotes.length) {
            writeListCache(CRM_QUOTES_CACHE_KIND, suffix, {
              quotes: lite.quotes,
              truncated: lite.truncated,
              summary: lite.summary,
            }, demoOn);
          }
          if (lite.error) {
            setRefreshing(false);
            return;
          }
          return fetchCrmQuotes({ q: q, status: status, owner: owner, lite: false }).then(function (full) {
            if (cancelled || full.error) {
              if (!cancelled) setRefreshing(false);
              return;
            }
            setQuotes(full.quotes);
            setTruncated(full.truncated);
            setSummary(full.summary);
            setRefreshing(false);
            writeListCache(CRM_QUOTES_CACHE_KIND, suffix, {
              quotes: full.quotes,
              truncated: full.truncated,
              summary: full.summary,
            }, demoOn);
          });
        })
        .catch(function () {
          if (cancelled) return;
          setError("Failed to load CRM quotes");
          setLoading(false);
          setRefreshing(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [q, status, owner]
  );

  const empty = quotesEmptyCopy({ q: q, status: status, owner: owner });
  const showCounts = summary.total > 0 || (!loading && !error);
  const conversionReady =
    summary.conversion.totalCount > 0 || summary.total > 0 || (!loading && !refreshing && !error);

  return (
    <div className="mt-6 space-y-4">
      <CrmTrust
        asOf={fetchedAt || cachedAt}
        cachedAt={cachedAt}
        fetchedAt={fetchedAt}
        fromCache={fromCache}
        loading={loading && !quotes.length}
        refreshing={refreshing}
        extra="Quote book from the warehouse"
      />
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Link href={crmQuotesHref({ q: q, status: "open", owner: owner })} className="ui-card block px-4 py-3 hover:border-m-accent/50">
          <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Open</dt>
          <dd className="mt-1 text-lg font-semibold text-white">{showCounts ? summary.open : "—"}</dd>
          <p className="mt-0.5 text-xs text-m-text-muted">{showCounts ? formatCrmMoney(summary.openAmount) : "—"}</p>
        </Link>
        <Link href={crmQuotesHref({ q: q, status: "converted", owner: owner })} className="ui-card block px-4 py-3 hover:border-m-accent/50">
          <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Converted</dt>
          <dd className="mt-1 text-lg font-semibold text-white">{showCounts ? summary.converted : "—"}</dd>
        </Link>
        <Link href={crmQuotesHref({ q: q, status: "expired", owner: owner })} className="ui-card block px-4 py-3 hover:border-m-accent/50">
          <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Expired</dt>
          <dd className="mt-1 text-lg font-semibold text-white">{showCounts ? summary.expired : "—"}</dd>
        </Link>
        <Link href={crmQuotesHref({ q: q, owner: owner })} className="ui-card block px-4 py-3 hover:border-m-accent/50">
          <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">All</dt>
          <dd className="mt-1 text-lg font-semibold text-white">{showCounts ? summary.total : "—"}</dd>
        </Link>
      </dl>
      <QuotesConversionPanel conversion={summary.conversion} ready={conversionReady} q={q} owner={owner} />
      {error && !quotes.length ? <CrmUiError error={error} /> : null}
      {loading && !quotes.length && !error ? <CrmListPending label="Reading quotes…" /> : null}
      {quotes.length || (!loading && !error) ? (
        <div className="ui-card overflow-hidden" aria-busy={loading || refreshing}>
          <div className="flex items-center justify-between gap-3 border-b border-m-border px-4 py-3">
            <p className="text-sm text-m-text-muted">
              {quotes.length} {quotes.length === 1 ? "quote" : "quotes"}
              {status ? " · " + status : ""}
              {q ? " matching “" + q + "”" : ""}
              {truncated ? " · showing first page" : ""}
            </p>
          </div>
          {quotes.length ? (
            <QuotesTable quotes={quotes} />
          ) : (
            <CrmEmptyState
              title={empty.title}
              body={empty.body}
              action={
                q || status ? (
                  <Link href={CRM_QUOTES_HREF} className="ui-btn px-4">
                    Clear filters
                  </Link>
                ) : null
              }
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
