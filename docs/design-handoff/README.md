# Handoff: CodeShare — Home + Live Room

## Overview
CodeShare is a live code-sharing platform for HTML, CSS and JavaScript. It has two pages:
1. **Home**: a marketing page that explains the platform, with a "Create New Room" CTA.
2. **Room**: the editor workspace. It has 5 toggleable panes (HTML, CSS, JS, Console, Output), Run, Export, a copyable room link, presence avatars and theming.

The design is dark-first, uses a teal accent, has three themes, and is fully mobile-friendly.

## About the Design Files
The files in this bundle are **design references built in HTML**. They are prototypes that show the intended look and behavior, not production code to copy directly. Recreate them in the target codebase's existing environment (React, Vue, Svelte, etc.) using its established patterns. If there is no environment yet, use React + Vite (or Next.js) with CSS variables for theming and CodeMirror 6 or Monaco for the editors.

`CodeShare v2.dc.html` opens directly in a browser; `support.js` is its runtime and must sit next to it. All markup and inline styles are in the template. All logic (state, theming palette, syntax highlighter, sandbox bridge) is in the `class Component` script at the bottom of the file.

## Fidelity
**High-fidelity.** The colors, type, spacing, motion and interactions are final. Recreate them pixel-accurately. Swap the textarea-overlay editor for a real editor component, but match its visual treatment.

---

## Design Tokens

Theming is done entirely with CSS custom properties on `:root`, recomputed from `theme` + `hue`. All colors are OKLCH. `{h}` = accent hue (Teal 180 default, Aqua 205, Jade 160, Cyan 220).

### Abyss (dark, default)
| token | value |
|---|---|
| --bg | oklch(0.14 0.02 200) |
| --bg2 | oklch(0.18 0.022 200) |
| --bg3 | oklch(0.22 0.024 200) |
| --ed (editor bg) | oklch(0.155 0.02 200) |
| --text | oklch(0.96 0.01 190) |
| --muted | oklch(0.76 0.02 195) |
| --faint | oklch(0.56 0.02 200) |
| --line | oklch(0.82 0.14 {h} / 0.12) |
| --line2 | oklch(0.82 0.14 {h} / 0.24) |
| --acc | oklch(0.82 0.14 {h}) |
| --acc-t (accent text) | oklch(0.85 0.13 {h}) |
| --acc-ink (text on accent) | oklch(0.18 0.04 {h}) |
| --acc-soft | oklch(0.82 0.14 {h} / 0.1) |
| --glow | oklch(0.82 0.14 {h} / 0.45) |
| --warn / --err | oklch(0.86 0.13 85) / oklch(0.76 0.16 25) |

### Paper (light)
--bg oklch(0.975 0.006 190) · --bg2 oklch(0.95 0.01 190) · --bg3 oklch(0.92 0.012 190) · --ed oklch(0.99 0.004 190) · --text oklch(0.2 0.03 200) · --muted oklch(0.42 0.025 200) · --faint oklch(0.56 0.02 200) · --line oklch(0.45 0.06 {h} / .14) · --line2 / .26 · --acc oklch(0.72 0.13 {h}) · --acc-t oklch(0.46 0.09 {h}) · --acc-ink oklch(0.18 0.04 {h}) · --warn oklch(0.5 0.12 70) · --err oklch(0.5 0.18 25)

### Phosphor (CRT)
Same as Abyss except: --bg oklch(0.1 0.006 190), --bg2 0.14, --bg3 0.18, --ed 0.115 (chroma 0.006–0.012). Text is accent-tinted: --text oklch(0.92 0.06 {h}), --muted oklch(0.78 0.07 {h}), --faint oklch(0.58 0.05 {h}). It also adds a fixed full-screen scanline overlay at 50% opacity: `repeating-linear-gradient(0deg, rgba(0,0,0,.22) 0 1px, transparent 1px 3px)`, animated `background-position` 0→6px over 0.4s linear, `pointer-events:none`.

### Syntax tokens (Abyss)
keyword oklch(0.78 0.13 300) · string oklch(0.86 0.11 85) · number oklch(0.78 0.14 35) · comment oklch(0.56 0.02 200) italic · function/call oklch(0.85 0.13 {h}) · html tag oklch(0.82 0.14 {h}) · attribute oklch(0.78 0.11 250). The Paper and Phosphor variants are in `palette()` in the source.

File-type colors: HTML oklch(0.74 0.15 40), CSS oklch(0.72 0.13 250), JS oklch(0.84 0.14 95), Output dot oklch(0.78 0.15 150).
Presence colors: Ava oklch(0.76 0.15 320), Kenji oklch(0.84 0.14 80).

