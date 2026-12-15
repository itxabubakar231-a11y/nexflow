# NexFlow — Design System

## 1. Design Direction
NexFlow follows a **clean, modern enterprise aesthetic** built for clarity and calm decision-making. Even when displaying financial, operational, or AI data, the interface must remain understandable to founders and team members **without prior business or accounting experience**.

### Core UX Principles
- **Plain Language First**: Prefer clear terms like *"Money Coming In"*, *"Monthly Spending"*, or *"Months of Cash Left"* alongside or instead of dense jargon (*EBITDA*, *Burn Multiple*, *ARR*). Add short helper tooltips when a business term is used.
- **Progressive Disclosure**: Show the essential answer or status first; place advanced filters and raw tables one click deeper.
- **High Scannability**: Generous whitespace, clear card hierarchy, subtle borders, and purposeful color accents rather than cluttered dashboards.
- **Actionable Empty States**: Every empty view should explain in one sentence what the section does and offer one clear primary action.

## 2. Official Color Palette

| Role | Color Name | Hex Code | Usage |
|------|------------|----------|-------|
| Primary Dark / Navigation | **Deep Navy** | `#101C35` | Sidebar/header backgrounds, primary dark text, high-contrast surfaces |
| Primary Action / Brand | **Electric Blue** | `#2563EB` | Primary buttons, active navigation indicators, key links, focus rings |
| Accent / Live Data | **Cyan** | `#22C7D6` | Positive momentum highlights, live pulse indicators, secondary chart series |
| App Canvas / Surface | **Soft White** | `#F5F7FB` | Main application background behind crisp white (`#FFFFFF`) cards |
| Secondary Text / Borders | **Muted Grey** | `#8B91A8` | Helper labels, table headers, muted icons, inactive states |
| AI / Intelligence Accent | **Soft Violet** | `#7C6CF2` | Copilot highlights, AI-generated insights, smart automation badges |

### Semantic Supporting Colors (Standard Usage)
- **Success**: Clean emerald green for completed tasks, won deals, and healthy runway.
- **Warning**: Warm amber for upcoming due dates or attention-needed metrics.
- **Danger**: Clear crimson for overdue items, failed automations, or critical cash alerts.

## 3. Typography & Layout Rules
- **Font Family**: Clean sans-serif stack (`Inter`, system-ui, `-apple-system`, sans-serif) with tabular numerals (`tabular-nums`) for financial and metric values.
- **Cards & Surfaces**: White (`#FFFFFF`) cards on Soft White (`#F5F7FB`) canvas, subtle `1px` borders, consistent rounded corners (`rounded-xl` / `12px`), and soft elevation.
- **Data Visualization (Recharts)**:
  - Use `#2563EB` (Electric Blue), `#22C7D6` (Cyan), and `#7C6CF2` (Soft Violet) as the primary chart series colors.
  - Keep axes minimal, labels human-readable, and tooltips plain-English.
- **Responsive Design**: Desktop-first enterprise layout (collapsible sidebar + main workspace) that remains usable on tablet and mobile viewports.
