# DRAFT FOR COUNSEL REVIEW — NOT LEGAL ADVICE — NOT EXECUTED

**Document:** AI Data Processing — One-Pager (customer / counsel explainer)  
**Product:** AskMike.AI (askmike.tools) — Ask Mike  
**Company:** AskMike.AI, an MCubed company | Contact: mike@nipseytech.com  
**Status:** Operational summary for counsel review — **not a warranty schedule** unless expressly incorporated into an Order Form after verification

---

## 1. Purpose

This one-pager explains, in plain language, how Ask Mike handles data when AI-assist features are used. It is for counsel and enterprise security reviewers. It does **not** create contractual commitments beyond the MSA/DPA unless counsel incorporates verified statements into executed contracts.

---

## 2. What can go to the model (OpenAI API — assumed)

When an Authorized User uses AI Features, the following **may** be sent to the model provider (currently assumed **OpenAI API**; confirm in SUBPROCESSORS.md):

- User **prompts** and instructions  
- **Selected context** the product attaches (e.g., CRM fields, notes, collection status snippets, analytics summaries — as designed by the feature)  
- Conversation / thread turns needed for the feature to work  
- System / developer instructions defined by Ask Mike to shape behavior  

**Customer / Admin control:** Limit what users paste into prompts; use product scoping where available; avoid special-category or unnecessary personal data in free-text fields.

**Stack reminder:** App infrastructure is **Vercel + Neon Postgres**; model inference is via **OpenAI API** (assumed). Do not conflate “data in Neon” with “data sent to OpenAI.”

---

## 3. What stays in the application database (Neon)

Typically retained in Ask Mike’s application database (multi-tenant Postgres), subject to product design and retention settings:

- Account, tenant, and user records  
- CRM / collections / analytics **business records** Customer stores in the app  
- **Saved prompts**, AI conversation history, or “assist” artifacts the product persists for the user/tenant (**confirm product behavior with engineering**)  
- Configuration, roles, audit metadata as implemented  
- Operational logs retained by Ask Mike (see Section 5)

These records are **not** automatically the same as what OpenAI retains under its API policies.

---

## 4. No-training default for OpenAI API (vendor policy — not an MCubed warranty)

**Stated as vendor policy awareness, not as a Provider warranty:**

- OpenAI’s **API** data-usage policies have historically provided that, **by default**, data sent via the API is **not used to train** OpenAI models for the broader public training sets, subject to OpenAI’s then-current terms and any enterprise agreements.  
- Policies change. **Always verify** the then-current OpenAI API documentation / DPA / enterprise agreement applicable to the Ask Mike organization account.  
- **AskMike.AI / MCubed does not independently warrant** OpenAI’s training practices. Any contractual “no training” commitment to Customer must be: (1) verified against the live OpenAI org/account terms, then (2) expressly written into an Order Form or Schedule by counsel.

**Do not claim Zero Data Retention (ZDR) or Modified Abuse Monitoring (MAM)** in customer-facing contracts until org settings are confirmed (see OPENAI-MAM-CHECKLIST.md).

---

## 5. Abuse monitoring / logging: default vs. MAM goal

| Topic | Current drafting posture |
|-------|---------------------------|
| **OpenAI default** | API providers commonly retain limited data for **abuse monitoring / trust & safety** for a period defined by the vendor, unless an enterprise configuration (e.g., **Modified Abuse Monitoring / MAM**, Zero Data Retention, or successor programs) applies. |
| **Ask Mike goal** | Pursue enterprise configurations (MAM / ZDR or successor) **if/when** eligible and enabled on the Provider OpenAI org — **TBD pending Mike confirmation**. |
| **Until confirmed** | Customer materials should describe **abuse-log default** as the conservative assumption and mark MAM/ZDR as **aspirational / checklist items**, not live commitments. |

Internal checklist stub: **OPENAI-MAM-CHECKLIST.md**.

---

## 6. Retention inside Ask Mike

**Illustrative (confirm with product/engineering before locking contract language):**

- **Saved prompts / AI threads:** retained for the life of the tenant account or until user/admin deletes, subject to backup cycles and legal holds  
- **Business CRM/collections data:** retained per Customer’s use and account lifecycle; export/delete per DPA on termination  
- **Provider operational / security logs:** retained for a limited period for security, debugging, and abuse prevention (**period TBD** — e.g., 30–90 days typical; set numerically after engineering input)  
- **Backups:** rolling retention per infrastructure provider (Neon/Vercel-related) — **confirm**

Counsel should replace TBD periods with measured product facts before execution.

---

## 7. What we do NOT claim

AskMike.AI / MCubed **does not claim** in this one-pager (and customer drafts should not claim unless verified and counsel-approved):

1. **SOC 2, ISO 27001, HIPAA, FedRAMP, PCI DSS**, or similar certifications (none claimed; see certifications-roadmap.md)  
2. **Zero Data Retention** or **Modified Abuse Monitoring** as currently enabled  
3. That **no** Customer Data ever leaves the Ask Mike database when AI Features are used  
4. That AI outputs are accurate, unique, non-infringing, or suitable for automated credit/collections decisions without human review  
5. That OpenAI (or any model vendor) policies are **Provider warranties**  
6. EU/UK transfer mechanisms or Data Privacy Framework membership beyond what counsel attaches in the DPA  
7. That the product is designed for special-category health data, children’s data, or similar regulated sets without a further addendum  

---

## 8. Practical guidance for Customer counsel

- Treat AI Features as **optional processing** that expands Subprocessor reach to the model vendor.  
- Require users to minimize personal data in prompts.  
- Align Customer’s own notices to end customers if collections/CRM personal data may be included in AI context.  
- Request updated Subprocessor list and (when available) confirmation of OpenAI enterprise settings from **mike@nipseytech.com**.

---

*One page intended; expand only with verified engineering facts. End of draft.*