### Typography (Google Fonts)
- **Unbounded** 400/600/800: display (logo, H1, H2, card titles, ticker, drawer title)
- **IBM Plex Sans** 400/500/600: body and buttons
- **IBM Plex Mono** 400/500/600: code, labels, eyebrow, meta

| role | spec |
|---|---|
| H1 | Unbounded 800, clamp(40px, 6.4vw, 84px), lh 1.02, ls -0.045em, text-wrap: balance |
| H2 | Unbounded 800, clamp(30px, 4.4vw, 56px), lh 1, ls -0.04em |
| Card title | Unbounded 600, 21px, lh 1.25, ls -0.025em |
| Bottom CTA | Unbounded 800, clamp(30px, 5.4vw, 72px), ls -0.045em |
| Lead | Plex Sans, clamp(16px, 1.5vw, 19px), lh 1.65, --muted |
| Body | Plex Sans 16px, lh 1.6 |
| Eyebrow | Plex Mono 600, 12px, ls .16em, --acc-t |
| Editor code | Plex Mono 13px, lh 1.7, tab-size 2 |
| Pane header | Plex Mono 500, 12px |

### Radii
Pill 999px · tabs/buttons 9px · panes 14px · hero card/theme cards 16–20px · bottom CTA block 28px · key badges 5px.

### Shadows
Primary CTA: `0 18px 50px -14px var(--glow)`, hover `0 0 0 8px var(--acc-soft), 0 24px 70px -10px var(--glow)`. Floating cards: `0 40px 100px -30px rgba(0,0,0,.6), 0 0 80px -30px var(--glow)`. Run button: `0 0 24px -6px var(--glow)`.

### Breakpoints
- `< 760px`: **mobile**. One pane at a time and a bottom tab bar.
- `760–1099px`: **compact desktop**. Hides the room-id text, the tab key badges and the presence avatars.
- `≥ 1100px`: full desktop.

---

## Screens

### 1. Home
**Background:** a fixed grid of 1px `--line` lines, cell size clamp(48px, 8vw, 96px), masked to fade out toward the bottom (`linear-gradient(180deg,#000,transparent 85%)`), opacity .6.

**Header** (sticky, height ~62px, bg = --bg at 78% + backdrop-blur 14px, bottom border --line). Max-width 1280px, padding 12px 20px.
- Logo: `{CodeShare}` in Unbounded 800 15px, with the braces in --acc.
- Theme button: 38px pill, 1px --line2 border, a 12px conic swatch (accent/text halves) plus the theme name in mono 12px. Hover changes the border to --acc. Opens the Theme drawer.
- "+ New Room": 38px pill, bg --text, color --bg. Hover changes it to bg --acc / color --acc-ink.

**Hero:** a 2-column auto-fit grid (`minmax(min(100%,460px),1fr)`), gap clamp(56px, 6vw, 72px), padding clamp(48,8vw,110) top.
- Eyebrow: a pinging dot (8px, with a ring scaling to 2.6× while fading, 1.6s loop) and the label `FREE · NO SIGN-UP REQUIRED`.
- H1: "Share code in **real-time** with CodeShare". The three phrases are separate inline-blocks that each rise in (translateY 40px + skewY 4deg → 0, 0.8s cubic-bezier(.2,.8,.2,1), staggered 50/150/250ms). "real-time" gets a highlighter-marker effect: an --acc background sweeps 0→100% width (0.7s at 0.9s delay, cubic-bezier(.7,0,.2,1)), and its text color is --acc-ink.
- Lead: "Open a workspace, send the link, and start collaborating on HTML, CSS and JavaScript together — live, in the browser." Max-width 520px.
- Primary CTA "Create New Room": 62px tall pill, bg --acc, padding 0 10px 0 28px, Plex Sans 600 17px, with a 44px dark circle (bg --acc-ink, icon --acc) holding a ↗ arrow. Hover lifts it 2px and adds an 8px soft accent ring.
- Hint: "or press [N]". The N key from Home also creates a room.

**Hero visual (orbit):** a square, `min(100%,520px)`.
- Outer ring: 1px --line2 circle.
- Tick ring at 9% inset: a repeating-conic-gradient of tick marks (0.6deg on / 6deg period) masked to a thin band, rotating 80s.
- Glow: a radial accent blob, blurred 30px, breathing (scale 1→1.08, opacity .55→.9, 5s).
- Three chips orbit on a 24s rotating layer and counter-rotate so they stay upright: `<html>` (HTML color, top), `{ css }` (CSS color, bottom-right), `js()` (JS color, bottom-left). Chip: bg --bg2, 1px --line2, radius 12, Plex Mono 600 13px.
- Center card (inset 22% 14%): header `room/{id}` with an animated 3-bar equalizer (scaleY .3↔1, 1s, staggered 0.2s); the body types out `greet()` character by character (60ms/char, block cursor blinking, loops after ~3s); the footer console shows `❯ Hello, world!`, which fades in when typing finishes.

