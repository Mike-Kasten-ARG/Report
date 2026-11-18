import type { Metadata } from "next";
import ThemeChromeExamples from "./ThemeChromeExamples";
import AskMikeAdminPageHeader from "../../components/admin/AskMikeAdminPageHeader";
import { requireAskMikeAdminPage } from "../../lib/auth/askMikeAdminGate";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Chrome examples · Ask Mike Admin",
};

/**
 * Master-only chrome gallery. Not a Workspace Themes page and not in
 * Ask Mike Admin nav — Web Designer / P0 review only.
 */
export default async function AdminDesignPage() {
  await requireAskMikeAdminPage();
  return (
    <div>
      <AskMikeAdminPageHeader title="Chrome examples">
        Internal scan tokens, logo slots, and card shells. Customer Themes only
        picks a color scheme.
      </AskMikeAdminPageHeader>
      <div className="mt-6">
        <ThemeChromeExamples />
      </div>
    </div>
  );
}
