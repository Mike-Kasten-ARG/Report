import { auth } from "../../auth";
import AppShell from "./AppShell";

export default async function AppSessionShell({ children }: { children: React.ReactNode }) {
  const session = await auth();
  return <AppShell session={session}>{children}</AppShell>;
}
