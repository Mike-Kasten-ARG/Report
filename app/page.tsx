import { cookies } from "next/headers";
import { auth } from "../auth";
import HomeLaunchpad from "./components/HomeLaunchpad";
import { tenantLabelFromSession } from "./lib/auth/tenantFilter";
import { demoEnabledFromUserOrHint, overlayTenantLabel } from "./lib/demo/overlay";
import { DEMO_COOKIE, parseDemoFlag } from "./lib/demo/persist";
import { applyGroupDefaultHrefs, listResolvedGroupDefaultHrefs } from "./lib/groupDefaultReport";
import { canShowAskMike, homeTiles } from "./lib/nav/home";

export const metadata = {
  title: "Home · Ask Mike BI",
};

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await auth();
  const user = session && session.user;
  const access = {
    isMaster: !!(user && user.isMaster),
    allowedTabs: user && Array.isArray(user.allowedTabs) ? user.allowedTabs : null,
  };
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