**Ticker:** a full-width band (bg --bg2, top/bottom borders) with an infinite marquee (30s, translateX 0→-50% over a duplicated list): HTML · CSS · JavaScript · Console · Output · One link, separated by 8px rotated accent diamonds. Unbounded 600 clamp(14px,1.6vw,18px), --muted.

**"Let’s code together":** H2 + "06 use cases" meta on the right. The grid is `repeat(auto-fill, minmax(min(100%,340px),1fr))` with hairline cell borders (the outer top/left border on the container, right/bottom on each cell, --line2). Each cell: padding 32px 28px 36px, top row with the index `01`–`06` (--acc-t) and a mono tag on the right (pair, hire, link, save, learn, fix), title at 56px top margin, then the description. Hover sets bg --acc-soft (0.35s).
Copy (verbatim):
1. Remote pair programming: Work through a problem together in the same editor, in real time.
2. Interviews & tests: A clean, distraction-free room for live coding interviews.
3. Share instantly: Send a link — no account, no install, no setup for your collaborators.
4. Export your work: Download the finished code as a standalone HTML file or a zip.
5. Study groups & workshops: Run a seminar, meetup, or study session with everyone coding along.
6. Troubleshooting & support: Look over someone’s shoulder and fix it together, from anywhere.

**Bottom CTA:** a full-width button block (max 1240px, radius 28, bg --bg2, 1px --line2). Contents: "Create New Room" in huge Unbounded on the left and a circular ↗ (clamp 56–88px, 1.5px currentColor border) on the right. Hover fills the whole block with --acc and turns the text --acc-ink (0.4s).

**Footer:** mono 13px --faint, with `{CodeShare}` on the left and `© 2026 CodeShare` on the right.

### 2. Room
Full viewport (`100dvh`), a flex column.

**Header (56px, bottom border):**
- Left: logo button (goes to Home), then the room-link chip (32px, dashed 1px --line2 border, mono 12px: `/r/abcd-efgh` + copy icon). Hover makes the border solid --acc. Click copies `https://codeshare.app/r/{id}` and shows the toast "Room link copied".
- Center: **5 toggle tabs**. Each is 36px, radius 9, Plex Sans 600 13px, with a key badge (20px, radius 5, mono 11px: 1–5).
  - Active: bg --bg2, border --line2, text --text, translateY(-1px), box-shadow `0 4px 0 -1px var(--acc)` (an accent underline). The badge is bg --acc / --acc-ink.
  - Inactive: transparent, text --faint, badge bg --bg3.
  - All transitions take 0.22s.
- Right: avatars (26px rounded-square, radius 8, overlapping by -6px, 2px --bg border: ME, AV, KJ), the theme button (36px square), Export (36px, ghost; the label is hidden below 760px), and **Run** (36px, bg --acc, Plex Sans 600 14px, ▶ icon, `⌃↵` hint). On click, a --text-colored layer scaleX 0→1 flashes across the button (0.6s), and the button presses to scale .95.

**Main:** a CSS grid with `grid-template-columns: repeat(N, minmax(0,1fr))`, where N = the number of open panes, gap 8px, padding 8px. Panes appear in fixed order HTML, CSS, JS, Console, Output. Each pane: radius 14, 1px --line border, bg --ed, entering at scale .98→1 + fade (0.3s).

- **Editor pane:** 36px header (glyph `<>`/`{}`/`JS` in the file color, file name `index.html`/`style.css`/`script.js`, and the line count `N ln` on the right). The body has a 42px gutter with line numbers (--faint, 70% opacity) and the code at 13px/1.7 mono with 12px 24px 12px 54px padding. Caret color is --acc. Tab inserts 2 spaces. Enter keeps the current indentation and adds 2 more after `{ ( [`.
- **Console pane:** header `❯_ console {count}` + a "clear" ghost button. Empty state: `// Press Run or Ctrl + Enter.` / `// Logs from your code land here.` in --faint. Rows are mono 13/1.6 with 3px 14px padding and a 12px glyph column:
  - log: --text, no glyph
  - info: --acc-t, `i`, 2px left accent edge
  - warn: --warn, `!`, tinted bg + edge
  - error: --err, `×`, tinted bg + edge
  - input echo: --muted, `❯`
  - eval result: --faint, `←`

  The list auto-scrolls to the bottom. The input row at the bottom has a `❯` prompt and an auto-height textarea; the placeholder is "Type JS and press Enter to run it, Shift+Enter for a new line…". Enter evaluates the code inside the output iframe's context.
- **Output pane:** header `▶ output` + a reload icon (re-runs). The body is a white sandboxed iframe (`sandbox="allow-scripts allow-modals"`).

