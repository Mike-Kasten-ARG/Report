# DRAFT FOR COUNSEL REVIEW — NOT LEGAL ADVICE — NOT EXECUTED

**Document:** Security Certifications Roadmap (honest template)  
**Product:** AskMike.AI (askmike.tools)  
**Company:** AskMike.AI, an MCubed company | Contact: mike@nipseytech.com  
**Status:** Planning template — **current state: no SOC 2 / ISO certifications claimed**

---

## Current state (must remain accurate in customer materials)

| Framework | Current claim |
|-----------|----------------|
| SOC 2 Type I | **Not obtained — do not claim** |
| SOC 2 Type II | **Not obtained — do not claim** |
| ISO/IEC 27001 | **Not obtained — do not claim** |
| Other (HIPAA attestation, PCI, FedRAMP, etc.) | **Not claimed** |

Any customer-facing statement that Ask Mike “is SOC 2 certified” or “ISO certified” is **false** until an independent report/certificate exists and counsel approves disclosure language (often under NDA for SOC reports).

---

## Why a roadmap (not a certificate)

Enterprise buyers often ask for SOC 2 / ISO. This document tracks an **aspirational program**. Timelines are **TBD** and must not be promised as contractual delivery dates unless leadership and budget are committed and counsel agrees.

---

## Recommended phased approach

### Phase 0 — Foundations (in progress / to start) — Timeline: **TBD**

- Inventory systems, data flows (Vercel, Neon, OpenAI, auth/email TBD)
- Written information security policy set (AUP, access control, incident response, vendor management, change management, encryption, logging)
- Asset inventory and owner assignment
- Centralize secrets management practices
- Security questionnaire pack kept current
- Incident contact confirmed: mike@nipseytech.com
- Subprocessor register live (SUBPROCESSORS.md)

**Exit criteria:** Policies approved; evidence folders started; critical access reviews done once.

---

### Phase 1 — SOC 2 Type I readiness — Timeline: **TBD**

- Select Trust Services Criteria (typically **Security**; consider Availability / Confidentiality as needed)
- Choose auditor / readiness partner (**TBD**)
- Implement control environment and collect **point-in-time** evidence
- Remediate gaps (MFA for privileged access, formal IR plan, vendor reviews, logging retention, backup restore test)

**Exit criteria:** Type I report issued (point-in-time design suitability).

**Customer language after Type I only:** “SOC 2 Type I report available under NDA” — **not** “SOC 2 certified” without nuance; counsel to approve wording.

---

### Phase 2 — SOC 2 Type II — Timeline: **TBD** (observation period typically 3–12 months after Type I controls operate)

- Operate controls consistently across observation window
- Continuous evidence collection
- Type II audit (operating effectiveness over period)

**Exit criteria:** Type II report issued.

---

### Phase 3 — ISO/IEC 27001 (optional / parallel later) — Timeline: **TBD**

- ISMS scope definition
- Risk assessment & Statement of Applicability
- Internal audit + management review
- Certification body audit (Stage 1 / Stage 2)

**Note:** ISO and SOC overlap but are not interchangeable; prioritize based on buyer demand and budget.

---

## Budget & ownership (placeholders)

| Item | Owner | Budget TBD |
|------|-------|------------|
| Program owner | Mike / designee — mike@nipseytech.com | |
| Readiness consultant | TBD | $ TBD |
| SOC auditor | TBD | $ TBD |
| Tools (ticketing evidence, MDM, SIEM-lite, etc.) | TBD | $ TBD |
| Engineering remediation time | TBD | |

---

## What sales / website may say **now**

**Allowed (if true):**  
- We take security seriously and use reputable infrastructure providers (Vercel, Neon, etc.).  
- We can complete security questionnaires.  
- We are **working toward** SOC 2 (roadmap available) — only if leadership agrees this wording is accurate.  
- DPA and Subprocessor list available in draft/executed form as applicable.

**Not allowed until true:**  
- “SOC 2 certified,” “ISO certified,” “audited annually,” “penetration tested,” “HIPAA compliant,” “ZDR enabled,” “MAM enabled,” unless verified and counsel-approved.

---

## Review cadence

Revisit this roadmap quarterly with Mike and counsel. Update “Current state” immediately when a report is issued or if the program is paused (so sales materials stay honest).

---

*End of certifications roadmap template.*
