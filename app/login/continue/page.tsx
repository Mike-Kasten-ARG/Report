import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "../../../auth";
import { expireSignedOutMarkerInStore } from "../../lib/auth/signOutCookies";
import { OVERVIEW_HREF, loginContinueGate } from "../../lib/homeDashboard/landing";
import { resolvePostLoginPath } from "../../lib/homeDashboard/resolve";
import { withCurrentYearFilter } from "../../lib/years";

export const dynamic = "force-dynamic";

function expireSignedOutMarkerOnRequest() {
  try {
    expireSignedOutMarkerInStore(cookies());
  } catch {
    /* RSC cookie writes may be rejected; middleware still expires Domain leftovers */
  }
}

export default async function LoginContinuePage() {
  expireSignedOutMarkerOnRequest();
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
  redirect(withCurrentYearFilter(href));
}