**Status bar (desktop only, 28px, mono 11.5px --faint):** `● synced` (accent) · `{N} panes` · `Alt + 1–5 toggles panes` · theme name on the right.

**Mobile (<760px):**
- Exactly one pane is visible at a time.
- The header center tabs are hidden and a **bottom tab bar** replaces them: a 5-column segmented control (bg --bg2, radius 16, padding 4). An accent pill slides under the active tab (`translateX(index*100%)`, 0.35s `cubic-bezier(.3,1.3,.5,1)`, a springy overshoot). Each tab shows its glyph + label, has a min height of 50px, and its text turns --acc-ink when active.
- The bar pads for `env(safe-area-inset-bottom)`.
- Pressing Run on an editor tab automatically switches to Output.
- Toasts sit 96px from the bottom.

### 3. Theme drawer (overlay)
- Opens from the right: width min(360px, 100%), full height, bg --bg, left border --line2.
- Slides in (translateX 100%→0, 0.35s cubic-bezier(.2,.8,.2,1)). The scrim is black at 35% and fades in.
- Contents:
  - Title "Theme" (Unbounded 800 18px) and a close button.
  - Three theme cards (Abyss · dark, Paper · light, Phosphor · crt). Each card shows a live mini-preview in that theme's colors, with `const room = live()` and a "Run" chip. The selected card has a 1.5px --acc border.
  - The "ACCENT HUE" row: four 40px swatches (Teal, Aqua, Jade, Cyan); the selected one has a double ring `0 0 0 2px bg, 0 0 0 4px text`.
- Escape or a click on the scrim closes the drawer.

### 4. Room-creation transition
On "Create New Room" / "New Room" / N:
1. A full-screen --acc layer iris-opens from the center (`clip-path: circle(0%→150%)`, 0.6s cubic-bezier(.7,0,.3,1)), showing `/r/{newId}` in giant Unbounded --acc-ink.
2. At 650ms the page switches to Room.
3. The overlay fades out by 1.1s.
4. The room auto-runs on entry.

### Toast
Bottom-center pill: bg --text, color --bg, mono 13px, `✓ {message}`, rising 16px with a fade (0.25s), auto-hiding after 2s.

---

## Interactions & Behavior
- **Pane toggling (desktop):** clicking a tab toggles that pane on or off. At least one pane must stay open. Alt+1…5 toggles too.
- **Run:** Ctrl/⌘+Enter (global, in Room) or the Run button. It clears the console, builds `<!doctype html><style>{css}</style>{bridge}<body>{html}<script>{js}</script>` and assigns it to the iframe's `srcdoc`.
- **Console bridge:** injected before the user's code. It wraps console.log/info/warn/error/debug, `window.onerror` and `unhandledrejection`, serializes the arguments (JSON for objects, `name: message` for Errors) and sends them with `postMessage({__cs:1, t, a})` to the parent. The parent ignores messages whose `source` isn't the current iframe. For console input, the parent sends `{__eval: code}`; the bridge runs an indirect `eval` and posts back the result or the error. The log is capped at 500 rows.
- **Export:** downloads `codeshare-{roomId}.html` (the same document without the bridge) and shows the toast "Exported …". A zip option is described in the copy but not prototyped.
- **Copy link:** writes to the clipboard and shows a toast.
- **Persistence:** theme, hue, code, open panes, mobile tab, room id and page go to localStorage (`codeshare.v2`), debounced by 400ms. A real app would persist code server-side per room.
- **Motion:** every continuous animation reads `animation-play-state: var(--play)`. Pause them all when `prefers-reduced-motion` is set; the prototype exposes this as a `motion` toggle.
- **Real-time collaboration (not prototyped):** the presence avatars, "synced" status and room URL are placeholders. Implement them with a CRDT (e.g. Yjs + y-codemirror, with remote cursors in the presence colors) over WebSocket.

## State
```
page: 'home' | 'room'
theme: 'abyss' | 'paper' | 'phosphor'
hue: 'teal' | 'aqua' | 'jade' | 'cyan'
code: { html, css, js }
open: PaneKey[]         // desktop, ordered html,css,js,console,output; default ['js','console','output']
mobileTab: PaneKey      // default 'js'
room: string            // 'xxxx-xxxx' base36
logs: { t: 'log'|'info'|'warn'|'error'|'input'|'result', text }[]
cin: string             // console input
themeOpen, toast, warp(transition), running(run flash)
```

## Assets
No raster images. The icons are simple inline 24×24 stroke SVGs (plus, arrow ↗, copy, download, play, reload, close) at stroke-width 2–2.6, round caps; you can substitute Lucide equivalents. The fonts come from Google Fonts.

## Files
- `CodeShare v2.dc.html`: the full prototype (both pages, drawer, all logic). Open it in a browser next to `support.js`.
- `support.js`: the prototype runtime (not needed for the production build).
