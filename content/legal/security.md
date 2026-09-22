# DRAFT FOR COUNSEL REVIEW — NOT LEGAL ADVICE — NOT EXECUTED

**Document:** Vendor Security Questionnaire Pack (common Q&A)  
**Product:** AskMike.AI (askmike.tools) — multi-tenant B2B analytics / CRM / collections with AI assist  
**Company:** AskMike.AI, an MCubed company  
**Security / incident contact:** mike@nipseytech.com  
**Stack (stated):** Vercel + Neon Postgres + OpenAI API (assumed for AI Features)  
**Status:** Draft answers for counsel and engineering validation — **no fake certifications**

---

## How to use

Copy/adapt responses into customer security questionnaires. Replace **[TBD]** after engineering confirmation. Do not assert SOC 2 / ISO / pen-test completion unless evidence exists.

---

### 1. Company & product

| Q | Draft A |
|---|---------|
| Legal / trading name | AskMike.AI, an MCubed company |
| Product URL | askmike.tools |
| Primary contact | mike@nipseytech.com |
| Product type | Multi-tenant B2B SaaS (analytics, CRM, collections, AI assist) |
| Hosting model | Cloud SaaS (Provider-hosted); no Customer-managed on-prem appliance |

---

### 2. Encryption

| Q | Draft A |
|---|---------|
| Data in transit | TLS for HTTPS access to the Services (as terminated/managed by hosting/CDN edge — Vercel). |
| Data at rest | Application data stored in **Neon Postgres**; encryption at rest relies on Neon’s platform capabilities — **[confirm Neon project settings / region]**. Other assets (e.g., object storage, if any) — **[TBD if used]**. |
| Key management | Managed by infrastructure Subprocessors unless Customer-managed keys offered — **Customer-managed keys: not claimed / TBD**. |
| Secrets | Application secrets/env vars managed via hosting platform practices — **[confirm Vercel env / secret handling; no secrets in client code]**. |

---

### 3. Access control & authentication

| Q | Draft A |
|---|---------|
| User authentication | **[TBD — email/password, magic link, SSO/SAML, OAuth provider]** — mark auth vendor in SUBPROCESSORS.md when known. |
| MFA | **[TBD — available / required for admins / not yet]** |
| Role-based access | Product supports tenant-scoped roles/permissions as implemented — **[describe roles: admin, user, etc. after product confirm]**. |
| Privileged Provider access | Limited to personnel with need-to-know for support, operations, and security; access logged where tooling permits — **[expand after access-runbook exists]**. |
| Customer admin controls | Customer admins manage Authorized Users within their tenant — **[confirm invite/offboarding flows]**. |

---

### 4. Tenant isolation

| Q | Draft A |
|---|---------|
| Isolation model | **Logical multi-tenant isolation** in a shared application and shared database platform (Neon), with tenant scoping enforced in application queries/authorization — **[engineering: confirm tenant_id enforcement patterns, testing]**. |
| Cross-tenant access | Not permitted by design; treated as a critical defect if discovered. |
| Dedicated instance / VPC | Not generally offered unless separately contracted — **[TBD commercial]**. |

---

### 5. Application security & SDLC

| Q | Draft A |
|---|---------|
| Secure development | Reasonable secure coding practices for company stage; dependency updates — **[formalize]**. |
| Code review | **[TBD — PR review required Y/N]** |
| Dependency scanning | **[TBD]** |
| Vulnerability management | Critical issues prioritized; contact mike@nipseytech.com for coordinated disclosure. |
| Pen test | **Status: UNKNOWN / not claimed.** No customer-facing claim of recent independent penetration test unless a report exists and counsel approves sharing under NDA. |
| Bug bounty | **Not claimed / TBD**. |

---

### 6. Infrastructure & subprocessors

| Q | Draft A |
|---|---------|
| Primary hosting | **Vercel** (application hosting / edge) |
| Primary database | **Neon** (Postgres) |
| AI inference | **OpenAI** API (assumed) for AI Features |
| Email / auth | **TBD** — see SUBPROCESSORS.md |
| Subprocessor list | Published/maintained in SUBPROCESSORS.md; changes per DPA notice process |
| Data residency | Default processing may occur in the **United States** and Subprocessor regions — **[confirm Neon/Vercel regions used]** |

