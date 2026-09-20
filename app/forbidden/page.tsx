import Link from "next/link";

export const dynamic = "force-dynamic";

export default function ForbiddenPage() {
  return (
    <div className="max-w-xl">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Master only</p>
      <h1 className="mt-2 text-2xl font-bold text-white mb-2">You do not have access</h1>
      <p className="text-sm text-m-text-muted mb-6" role="alert">
        This account does not have Master access. Ask Mike Admin is limited to Master users.
      </p>
      <Link href="/" className="text-sm text-m-accent hover:underline">
        Back to home
      </Link>
    </div>
  );
}
