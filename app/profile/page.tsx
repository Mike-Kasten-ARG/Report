import type { Metadata } from "next";
import ProfileEmailForm from "../components/ProfileEmailForm";
import { requireLiveSessionOrRedirect } from "../lib/auth/requireProductPage";
import { PROFILE_EMAIL_DEMO_ERROR, sessionCanEditProfileEmail } from "../lib/auth/profileEmailErrors";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Profile · Ask Mike BI",
};

export default async function ProfilePage() {
  const session = await requireLiveSessionOrRedirect();
  const canEdit = sessionCanEditProfileEmail(session && session.user);

  return (
    <div className="max-w-3xl">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Account</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-m-text">Profile</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
        This email is where Ask Mike sends conversations when you choose Send to me.
      </p>
      <div className="mt-6">
        {canEdit ? (
          <ProfileEmailForm />
        ) : (
          <p className="text-sm text-m-text-muted" role="status" data-testid="profile-email-demo-notice">
            {PROFILE_EMAIL_DEMO_ERROR}
          </p>
        )}
      </div>
    </div>
  );
}
