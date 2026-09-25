import { redirect } from "next/navigation";
import { auth } from "../../../auth";
import { OVERVIEW_HREF, loginContinueGate } from "../../lib/homeDashboard/landing";
import { resolvePostLoginPath } from "../../lib/homeDashboard/resolve";

export const dynamic = "force-dynamic";

export default async function LoginContinuePage() {
  const session = await auth();
  const user = session && session.user;
  if (!user) {
    redirect("/login");
  }
  const gate = loginContinueGate(user);
  if (gate) {
    redirect(gate);
  }
  let href = OVERVIEW_HREF;
  try {
    href = await resolvePostLoginPath({
      tenantId: String(user.tenantId),
      userId: String(user.userId),
      isMaster: !!user.isMaster,
      allowedTabs: Array.isArray(user.allowedTabs) ? user.allowedTabs : null,
    });
  } catch {
    href = OVERVIEW_HREF;
  }
  redirect(href);
}
