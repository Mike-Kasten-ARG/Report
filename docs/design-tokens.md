# Design tokens (Ask Mike BI chrome)

Shared with the P0 loading / format / predict polish PR. Import tokens from
`app/lib/theme/hierarchy.ts` and chrome shells from `app/components/chrome`.
Do not fork names. The live gallery is master-only `/admin/design` — not
customer Workspace Themes.

## Hierarchy CSS variables

| Token | Role |
| --- | --- |
| `--kpi-primary` | Largest number, strongest ink |
| `--kpi-secondary` | Supporting metrics |
| `--alert-critical` | Reserved red for real exceptions only |
| `--forecast` | Calmer dashed accent — not an alarm |
| `--commentary` | Narrative / muted body |
| `--drill` | Link / chevron affordance |

Applied on Morning Brief, BI Home, and Invoice Overview.

## Icon family

One lucide-style SVG set in `app/components/icons/Icon.tsx`.
Stroke 2, `currentColor`, sizes **16 / 20 / 24** only.
Quiet square wells are for nav / KPI tiles only.
Chrome, KPIs, alerts, and cards must not use emoji.

## Logo slots (Web Designer drop-in)

Replace the file, keep the path. `BrandMark` variants: `full` | `sidebar` | `favicon` | `mono`.

| Slot | Path | Notes |
| --- | --- | --- |
| Full mark | `/brand/full.svg` | Suite wordmark is **Ask Mike AI Suite**. Login compact lockup stays **AskMike.AI** (#261). Glossy `/ask-mike-bi-logo.png` is not served on chrome (CRM / Collections / Themes / home / login). |
| Sidebar | `/brand/sidebar.svg` | **Required.** Monochrome / single-ink, even padding. No ice plate, no glow banner. |
| Favicon | `/brand/favicon.svg` | Simplified mark for ≤32px. Less glow than the current 3D PNG. |
| Mono | `/brand/mono.svg` | Single-ink fill for inverted / print chrome. |

Current sidebar / favicon / mono / full files are **clean placeholders** with
baked light fill/stroke so `<img>` reads on dark chrome (`currentColor` does
not inherit through `<img>`). Web Designer must drop final brand art. The
glossy 3D speech-bubble PNG remains on disk only — `BRAND_FULL_USES_RASTER`
is false.

Suite chrome (homepage wordmark + `/brand/full.svg`) is **Ask Mike AI Suite**.
The product switcher stays Ask Mike BI / CRM / Collections. Login h1 stays
**AskMike.AI**. Same sidebar mark and blue/cyan tokens as the #261 gate.

## Product writing (BI home + chrome)

- Title Case for nav, page titles, and card titles. Sentence case for helper text and empty states.
- Always “Dashboard” in the UI. Never user-facing “Dash”.
- Dates: “Jan 2024”, “Mar 4, 2025”. Freshness is “As of {timestamp}”. Forecasts use “Last calculated {timestamp}”.
- Alert severity: Critical / Warning / Info only.
- Forecasts: “Forecast”, “Insufficient data”, “Confidence: High/Medium/Low” plus one-line reason. Kind labels: Rule / Trend / AI interpretation.
- Buttons: View, Export, Clear filters, Save, Archive, Continue editing.
- Helpers live in `app/lib/copy/format.ts`. CRM / Collections shells are out of scope.

## Chrome hooks for P0

```ts
import { CardShell, KpiCardSkeleton, KpiStripSkeleton, CardEmpty, CardError, CardLoading } from "../components/chrome";
```

Shells match finished card padding and kickers so progressive loading does not blank the layout.
