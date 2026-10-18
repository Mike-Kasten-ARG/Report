import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "../../../auth";
import { expireSignedOutMarkerInStore } from "../../lib/auth/signOutCookies";
import { OVERVIEW_HREF, loginContinueGate } from "../../lib/homeDashboard/landing";
import { resolvePostLoginPath } from "../../lib/homeDashboard/resolve";

export const dynamic = "force-dynamic";

function expireSignedOutMarkerOnRequest() {
  try {
    const host = headers().get("host");
    expireSignedOutMarkerInStore(cookies(), host);
  } catch {
    /* RSC cookie writes may be rejected; loginAction + middleware still expire */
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
  redirect(href);
}
