# Emerald design system

The target is the approved 1672 × 941 dashboard. The reference places a 262 px dark sidebar next to a 67 px command bar, a central workspace and a right rail roughly 330 px wide. At that size the implementation uses a 262 px sidebar, a 67 px bar and a 329 px rail. Other widths reflow. Typography, identity, chart interpolation, available data and labels differ from the reference.

## Tokens and surfaces

The shared tokens live in `frontend/src/styles/emerald.css`. Dashboard-specific rules live in `frontend/src/styles/dashboard.css`. Tailwind remains available throughout the app. The legacy palette continues to support older module interiors.

| Role | Token | Value |
|---|---|---|
| Forest and navigation | --forest, --forest-ink | #0B241D, #091D19 |
| Primary and hover | --emerald, --hover | #095432, #0B6B41 |
| Workspace and card | --canvas, --surface | #F8F9F5, #FFFFFF |
| Text and muted text | --ink, --muted | #101714, #55645D |
| Border and keyboard ring | --line, --focus | #E2E7E3, #118456 |
| Positive highlight, text and tint | --positive, --success, --mint | #39C95E, #0B6C30, #EAF8ED |
| Attention text and tint | --amber, --gold | #825D0A, #FFF4CB |
| Risk text and tint | --danger, --rose | #B02329, #FFEBEB |

Geist Variable handles the interface with tabular money values. Most labels use 460–560 and major headings and figures use 570–590. Cards use a 0.625 rem radius with a single rule and restrained shadow. Keep static KPIs still. Reserve color for status, focus and actions. The revenue panel uses #0C3428 with a data-bound emerald area fill. Expenses use a separate warm line.

## Layout rules

| Available size | Layout |
|---|---|
| At least 1200 px | Copilot occupies a sticky right column by default and can be closed. The main grid expands into its space. |
| Below 1200 px | Ask AI Copilot opens a modal drawer. |
| Below 1024 px | The hamburger opens the navigation drawer. |
| Up to 650 px | Search is icon-driven and the profile collapses to initials. |
| Center up to 54 rem | Metrics become two columns. The chart and Pulse stack, with activity across the lower row. |
| Center up to 37 rem | The lower panels stack. Buttons wrap and Pulse uses compact labels. |

The 1200 px media query in DashboardPage.tsx and the CSS media rules must agree. CSS container rules use the actual free center width. At 1280 px, desktop navigation and the Copilot rail can remain visible together. Long labels wrap, and scrolling preserves access to controls.

## Meaning of the dashboard

- Revenue is collected cash this month. The main plot carries the historical series. The comparison is shown only when supplied. Expenses and comparison views use the same dated series and currency.
- Active deals show active opportunity count and pipeline value. Open projects use the dashboard open count, with in-progress projects as a subset. Pending tasks show the overdue count. These three fields have no dashboard history. Their badges are counts or amounts.
- Selecting any KPI opens the complete secondary metrics. Unavailable values display a dash. A confirmed zero remains zero.
- The health ring uses score divided by maximum. Financial Health, Project Delivery, Task Execution and Pipeline & CRM come from Pulse. The information button reveals reported factors. The brief uses backend health text.
- Alert rows open details. The alert payload has no universal completion action. Original module pages retain the actual editing workflows.
- The six shortcuts use the four existing creation flows, Automation and Analytics. Automation requires an explicit choice inside its module. Documents remains disabled.
- The assistant starts with a local dashboard summary. Only server replies have evidence chips. A new user sees their actual profile name or a time-based greeting without a name.

## Authentication

At widths above 850 px use equal story and form columns. The left side is #082C22 with the Phase 1 wordmark, a two-line Newsreader headline and a custom isometric SVG. The drawing uses a shared 2:1 grid with ribbed surfaces and connected paths. Keep the artwork out of the accessibility tree. Use #FCFCF8 on the right, a 400 px maximum form width, 46–50 px fields, visible labels, inline errors and a distinct keyboard ring. At 850 px or below the story becomes a compact top band. Long signup forms scroll normally. Never add unimplemented providers, reviews or simulated success.

The original approved reference in `Review/Approved-Emerald.webp` anchors dashboard composition. New sign-in and signup captures describe the implementation for review. They do not imply owner approval of a new phase.

## Phase 3 · Operational intelligence

- `styles/intelligence.css` scopes the Pulse and Copilot layouts. Reuse the shared surface, line, text, motion and action tokens. Panels have one boundary. Severity uses compact text and a dot, with alert status alongside. One dark score field anchors the summary. Use tabular figures and a dash for unavailable scores.
- Keep score factors accessible from each area. Severity segments summarize counts. The adjacent labeled buttons filter the queue. Keep the selected row and inspector together. At 940 px and below use an alert dialog and a Source button for linked conversations. At 680 px and below stack the score, pillars and counts.
- Copilot turns use speaker, time, body, expandable evidence and Copy. Tables scroll within the answer. Keep a Pulse snapshot distinct from refreshed invoice facts and from response summaries. No decorative gradients, typing simulation, unsupported actions or generated charts.
- Preserve the approved Phase 2 auth pages and dashboard. Review against `Review/Approved-Emerald.webp` and `Review/Captures`. The sample is identified above the workspace and in mobile dialogs. See [motion rules](ANIMATION_SYSTEM.md).

## Phase 4 · Business Nexus

Keep the standard Emerald sidebar, command bar, Geist typography and action styles. Use a single canvas with a shared toolbar. A light dotted grid on `#FAFBF6` anchors the diagram. The focus record uses `#0C4936`. White neighbors carry a type icon, a title and a short fact. A restrained green outline marks selection independently of the center. Active paths use `#108151`. Secondary links stay visible in muted green-gray. Avoid particle effects and ambient motion.

| Record | Accent | Inspector emphasis |
|---|---|---|
| Customer | `#176444` | Contact and linked issues |
| Deal | `#805714` | Estimated value, status and close date |
| Project | `#375E99` | Progress, budget and deadline |
| Task | `#6E508F` | Priority and due date |
| Invoice | `#126966` | Balance, paid and total, status, due date and payment history |
| Payment | `#216D3B` | Amount, method, date, reference and parent invoice |

An issue uses text and a warning glyph. Preserve the distinction between contractual payment status and an overdue flag. Count only visible records and edges on the map. The inspector lists direct, filtered connections across pages. Show explicit setup, blocked, empty, partial, retry and no-match states.

The inspector narrows at a 910 px board width and moves underneath at 790 px. Use compact record geometry under 570 px map width. On touch devices keep ordinary page scrolling until Pan is selected. The Details button reaches the lower inspector. The keyboard-accessible list and search cover loaded records beyond the current six-neighbor page. See [motion](ANIMATION_SYSTEM.md) and [captures](VISUAL_AUDIT.md).

## Phase 5 · Workflow Studio

Use the existing field, dialog, typography and button styles. Keep one continuous workspace with the rule selector above the diagram, inspector to the right, approval and counters beneath, and filterable execution rows below. Use the whole rule name in the picker. The mobile experience uses natural page scrolling.

The green event starts the reading order. The condition shows group logic and count. A solid Then branch and a dashed Else branch lead to ordered steps. An empty path ends with a skip label. Focus, selected state, arrowheads, text and accessible buttons supplement color. The inspector shows configuration and eligible recorded inputs. The run report owns actual execution state.

At a studio width of 960 px the inspector moves below the map. A map width of 695 px changes direction to a vertical path. History and controls compact at 660 px. See `styles/studio.css` and the actual `Studio-*.png` captures. Preserve legibility down to 320 px.
