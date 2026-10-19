"use client";

import { useEffect, useState } from "react";
import { DashPageSkeleton } from "../../../components/DashLoadStates";
import GlStatementView from "../../../components/GlStatementView";
import { UiError } from "../../../components/UiStates";
import type { BuiltStatement } from "../../../lib/glStatement";
import { useGlQuery } from "../../../lib/useGlQuery";

export default function GlBalanceSheetPage() {
  const query = useGlQuery();
  const [data, setData] = useState<BuiltStatement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [reload, setReload] = useState(0);

  useEffect(function () {
    const params = new URLSearchParams(query.suffix && query.suffix.charAt(0) === "?" ? query.suffix.slice(1) : query.suffix || "");
    params.set("kind", "bs");
    setLoading(true);
    setError(null);
    fetch("/api/gl/statements?" + params.toString())
      .then(function (res) {
        return res.json();
      })
      .then(function (body) {
        if (body && body.error) setError(body.error);
        else setData(body);
        setLoading(false);
      })
      .catch(function (err) {
        setError(err.message || "Failed to load balance sheet");
        setLoading(false);
      });
  }, [query.suffix, reload]);

  if (loading && !data) return <DashPageSkeleton title="Balance Sheet" kpis={0} charts={0} tables={1} />;
  if (error && !data) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Balance Sheet</h1>
        <UiError error={error} />
      </div>
    );
  }
  if (!data) return null;
  return (
    <GlStatementView
      data={data}
      kind="bs"
      querySuffix={query.suffix}
      dataReady={!loading}
      onLayoutChange={function () {
        setReload(function (n) {
          return n + 1;
        });
      }}
    />
  );
}
