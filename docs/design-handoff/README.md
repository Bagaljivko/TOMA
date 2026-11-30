# Design hand-off (approved by the owner, 2026-11-30)

Reference files for session J. They are **mockup code**, injected into the real app with Playwright. Do not ship them as they are: rebuild the look in `src/styles.css` / `src/ui.js` with the app's own class names and tokens.

| Area | Files | Picture |
|---|---|---|
| Orange system (primary buttons, active tab) | `orange.css` | — |
| Floating glass tab bar (content behind, 14 px lift, fade) | `tabbar.css` | `img/tabbar-mockup.jpg` |
| **Liquid glass** (bar, Reci Tomi pill, recording panel, Gotovo; press squish; optional Chromium lens) | `lg.css`, `lens.mjs` (SVG filters), `rg/common.css`, `rg/B.css`, `rg/mockg.js` (morph) | `img/lg.jpg`, `img/lg-press.gif` |
| Reci Tomi tab, concept C3 (feed, Danas chip, pill bottom-right) | `mockc3.js` | `img/c3-rest.jpg` |
| Tvoj dan, Danas sheet (Rok danas · Obećao sam · week), gear for settings | `mockday.js` | `img/rt-day-combined.jpg` |
| ~~"Toma radi…" dark split-flap board~~ (replaced, does not fit) | `flap.js` | `img/tomaflap.gif` |
| **"Toma radi…" — chosen: B, one-line board** (letters flip in place in ink, the 3 headings flip in once, then a soft orange shimmer along 3 skeleton bars; slow case flips "malo duže nego obično" onto the line; reduced motion = static text + faint fill) | `toma-radi-B.js` (variant `V="B"` in `window.__F`) | `img/toma-radi-B.gif`, `img/toma-radi-options.jpg` |
| Desktop (sidebar, 3-pane Reci Tomi, recording dialog) | `desk/*` | `img/desk.jpg` |

Owner decisions that override the files: on desktop, no big orange Reci Tomi button in the sidebar (a normal item + a quiet header button + R); the assistant signs as **Toma** (never Tomi); the processing label is only "Toma radi…" / "Toma is working…"; the lighter fade behind the bar (50 %) is approved; the designer chose the liquid-glass pill (dense orange core, clear rim) for Reci Tomi.
