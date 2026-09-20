import Link from "next/link";
import { ASK_MIKE_ADMIN_HREF, askMikeAdminHref } from "../lib/auth/askMikeAdmin";

export const dynamic = "force-dynamic";

export default function AskMikeAdminPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-1">Ask Mike Admin</h1>
      <p className="text-sm text-m-text-muted mb-6 max-w-2xl">
        Master-only shell for Ask Mike operator pages. Non-Master sessions are denied. Sub-pages
        attach under <code className="text-white">{ASK_MIKE_ADMIN_HREF}</code> and import shared
        gates from <code className="text-white">app/lib/auth/askMikeAdmin</code>.
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        <section className="bg-m-card border border-m-border rounded-lg p-4">
          <h2 className="text-sm font-semibold text-white mb-1">Access</h2>
          <p className="text-sm text-m-text-muted">
            Only the Auth.js Master flag can open this route. CRM book role=master, tenant admin,
            and tab grants are not enough.
          </p>
        </section>
        <section className="bg-m-card border border-m-border rounded-lg p-4">
          <h2 className="text-sm font-semibold text-white mb-1">Sub-pages</h2>
          <p className="text-sm text-m-text-muted">
            Later admin pages should use <code className="text-white">askMikeAdminHref()</code> from{" "}
            <code className="text-white">app/lib/auth/askMikeAdmin</code> and the server gates in{" "}
            <code className="text-white">app/lib/auth/askMikeAdminGate</code>. Example reserved path:{" "}
            <code className="text-white">{askMikeAdminHref("saved")}</code>.
          </p>
        </section>
      </div>

      <p className="mt-6 text-sm text-m-text-muted">
        Tenant and user administration stays in{" "}
        <Link href="/master-settings/tenants" className="text-m-accent hover:underline">
          Master Settings
        </Link>
        .
      </p>
    </div>
  );
}
