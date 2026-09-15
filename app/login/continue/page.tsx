import { redirect } from "next/navigation";
import { auth } from "../../../auth";

export const dynamic = "force-dynamic";

export default async function LoginContinuePage() {
  const session = await auth();
  const user = session && session.user;
  if (!user || !user.userId) {
    redirect("/login");
  }
  if (!user.tenantId) {
    redirect("/login/select-tenant");
  }
  redirect("/");
}
