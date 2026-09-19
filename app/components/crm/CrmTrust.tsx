import { DataTimestamp, LoadStatus, TableSkeleton } from "../DashLoadStates";

export function CrmTrust({
  asOf,
  cachedAt,
  fetchedAt,
  fromCache,
  loading,
  refreshing,
  extra,
}: {
  asOf?: string | null;
  cachedAt?: string | null;
  fetchedAt?: string | null;
  fromCache?: boolean;
  loading?: boolean;
  refreshing?: boolean;
  extra?: string;
}) {
  return (
    <>
      <DataTimestamp
        asOf={asOf}
        calculatedAt={fetchedAt}
        cachedAt={fromCache ? cachedAt : null}
        refreshing={!!(fromCache && refreshing)}
        extra={extra}
      />
      <LoadStatus
        loading={!!loading}
        filling={!!refreshing}
        fromCache={fromCache}
        personality={
          refreshing
            ? fromCache
              ? "Cached desk is up — checking the books again…"
              : "Reading the books…"
            : loading
              ? "Reading the books…"
              : undefined
        }
      />
    </>
  );
}

export function CrmTableSkeleton({ rows = 5, title }: { rows?: number; title?: string }) {
  return <TableSkeleton rows={rows} title={title} />;
}
