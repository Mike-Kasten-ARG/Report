"use client";

import { useSearchParams } from "next/navigation";
import StatementBuilder from "../../../components/StatementBuilder";
import { parseStatementLayoutKind } from "../../../lib/glStatementLayout";

export default function StatementBuilderPage() {
  const searchParams = useSearchParams();
  const kind = parseStatementLayoutKind(searchParams.get("kind"));
  return <StatementBuilder initialKind={kind} />;
}
