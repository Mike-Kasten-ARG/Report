import { redirect } from "next/navigation";
import { auth } from "../../../auth";

/** Page-level master gate. Same redirects as Master Settings: login, then BI home. */
export async function requireMasterPage() {
  const session = await auth();
  const user = session && session.user;
  if (!user || !(user.userId || user.username)) {
    redirect("/login");
  }
  if (!user.isMaster) {
    redirect("/");
  }
}