---

### 7. Backups & availability

| Q | Draft A |
|---|---------|
| Backups | Database backups per **Neon** backup/PITR capabilities as configured — **[confirm retention window]**. |
| Restore testing | **[TBD — frequency]** |
| RPO / RTO | **Not formally published / TBD** — do not invent numbers. |
| High availability | Relies on Subprocessor platform HA — **[no custom multi-region claim unless true]** |
| Status page | **[TBD URL if any]** |

---

### 8. Logging, monitoring & audit

| Q | Draft A |
|---|---------|
| Application / access logs | Security- and operations-relevant logging as implemented — **[tools TBD]**. |
| Admin / support access logging | **[TBD]** |
| Log retention | **[TBD — e.g., 30–90 days]** |
| Customer-accessible audit log | **[TBD — available in-product Y/N]** |
| SIEM | **Not claimed unless deployed**. |

---

### 9. Incident response

| Q | Draft A |
|---|---------|
| IR contact | **mike@nipseytech.com** |
| Process | Provider investigates suspected Security Incidents, contains, remediates, and notifies affected Customers per DPA (target notice without undue delay / within **[72 hours]** where feasible). |
| Customer notification | Via account admin email and/or mike@nipseytech.com coordination |
| Tabletop / IR plan | **[TBD — informal vs. documented plan]** |
| Breach history | Answer truthfully per counsel; do not invent. Default draft: “No reportable Security Incidents involving Customer Personal Data to disclose as of draft date — **confirm before sending**.” |

---

### 10. Employees, contractors & training

| Q | Draft A |
|---|---------|
| Background checks | **[TBD — performed Y/N / jurisdiction limits]** |
| Confidentiality | Personnel with access bound by confidentiality obligations (employment/contractor agreements). |
| Security awareness training | **[TBD — frequency]** |
| Device / endpoint | Reasonable device security for personnel with production access — **[formal MDM not claimed / TBD]** |
| Least privilege | Production access limited by role; offboarding includes access revocation — **[confirm checklist]** |

---

### 11. Privacy & AI

| Q | Draft A |
|---|---------|
| Roles | Customer typically controller/business; Provider processor/service provider for Customer Data in the Services (see DPA). |
| Training of foundation models by Provider | Ask Mike does **not** claim to train foundation models on Customer Data. Third-party **OpenAI API** training/retention governed by OpenAI’s then-current API policies and org settings — **see AI-data-processing-one-pager.md; no ZDR/MAM claim until verified**. |
| Data subject requests | Customer handles end-user requests; Provider assists per DPA. |
| Subprocessor AI data flow | Prompts/context may leave the app DB to OpenAI when AI Features are used. |

---

### 12. Compliance & certifications

| Q | Draft A |
|---|---------|
| SOC 2 | **None claimed.** Roadmap only — see certifications-roadmap.md |
| ISO 27001 | **None claimed.** Roadmap only |
| HIPAA / BAA | **Not claimed** unless separately executed — default product not marketed as HIPAA |
| PCI DSS | **Not claimed** (do not store cardholder data unless product explicitly supports and is assessed) |
| GDPR readiness | DPA + Subprocessor/transfers draft available for counsel; no certification implied |

---

### 13. Insurance

| Q | Draft A |
|---|---------|
| Cyber / E&O insurance | **[TBD — carriers, limits; provide COI under NDA when available]** |

---

### 14. Customer responsibilities (for questionnaires that ask)

Customer should: manage user access; use strong authentication; avoid submitting unnecessary sensitive data to AI prompts; configure integrations lawfully; export data before account closure if desired; report suspected account compromise to mike@nipseytech.com promptly.

---

## Revision log

| Date | Author | Notes |
|------|--------|-------|
| Draft pack creation | Ask Mike counsel pack | Initial draft — engineering/counsel validation required |

*End of security questionnaire pack draft.*
