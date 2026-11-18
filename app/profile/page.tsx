import type { Metadata } from "next";
import ProfileEmailForm from "../components/ProfileEmailForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Profile · Ask Mike BI",
};

export default function ProfilePage() {
  return (
    <div className="max-w-3xl">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Account</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-m-text">Profile</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
        This email is where Ask Mike sends conversations when you choose Send to me.
      </p>
      <div className="mt-6">
        <ProfileEmailForm />
      </div>
    </div>
  );
}
