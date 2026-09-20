import Link from "next/link";
import { formatCrmMoney } from "../../lib/crm/opportunityModel";
import { crmQuotesHref } from "../../lib/crm/opportunityRoutes";
import {
  conversionEmptyReason,
  formatConversionPct,
  formatDaysToConvert,
  orderValueHint,
  timeToConvertHint,
} from "../../lib/crm/quoteConversion";
import type { CrmQuoteConversionIntel } from "../../lib/crm/quoteTruthModel";

function Tile({
  href,
  label,
  value,
  hint,
}: {
  href?: string;
  label: string;
  value: string;
  hint: string;
}) {
  const body = (
    <>
      <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums text-white">{value}</dd>
      <p className="mt-0.5 text-xs leading-relaxed text-m-text-muted">{hint}</p>
    </>
  );
  if (!href) {
    return <div className="ui-card px-4 py-3">{body}</div>;
  }
  return (
    <Link href={href} className="ui-card block px-4 py-3 transition-colors hover:border-m-accent/50">
      {body}
    </Link>
  );
}

export default function QuotesConversionPanel({
  conversion,
  ready,
  q,
  owner,
  compact,
}: {
  conversion: CrmQuoteConversionIntel;
  ready: boolean;
  q?: string;
  owner?: string;
  compact?: boolean;
}) {
  const empty = conversionEmptyReason(conversion);
  const show = ready && !empty;
  const hrefOpts = { q: q || "", owner: owner || "" };
  const convertedHref = crmQuotesHref({ ...hrefOpts, status: "converted" });
  const expiredHref = crmQuotesHref({ ...hrefOpts, status: "expired" });

  return (
    <section aria-label="Quote to order conversion" className={compact ? "" : "space-y-3"}>
      {!compact ? (
        <div>
          <h2 className="text-sm font-semibold text-white">Quote → order</h2>
          <p className="mt-0.5 text-xs text-m-text-muted">
            Warehouse conversion from <code className="text-white/80">nte_quotes_converted</code>. Expired is
            lost on this book — Inform has no lost letter. Opportunity Lost is a different number.
          </p>
        </div>
      ) : null}
      {!ready ? (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Converted" value="—" hint="Reading the quote book…" />
          <Tile label="Conversion rate" value="—" hint="Converted ÷ all quotes." />
          <Tile label="Time to convert" value="—" hint="Median days quote date → conversion date." />
          <Tile label="Order $ vs quote $" value="—" hint="Booked SO ord_val where the extract is present." />
        </dl>
      ) : empty ? (
        <div className="ui-card px-4 py-4">
          <p className="text-sm text-white">No conversion yet</p>
          <p className="mt-1 text-sm text-m-text-muted">{empty}</p>
        </div>
      ) : (
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Tile
            href={convertedHref}
            label="Converted"
            value={String(conversion.convertedCount)}
            hint={
              conversion.convertedQuoteAmount == null
                ? "Quote $ unknown."
                : formatCrmMoney(conversion.convertedQuoteAmount) + " quote $"
            }
          />
          <Tile
            href={convertedHref}
            label="Conversion rate"
            value={formatConversionPct(conversion.conversionRatePct)}
            hint={
              conversion.convertedCount +
              " converted ÷ " +
              conversion.totalCount +
              " quotes" +
              (conversion.closedWinRatePct == null
                ? "."
                : " · closed win " + formatConversionPct(conversion.closedWinRatePct))
            }
          />
          <Tile
            href={convertedHref}
            label="Time to convert"
            value={formatDaysToConvert(conversion.medianDaysToConvert)}
            hint={
              conversion.avgDaysToConvert == null
                ? timeToConvertHint(conversion)
                : timeToConvertHint(conversion) + " Avg " + formatDaysToConvert(conversion.avgDaysToConvert) + "."
            }
          />
          <Tile
            href={expiredHref}
            label="Lost / expired"
            value={String(conversion.expiredCount)}
            hint={
              conversion.expiredAmount == null
                ? "Expired $ unknown."
                : formatCrmMoney(conversion.expiredAmount) + " expired quote $"
            }
          />
        </dl>
      )}
      {show ? (
        <div className="ui-card px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Actual order $ vs quote $</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-white">
            {conversion.convertedSoAmount == null
              ? "—"
              : formatCrmMoney(conversion.convertedSoAmount) +
                (conversion.convertedQuoteAmountWithSo == null
                  ? ""
                  : " SO · " + formatCrmMoney(conversion.convertedQuoteAmountWithSo) + " quote")}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-m-text-muted">{orderValueHint(conversion)}</p>
          <p className="mt-2 text-xs">
            <Link href={convertedHref} className="text-m-accent hover:underline">
              Open converted quotes
            </Link>
            {" · "}
            <Link href={expiredHref} className="text-m-accent hover:underline">
              Open expired quotes
            </Link>
          </p>
        </div>
      ) : null}
    </section>
  );
}
