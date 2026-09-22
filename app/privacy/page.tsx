import type { Metadata, Viewport } from "next";
import { LegalDocument } from "../components/LegalDocument";
import { LOGIN_GATE_TOKENS } from "../lib/theme/schemes";
import {
  LEGAL_BRAND_NAME,
  LEGAL_COMPANY_LINE,
  LEGAL_CONTACT_EMAIL,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_PRODUCT_NAME,
  LEGAL_PUBLIC_SITE,
} from "../lib/legal/publicPaths";

export const viewport: Viewport = {
  themeColor: LOGIN_GATE_TOKENS.dark,
};

export const metadata: Metadata = {
  title: "Privacy Policy · " + LEGAL_BRAND_NAME,
  description:
    "Draft privacy policy for " +
    LEGAL_BRAND_NAME +
    " / " +
    LEGAL_PRODUCT_NAME +
    ", " +
    LEGAL_COMPANY_LINE +
    ". For counsel review.",
};

export default function PrivacyPage() {
  return (
    <LegalDocument title="Privacy Policy">
      <h2>1. Who we are</h2>
      <p>
        {LEGAL_BRAND_NAME} and {LEGAL_PRODUCT_NAME} ({LEGAL_COMPANY_LINE}) operate the software
        available at {LEGAL_PUBLIC_SITE} and related Ask Mike products (including BI, CRM, and
        Collections). In this draft, “we,” “us,” and “our” mean {LEGAL_BRAND_NAME} /{" "}
        {LEGAL_PRODUCT_NAME}. “You” means the customer organization or authorized user accessing
        the service.
      </p>
      <p>
        Contact for this draft: <a href={"mailto:" + LEGAL_CONTACT_EMAIL}>{LEGAL_CONTACT_EMAIL}</a>.
        Effective date: {LEGAL_EFFECTIVE_DATE}.
      </p>

      <h2>2. What this draft covers</h2>
      <p>
        This placeholder describes, at a high level, the kinds of information the service may
        process when someone visits the public site, signs in, or uses Ask Mike tools. Counsel
        should replace this text with the reviewed policy before treating it as live.
      </p>

      <h2>3. Information we may collect</h2>
      <p>Depending on how the product is used, we may process:</p>
      <ul>
        <li>
          Account information you or your administrator provide, such as username, display name,
          tenant membership, and role or product access.
        </li>
        <li>
          Authentication and session data needed to sign you in and keep the session secure
          (for example, credentials verification and session tokens).
        </li>
        <li>
          Usage and diagnostic information about how the application is used, such as pages
          opened, feature activity, and technical logs that help operate and troubleshoot the
          service.
        </li>
        <li>
          Customer business data that your organization chooses to connect to Ask Mike (for
          example, operational or financial records the tenant has loaded or authorized). That
          data is processed to provide the product your organization subscribed to.
        </li>
        <li>
          Contact details if you email us, including the address and contents of the message.
        </li>
      </ul>

      <h2>4. How we use information</h2>
      <p>We use information to:</p>
      <ul>
        <li>Provide, maintain, and secure the Ask Mike products your organization uses.</li>
        <li>Authenticate users, apply tenant and role access, and prevent unauthorized use.</li>
        <li>Respond to support and administrative requests sent to us.</li>
        <li>Improve reliability and understand product usage at an operational level.</li>
        <li>Meet legal obligations that apply to us, if any, once counsel completes this draft.</li>
      </ul>
      <p>
        We do not sell personal information. This draft does not describe advertising or
        cross-context data sales.
      </p>

      <h2>5. Sharing</h2>
      <p>
        We may share information with service providers who host or operate the application
        (for example, infrastructure or email delivery) under contracts that limit their use of
        the data to providing those services. We may also share information if required by law,
        to protect the service or our users, or in connection with a corporate transaction
        involving {LEGAL_PRODUCT_NAME} or MCubed, subject to counsel’s final language.
      </p>
      <p>
        Customer tenant data remains associated with the customer organization that provided or
        connected it. Other customers do not receive that data through the product.
      </p>

      <h2>6. Retention</h2>
      <p>
        We retain account, log, and customer data for as long as needed to provide the service
        and for a reasonable period afterward for backups, security, and legal holds. Counsel
        should specify retention periods and deletion / export processes in the final policy.
      </p>

      <h2>7. Security</h2>
      <p>
        We use commercially reasonable administrative and technical measures to protect the
        service. This draft does not claim any specific certification, audit, or compliance
        framework. No method of transmission or storage is perfectly secure.
      </p>

      <h2>8. Cookies and similar technologies</h2>
      <p>
        The sign-in and application experience uses cookies or similar storage that are required
        for authentication, session continuity, and remembered UI preferences (for example,
        theme). The public legal pages do not require an account.
      </p>

      <h2>9. Your choices and requests</h2>
      <p>
        Authorized administrators at your organization control who has access to the tenant.
        Individuals who want to correct account details, request a copy of information we hold
        about them, or ask a privacy question can contact{" "}
        <a href={"mailto:" + LEGAL_CONTACT_EMAIL}>{LEGAL_CONTACT_EMAIL}</a>. Counsel should add
        any jurisdiction-specific rights (access, deletion, appeal, and similar) before this
        policy is treated as final.
      </p>

      <h2>10. Children</h2>
      <p>
        Ask Mike is a business tool. It is not directed to children, and we do not knowingly
        collect personal information from children.
      </p>

      <h2>11. International processing</h2>
      <p>
        The service may be hosted or accessed from more than one location. Counsel should
        describe where data is processed and any transfer safeguards that apply to the
        production deployment.
      </p>

      <h2>12. Changes</h2>
      <p>
        When this draft is replaced with a reviewed policy, we will post the updated text at
        this URL and update the effective date. Material changes may also be communicated to
        administrators, as counsel directs.
      </p>

      <h2>13. Contact</h2>
      <p>
        {LEGAL_BRAND_NAME} / {LEGAL_PRODUCT_NAME}, {LEGAL_COMPANY_LINE}.
        Email: <a href={"mailto:" + LEGAL_CONTACT_EMAIL}>{LEGAL_CONTACT_EMAIL}</a>.
        Public site: {LEGAL_PUBLIC_SITE}. Effective date: {LEGAL_EFFECTIVE_DATE}.
      </p>
    </LegalDocument>
  );
}
