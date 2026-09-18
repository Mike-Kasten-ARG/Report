import { auth } from "../auth";
import HomeLaunchpad from "./components/HomeLaunchpad";
import { tenantLabelFromSession } from "./lib/auth/tenantFilter";
import { demoEnabledFromUser, overlayTenantLabel } from "./lib/demo/overlay";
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
  const realTenantName = tenantLabelFromSession(user);
  const tenantName = overlayTenantLabel(demoEnabledFromUser(user), realTenantName);

  return (
    <HomeLaunchpad
      tiles={homeTiles(access)}
      username={username}
      tenantName={tenantName}
      realTenantName={realTenantName}
      canAskMike={canShowAskMike(access)}
    />
  );
}
