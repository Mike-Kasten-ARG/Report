import { cookies } from "next/headers";
import HomeLaunchpad from "./components/HomeLaunchpad";
import { requireLiveSessionOrRedirect } from "./lib/auth/requireProductPage";
import { tenantLabelFromSession } from "./lib/auth/tenantFilter";
import { demoEnabledFromUserOrHint, overlayTenantLabel } from "./lib/demo/overlay";
import { DEMO_COOKIE, parseDemoFlag } from "./lib/demo/persist";
import { applyGroupDefaultHrefs, listResolvedGroupDefaultHrefs } from "./lib/groupDefaultReport";
import { canShowAskMike, homeTiles } from "./lib/nav/home";
import { tabAccessFromUser } from "./lib/nav/tabs";

export const metadata = {
  title: "Home · Ask Mike BI",
};

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await requireLiveSessionOrRedirect();
  const user = session && session.user;
  const access = tabAccessFromUser(user);
  const username = user && user.username ? String(user.username) : "";
  const cookieDemo = parseDemoFlag(cookies().get(DEMO_COOKIE)?.value);
  const tenantName = overlayTenantLabel(
    demoEnabledFromUserOrHint(user, cookieDemo),
    tenantLabelFromSession(user)
  );
  const tiles = homeTiles(access);
  const tenantId = user && user.tenantId ? String(user.tenantId) : "";
  const userId = user && user.userId ? String(user.userId) : "";
  const hrefByGroup =
    tenantId && userId
      ? await listResolvedGroupDefaultHrefs({
          tenantId: tenantId,
          userId: userId,
          isMaster: access.isMaster,
          allowedTabs: access.allowedTabs,
          hasGlAccess: access.hasGlAccess,
        })
      : {};

  return (
    <HomeLaunchpad
      tiles={applyGroupDefaultHrefs(tiles, hrefByGroup)}
      username={username}
      tenantName={tenantName}
      canAskMike={canShowAskMike(access)}
    />
  );
}
