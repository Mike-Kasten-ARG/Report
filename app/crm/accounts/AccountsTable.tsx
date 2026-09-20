import Link from "next/link";
import { formatAccountLastTouch, type CrmAccount } from "../../lib/crm/accountsModel";
import { crmAccountHref } from "../../lib/crm/accountsRoutes";
import { formatMiles } from "../../lib/crm/geo";
import { crmTelHref } from "../../lib/crm/fieldSales";
import { displayCode, displayCompanyName, displayEmail, displayPhone, displayStatus } from "../../lib/format/quality";
import { crmDisplayLabel } from "../../lib/crm/userFacing";

function holdLabel(hold: boolean) {
  return hold ? "Hold" : "OK";
}

export default function AccountsTable({
  accounts,
  showDistance,
}: {
  accounts: CrmAccount[];
  showDistance?: boolean;
}) {
  return (
    <div className="overflow-x-auto table-scroll">
      <table className={"w-full text-sm " + (showDistance ? "min-w-[58rem]" : "min-w-[50rem]")}>
        <thead>
          <tr className="border-b border-m-border">
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Name</th>
            {showDistance ? (
              <th className="px-4 py-3 text-left font-medium text-m-text-muted">Distance</th>
            ) : null}
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Account #</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Status</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Last touch</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Phone</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Email</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Credit hold</th>
          </tr>
        </thead>
        <tbody>
          {accounts.map(function (account) {
            return (
              <tr key={account.nteCustomerId} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                <td className="px-4 py-3">
                  <Link href={crmAccountHref(account.nteCustomerId)} className="font-medium text-white hover:text-m-accent hover:underline underline-offset-2">
                    {displayCompanyName(account.name, { empty: "Untitled account" })}
                  </Link>
                  {showDistance && account.geoLabel ? (
                    <p className="mt-0.5 text-xs text-m-text-muted">{account.geoLabel}</p>
                  ) : null}
                </td>
                {showDistance ? (
                  <td className="px-4 py-3 text-white/90">{formatMiles(account.distanceMiles) || "—"}</td>
                ) : null}
                <td className="px-4 py-3 text-white/90">{crmDisplayLabel(displayCode(account.accountNumber), "", "—")}</td>
                <td className="px-4 py-3 text-white/90">{displayStatus(account.status)}</td>
                <td className="px-4 py-3 text-white/90">
                  {formatAccountLastTouch(account.lastTouchAt) || "—"}
                </td>
                <td className="px-4 py-3 text-white/90">
                  {crmTelHref(account.phone) ? (
                    <a href={crmTelHref(account.phone)} className="text-white hover:text-m-accent hover:underline">
                      {displayPhone(account.phone)}
                    </a>
                  ) : (
                    displayPhone(account.phone)
                  )}
                </td>
                <td className="px-4 py-3 text-white/90">{displayEmail(account.email)}</td>
                <td className="px-4 py-3">
                  <span
                    className={
                      account.creditHold
                        ? "inline-flex rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-300"
                        : "inline-flex rounded-full bg-white/5 px-2 py-0.5 text-xs font-medium text-m-text-muted"
                    }
                  >
                    {holdLabel(account.creditHold)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
