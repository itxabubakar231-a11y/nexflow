# Emerald visual audit

## Phase 2 baseline

Scope covers the 11 workspace routes and four authentication modes. Before and after images use the same local backend without credentials. The populated dashboard pair uses the isolated Phase 1 fixture. The previous Phase 2 archive contains the historical 20-pair comparison. The current archive contains fresh captures and the approved reference.

## Patterns removed or refined

| Earlier pattern | Phase 2 change | Function retained |
|---|---|---|
| Sparkle marks on unrelated features | Removed sparkle icons across the app. Use a conversation icon for chat and contextual icons for leads, templates and insights | Access to Copilot, prompts and source links |
| Repeated welcome descriptions and feature slogans | Use the date in the app, explicit sample labeling in the preview and short page-specific text | Founder greeting, account identity and honest service states |
| Decorative backgrounds and glow | Flat forest navigation, ivory workspace and dark emerald plot. Removed luminous dot halos and chart droplines | Revenue area, axes, series, comparison and hover values |
| Tiny duplicate revenue chart | Removed the secondary sparkline. Use the full financial plot and inline month comparison | Values, direction, detail dialog and financial history |
| Heavy heading weights | Reduced large weights, tightened heading spacing and kept money tabular | Four primary figures remain visually prominent |
| Pills for every comparison and priority | Use inline labels with explicit words and consistent alignment | Positive, overdue and at-risk meaning remains readable without color |
| Six nested action cards | A shared two-row grid with icon, short label and focus feedback | All permission-aware shortcuts and original creation forms |
| Repeated icon discs and timeline dots | Simplified activity list, KPI icons and pulse rows | Event times, detail links, alert severity and score |
| A summary that looked like a user message | Collapsible dashboard summary followed by source links and separated question rows | Distinct chat replies, evidence, retry, draft and composer |
| Duplicate section headings, arbitrary blue controls and hover shadows on static KPIs | One h1 per route, shared Tailwind aliases and static data surfaces | Filters, tabs, charts and edit controls remain |
| Failed fetches that implied empty records or zero deals | Separate unavailable copy from true emptiness and suppress unreturned stage totals | Retry and legitimate zero states |
| Authentication feature cards and stacked badges | Unboxed form beside a single purpose-drawn SVG with a two-line headline | Email login, signup, optional workspace and invite, confirmation, reset and password visibility |
| Decorative motion and layout shifts | One entrance and one finite path trace, stable navigation rows, short drawer dismissal and reduced-motion handling | Busy states, focus feedback and user-initiated transitions |

## Review limits

Chromium checks cover major layout, keyboard and service states. The comparison does not show every modal or every populated business record. No live database, credentials, email delivery or model inference were available. The original design image is supplied separately for reference. All review screenshots come from the rendered application or the labeled preview.

## Phase 3 inspection

Pulse replaces repeated summary cards and separate full alert cards with one breakdown, a dense queue and a single inspector. Gauge ticks are positional. Severity uses text and color. Selection is an accent edge, and the explanation stays collapsed until requested. The chat surface uses labeled turns, no decorative sparkle, no artificial token animation and a separate area for the linked record. Mobile source inspection uses a native dialog. The command bar, rail, financial chart and auth SVG retain their approved composition.

During testing, nested Escape events closed two dialogs and lost focus. The shared dialog now closes in layout cleanup and isolates nested cancellation. Browser checks cover keyboard return. Matched screenshots cover the dashboard, sign-in and sign-up. See [QA](QA_REPORT.md).

## Phase 4 inspection

`Review/Captures/Nexus-Customer.png`, `Nexus-Desktop.png` and `Nexus-Payments.png` show the example at 1540 × 1000. `Nexus-Tablet.png` uses an 820 × 1180 viewport. `Nexus-Mobile.png` uses a touch-enabled 390 × 844 viewport with a full-page capture for the lower inspector. All are unedited Chromium screenshots from the labeled standalone case. The phone is emulated. The video is an automated browser recording with a pointer and timed captions.

The layout check measures bounding boxes for clipping and overlap at 320, 360, 390, 430, 768, 820, 1024, 1280, 1440 and 1672 px. The selected invoice has two highlighted connections before payment expansion. The scoped navigation entry remains hidden when setup is incomplete. Six newly generated login, signup and dashboard PNGs matched the Phase 3 files exactly. See [Phase 4 test output](PHASE4_RESULTS.txt).

## Phase 5 · 15 December 2026

Reviewed the rule map, selected condition inspector, history, comparison, execution report and phone layout. `Review/Captures/Studio-Desktop.png` uses a 1540 × 1080 browser viewport. `Studio-Mobile.png` is the full page from a 390 × 844 touch viewport. Tablet, condition and run views are included. The footage uses the authenticated shell with a local sample identity. The offline preview has its own sample label.

Checks covered the map and connections across widths from 320 to 1672 px. The dashboard and auth captures and mobile Nexus matched previous PNGs exactly. The older Nexus desktop PNG showed small raster differences. Directly rendering the old and new standalone builds under matched reduced-motion settings gave identical PNGs. See the [QA report](QA_REPORT.md) for test boundaries.
