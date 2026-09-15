import { redirect } from "next/navigation";
import { auth } from "../auth";
import { firstAllowedHref } from "./lib/nav/tabs";

export default async function Home() {
  const session = await auth();
  const user = session && session.user;
  redirect(
    firstAllowedHref({
      isMaster: !!(user && user.isMaster),
      allowedTabs: user && Array.isArray(user.allowedTabs) ? user.allowedTabs : null,
    })
  );
}
