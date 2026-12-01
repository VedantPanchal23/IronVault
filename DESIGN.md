# DESIGN.md — IronVault Visual System

## Surface Mode
**Operate** — clarity, low tap friction during sweaty gym sets, restrained motion, and readable contrast in both dark and bright gym environments.

## Color & Token Architecture
- **Default Dark:** `--bg: #000000`, `--bg-el: #0e0e10`, `--surface: #1c1c1e`, `--surface-2: #2c2c2e`, `--surface-raised: #2c2c2e`, `--label: #ffffff`, `--label-2: rgba(235,235,245,.68)` (>= 4.5:1 AA).
- **Light Theme:** `--bg: #f2f2f7`, `--bg-el: #f7f7fa`, `--surface: #ffffff`, `--surface-2: #ececef`, `--label: #000000`, `--label-2: rgba(60,60,67,.78)` (>= 4.5:1 AA).
- **Brand Volt Lime Accent:** `--acc: #a3e635` (`--on-acc: #0c0e12`, `--acc-ink: #a3e635` dark / `#4a7a0e` light), plus selectable user accents (`lime`, `sky`, `orange`, `violet`, `pink`, `red`, `teal`, `gold`).
- **Native Browser Surface Integration:** `<meta name="color-scheme" content="light dark">`, `color-scheme` on `:root`, `accent-color`, custom `::selection`, `caret-color`, `scrollbar-color` with `@supports not (scrollbar-color: auto)` WebKit fallback, and `tabular-nums` on all numeric training data.

## Responsive Layout Rules
- **Mobile & PWA (`< 1000px`):** Edge-to-edge phone shell (`max-width: 560px`), safe-area insets (`env(safe-area-inset-*)` + `--native-sat`/`--native-sab`), bottom 5-tab `TabBar` with center Start/Resume button, docked rest bar when active.
- **Desktop Split Workspace (`>= 1000px`):** Collapsible left navigation rail (`220px`) + centered main workspace + optional right context inspector (Live Plate Stack visualizer, previous session log, keyboard shortcuts, body map breakdown).
- **Dialogs & Sheets:** Native `<dialog>` top-layer with `showModal()`, `closedby="any"` (+ Safari pointerdown/up fallback), `overscroll-behavior: contain` on `dialog:modal` and `dialog::backdrop` (`overflow: hidden`) — zero `body { position: fixed }` scroll-pin hacks.
