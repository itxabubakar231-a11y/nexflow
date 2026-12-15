# Motion and accessibility

Use movement to explain a state change. Keep amount, status and alert text stable.

| Interaction | Implementation | Timing |
|---|---|---|
| Hover, press and current navigation | CSS color, small press scale, active fade | 155–220 ms |
| Sidebar and desktop rail space | CSS width, padding and grid transitions | 220 ms |
| Copilot entry and exit | Motion for React, AnimatePresence, opacity and 12 px horizontal travel | 200 ms |
| Modal and drawer entry | Native dialog, backdrop fade and CSS translation | 155–220 ms |
| Brief expansion and details | Short vertical entrance | 220 ms |
| Revenue plot and health arc | Recharts reveal and SVG stroke animation | 280 ms and 270 ms |
| Loading placeholders | Muted background sweep during pending requests | 1.35 s per cycle |

The default easing is cubic-bezier(0.2, 0.75, 0.25, 1). Ordinary dialogs return keyboard control on dismissal. The mobile Copilot uses a 160 ms exit with 32 px horizontal travel before removal. The sidebar collapse preference is local to the browser. The dashboard offers no animated counters or fabricated intermediate values.

The reduced-motion media rule suppresses CSS animation, transitions and smooth scrolling. Motion uses zero duration in that mode. The revenue chart disables its reveal, and the dedicated Copilot scrolls instantly. The dialog handles native focus containment and Escape. Search accepts Ctrl/Cmd + K and closes on the first Escape, including when a query is present.

After changing motion, rerun the browser checks. Check drawer focus with Tab and Shift+Tab, return to the trigger after dismissal and verify that controls do not move out of reach when the viewport shrinks. The Phase 2 suite covers keyboard search, focus visibility and reduced motion in Chromium. It does not constitute a screen reader or accessibility certification.

## Authentication and navigation

- The wordmark enters once over 520 ms. Two SVG paths draw once over 1.2 seconds and remain still. The drawing does not loop while the form changes.
- Switching modes keys the form and runs a 240 ms opacity and 6 px entrance. The new heading gets programmatic focus. Focus and press feedback take 160 ms. The submit action displays operation-specific text while the provider responds.
- Module content uses the shared 220 ms entrance. Navigation selection keeps a fixed row height. Only pending operations use sustained indicators.
- The auth entrance, brand and trace require `prefers-reduced-motion: no-preference`. Shared CSS suppresses transitions and keyframes in reduced mode. The drawer skips the exit animation. Recheck the two browser suites when changing these behaviors.

## Phase 3 · Intelligence

The score and bar fills reveal once on mount. Pillar and list actions move a chevron by 3 px. Inspector, invoice and conversation entry use 190 ms opacity and 4 px translation. Evidence details use 160 ms, and the invoice drawer uses the existing 180 ms entrance. Native dialogs handle keyboard focus and Escape. Only a request in progress runs the loading indicator. A reply renders after the server returns. Stop aborts the browser request. Follow-up navigation honors reduced motion, and the global media query disables CSS transitions and animations. Tests cover reduced motion, nested dialog closure and keyboard return.

## Phase 4 · Map and inspector

| Change | Behavior |
|---|---|
| Expand, page or filter | Record buttons enter over 270 ms. Retained positions, SVG paths and connection endpoints transition together over 330 ms. The neighborhood refits on membership changes. |
| Inspect a different record | The highlight changes over 200 ms. Inspector content enters over 220 ms. Hover can preview related edges without replacing the selected record. |
| Zoom, fit and keyboard navigation | A single transform transitions over 260 ms. Dragging bypasses the transition. Pointer capture ends on release or cancellation. |
| Toggle inspector | Opacity changes over 180 ms, position over 220 ms and layout over 260 ms. Hidden controls are inert. Closing restores keyboard focus to the toolbar. |

Transitions can be interrupted by subsequent input. Browsers without SVG path interpolation still receive the final geometry. The shared reduced-motion rule disables animations and transitions. Programmatic jumps use instant scrolling when requested. The phone test verifies computed styles and the details shortcut.

## Phase 5 · Workflow Studio

The local CSS reuses the Emerald easing curve. Node arrival takes 280 ms, connector emphasis 200 ms and the inspector, notices, outcome and result transitions approximately 180–230 ms. The active branch follows node selection. ResizeObserver aligns connections with first steps after layout changes. Status text is independent of movement. Keyboard activation uses button semantics. Shared dialogs handle dismissal and focus.

Use `prefers-reduced-motion: reduce` to remove animation and transitions. The offline suite checks computed styles for nodes, inspector, branch and latest result at 390 and 320 px. The signed test flow also uses reduced motion. No continuously moving decoration was added.
