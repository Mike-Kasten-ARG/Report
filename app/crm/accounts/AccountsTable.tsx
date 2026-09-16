import Link from "next/link";
import { UiEmpty } from "../../components/UiStates";
import type { CrmAccount } from "../../lib/crm/accounts";
import { crmAccountHref } from "../../lib/crm/accountsRoutes";

function holdLabel(hold: boolean) {
  return hold ? "Hold" : "OK";
}

export default function AccountsTable({ accounts, q }: { accounts: CrmAccount[]; q: string }) {
  if (!accounts.length) {
    return (
      <UiEmpty>
        {q ? "No accounts match that name or account number." : "No accounts found for this tenant."}
      </UiEmpty>
    );
  }

  return (
    <div className="overflow-x-auto table-scroll">
      <table className="w-full min-w-[44rem] text-sm">
        <thead>
          <tr className="border-b border-m-border">
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Name</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Account #</th>
            <th className="px-4 py-3 text-left font-medium text-m-text-muted">Status</th>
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
                    {account.name || "Untitled account"}
                  </Link>
                </td>
                <td className="px-4 py-3 text-white/90">{account.accountNumber || "—"}</td>
                <td className="px-4 py-3 text-white/90">{account.status || "—"}</td>
                <td className="px-4 py-3 text-white/90">{account.phone || "—"}</td>
                <td className="px-4 py-3 text-white/90">{account.email || "—"}</td>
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
