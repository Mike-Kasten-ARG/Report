import Link from "next/link";
import AskMikeAdminErrorState from "../components/admin/AskMikeAdminErrorState";

export const dynamic = "force-dynamic";

export default function ForbiddenPage() {
  return (
    <div className="mx-auto w-full max-w-xl">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Master only</p>
      <div className="mt-2">
        <AskMikeAdminErrorState
          title="You do not have access"
          error="This account does not have Master access. Ask Mike Admin is limited to Master users."
          action={
            <Link href="/" className="text-sm text-m-accent hover:underline">
              Back to home
            </Link>
          }
        />
      </div>
    </div>
  );
}
