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
  title: "Terms of Service · " + LEGAL_BRAND_NAME,
  description:
    "Draft terms of service for " +
    LEGAL_BRAND_NAME +
    " / " +
    LEGAL_PRODUCT_NAME +
    ", " +
    LEGAL_COMPANY_LINE +
    ". For counsel review.",
};

export default function TermsPage() {
  return (
    <LegalDocument title="Terms of Service">
      <h2>1. Agreement</h2>
      <p>
        These draft Terms of Service (“Terms”) are a placeholder for counsel to replace. They
        describe a proposed agreement between {LEGAL_BRAND_NAME} / {LEGAL_PRODUCT_NAME} (
        {LEGAL_COMPANY_LINE}) and the customer organization that uses the software at{" "}
        {LEGAL_PUBLIC_SITE} and related Ask Mike products. They are not a final or binding
        contract until counsel completes this draft and the parties agree to the reviewed
        terms.
      </p>
      <p>
        Contact for this draft: <a href={"mailto:" + LEGAL_CONTACT_EMAIL}>{LEGAL_CONTACT_EMAIL}</a>.
        Effective date: {LEGAL_EFFECTIVE_DATE}.
      </p>

      <h2>2. The service</h2>
      <p>
        Ask Mike provides business software tools, including BI, CRM, and Collections features,
        that authorized users access after signing in. Features available to a user depend on
        the customer’s tenant, licenses, and the access their administrator grants. We may
        update, add, or remove features as the product evolves.
      </p>
      <p>
        We do not guarantee uninterrupted availability. Planned maintenance, third-party
        outages, and issues in customer-connected data sources can affect the service.
      </p>

      <h2>3. Accounts and access</h2>
      <ul>
        <li>
          Access is limited to users the customer authorizes. Each user must keep credentials
          confidential and notify us of suspected unauthorized use.
        </li>
        <li>
          Administrators are responsible for granting and revoking tenant, product, and tab
          access.
        </li>
        <li>
          We may suspend an account that we reasonably believe is compromised, inactive in
          violation of these Terms (once finalized), or used in a way that risks the service
          or other customers.
        </li>
      </ul>

      <h2>4. Customer data</h2>
      <p>
        Customer retains its rights in the business data it connects to or stores in the
        service. We process that data to provide the product. The customer is responsible for
        having the rights and notices needed to provide that data to us and for deciding which
        users may see it.
      </p>
      <p>
        This draft does not create a data-processing addendum, business-associate agreement, or
        similar exhibit. Counsel should attach any required data terms separately.
      </p>

      <h2>5. Acceptable use</h2>
      <p>You agree not to, and not to allow others to:</p>
      <ul>
        <li>Access the service without authorization or share login credentials.</li>
        <li>Probe, scan, or disrupt the service, other tenants, or underlying infrastructure.</li>
        <li>Use the service to violate law or to store or transmit unlawful content.</li>
        <li>
          Reverse engineer the product except to the limited extent applicable law allows.
        </li>
        <li>
          Resell, sublicense, or provide the service to third parties except as the customer’s
          written agreement (once finalized) expressly allows.
        </li>
      </ul>

      <h2>6. Intellectual property</h2>
      <p>
        {LEGAL_BRAND_NAME}, {LEGAL_PRODUCT_NAME}, related marks, and the software are owned by
        us or our licensors. These Terms grant a limited, non-exclusive right to use the
        service during the customer’s authorized subscription. No other license is granted.
        Feedback you send may be used to improve the product without obligation to you.
      </p>

      <h2>7. Third-party services and customer systems</h2>
      <p>
        The product may connect to customer warehouses, email, or other systems the customer
        enables. Those systems remain governed by their own terms. We are not responsible for
        third-party or customer-system failures, or for the accuracy of data the customer
        supplies.
      </p>

      <h2>8. Disclaimers</h2>
      <p>
        TO THE MAXIMUM EXTENT PERMITTED BY LAW, THE SERVICE IS PROVIDED “AS IS” AND “AS
        AVAILABLE.” WE DISCLAIM IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
        PURPOSE, AND NON-INFRINGEMENT. We do not warrant that outputs, dashboards, or
        recommendations are error-free or that they replace the customer’s own professional
        judgment. This draft does not claim any certification or regulated-industry
        attestation.
      </p>

      <h2>9. Limitation of liability</h2>
      <p>
        Counsel should replace this section with the negotiated cap, excluded damages, and any
        exceptions. Until then, this placeholder states only that liability terms are TBD and
        that neither party should rely on this draft to allocate risk.
      </p>

      <h2>10. Indemnity</h2>
      <p>
        Counsel should specify any mutual or one-way indemnity (for example, customer
        responsibility for data it provides, or our responsibility for IP claims about the
        unmodified service). This draft does not create an indemnity obligation.
      </p>

      <h2>11. Term and termination</h2>
      <p>
        Access continues for the period the customer is authorized. Either party may end
        access as the final agreement provides. Upon termination, the customer’s obligation to
        pay any outstanding fees (if applicable) and our obligation to make customer data
        available for export should be described by counsel.
      </p>

      <h2>12. Governing law</h2>
      <p>
        Governing law, venue, and dispute process are TBD. Counsel should insert the chosen
        jurisdiction before these Terms are treated as final.
      </p>

      <h2>13. Changes</h2>
      <p>
        We may post updated Terms at this URL. Counsel should describe when changes take
        effect and how customers are notified. The effective date will replace{" "}
        {LEGAL_EFFECTIVE_DATE} when a reviewed version is published.
      </p>

      <h2>14. Contact</h2>
      <p>
        {LEGAL_BRAND_NAME} / {LEGAL_PRODUCT_NAME}, {LEGAL_COMPANY_LINE}.
        Email: <a href={"mailto:" + LEGAL_CONTACT_EMAIL}>{LEGAL_CONTACT_EMAIL}</a>.
        Public site: {LEGAL_PUBLIC_SITE}. Effective date: {LEGAL_EFFECTIVE_DATE}.
      </p>
    </LegalDocument>
  );
}
