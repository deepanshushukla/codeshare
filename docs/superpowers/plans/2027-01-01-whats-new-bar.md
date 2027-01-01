# What's New Bar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dismissible "What's new" bar (landing + every room) whose panel announces Python rooms, Explore and Support.

**Architecture:** Announcement is data (`announcement.ts`); dismissal is the announcement id stored via `persistedState`; `WhatsNewBar` renders the bar and a Radix DropdownMenu panel (already a dependency, portaled like SupportButton's menu). Header renders it under the room header bar; Landing renders it under its header.

**Tech Stack:** React 19, TypeScript, Radix DropdownMenu, lucide-react, Sass modules, Vitest + RTL, `@vercel/analytics`.

**Spec:** `docs/superpowers/specs/2027-01-01-whats-new-bar-design.md`

## Global Constraints
- No modal; nothing may cover the editor.
- In rooms, every action opens in a new tab (`target="_blank" rel="noopener noreferrer"`); on the landing page they open in place (Support links always open in a new tab, as today).
- Only ✕ dismisses; opening the panel or a card does not.
- Support card omitted when `supportChannels()` is empty.
- No new npm dependencies.
- Analytics events: `whats_new_opened`, `whats_new_clicked` (`{ item, from }`), `whats_new_dismissed` (`{ from }`), where `from` is `'landing' | 'room'`.

## Review Focus
1. Storage blocked (private window / throws) → bar still renders and ✕ still hides it for the session (persistedState already swallows errors; component keeps local state).
2. Python room: dismissing the bar moves the Output slot — the fixed-position Output iframe must follow (its ResizeObserver sees the slot grow; verify manually).
3. Narrow phones (<480px): bar is one line, no horizontal scroll.
4. Dismissal in one tab while another tab is open: other tab keeps showing until reload (acceptable; no cross-tab sync).
5. Existing Header/Landing tests still pass with the bar present (they query by role/name; the bar adds a "See what's new" button and a "Dismiss" button only).

---

### Task 1: Shared room-path helper

**Files:**
- Create: `src/lib/roomPath.ts`, `src/lib/roomPath.test.ts`
- Modify: `src/routes/Landing.tsx:110-119` (delete local `buildRoomPath`, import it)

**Interfaces:**
- Produces: `buildRoomPath(roomId: string, type: SessionType, isPrivateRoom: boolean): string` — body moved verbatim from Landing (keep its comment).

- [ ] Test: `buildRoomPath('abc','web',false) === '/code/abc?private=0'`; `buildRoomPath('abc','python',true) === '/code/abc?type=python&private=1'`.
- [ ] Run `npx vitest run src/lib/roomPath.test.ts` → FAIL (module missing).
- [ ] Move the function; import it in Landing.
- [ ] Run `npx vitest run src/lib/roomPath.test.ts src/routes` → PASS.
- [ ] Commit `refactor: share buildRoomPath`.

### Task 2: Announcement data + dismissal

**Files:**
- Create: `src/features/whatsNew/announcement.ts`, `src/features/whatsNew/dismissal.ts`, `src/features/whatsNew/dismissal.test.ts`

**Interfaces:**
- `announcement.ts` exports `ANNOUNCEMENT: { id: '2027-01-python-explore-support'; barText: string; shortText: "What's new" }` and `type WhatsNewItemId = 'python' | 'explore' | 'support'`.
  - `barText`: `New: Python rooms · Explore gallery · Support CodeShare`
  - Card copy (title / pitch / button):
    - python: `Python rooms` / `Run Python with numpy, pandas and matplotlib right in the browser.` / `Start a Python room`
    - explore: `Explore` / `Browse rooms other people have published.` / `Browse the gallery`
    - support: `Support CodeShare` / `Chip in to keep it free.` / channel labels from `supportChannels()`
- `dismissal.ts`: `isDismissed(id: string): boolean` (reads `readPersisted().whatsNewDismissed === id`), `dismiss(id: string): void` (`writePersisted({ whatsNewDismissed: id })` then `flushPersisted()`).

- [ ] Tests (clear `localStorage` in `beforeEach`): not dismissed initially; `dismiss('a')` → `isDismissed('a')` true and `isDismissed('b')` false; `localStorage.getItem` throwing → `isDismissed` false, `dismiss` doesn't throw.
- [ ] Run `npx vitest run src/features/whatsNew` → FAIL.
- [ ] Implement.
- [ ] Run → PASS. Commit `feat: What's new announcement data and dismissal`.

### Task 3: WhatsNewBar component

**Files:**
- Create: `src/features/whatsNew/WhatsNewBar.tsx`, `WhatsNewBar.module.scss`, `WhatsNewBar.test.tsx`

**Interfaces:**
- Consumes: Task 2 exports; `supportChannels()`; `track`.
- Produces: `default function WhatsNewBar(props: { from: 'landing' | 'room'; pythonRoomHref: string }): JSX.Element | null`

Behaviour: returns null when `isDismissed(ANNOUNCEMENT.id)` (checked once on mount into state). Bar = ✨ icon + `barText` (visible ≥ 640px; `shortText` below) + DropdownMenu trigger button named `See what's new` + icon button `aria-label="Dismiss"`. Panel (Portal, `align="end"`) lists cards as `DropdownMenu.Item asChild` anchors: python → `pythonRoomHref`; explore → `/explore` (react-router `Link` on landing, plain `<a>` in rooms); support → one item per channel (`target="_blank"`). In rooms python/explore get `target="_blank" rel="noopener noreferrer"`. Opening the menu tracks `whats_new_opened`; each item tracks `whats_new_clicked`; ✕ calls `dismiss`, tracks, sets hidden. Styles: reuse `controls.room-overlay-surface` for the panel (as SupportButton `.menu`); bar is a 36px row, `border-bottom: 1px solid var(--line)`, `background: var(--bg2, var(--bg))`, muted 13px text, accent sparkle.

- [ ] Tests (mock `@vercel/analytics/react` like SupportButton.test; wrap in `MemoryRouter`; clear localStorage):
  - renders `See what's new` when not dismissed;
  - clicking `Dismiss` removes the bar and `isDismissed(ANNOUNCEMENT.id)` is true; re-render stays hidden; tracked `whats_new_dismissed` `{from:'room'}`;
  - with `whatsNewDismissed` set to another id, the bar shows;
  - opening the panel lists `Start a Python room` (href = prop) and `Browse the gallery` (href `/explore`); `from:'room'` → both `target="_blank"`; `from:'landing'` → no target;
  - no support env → no Support card; with `VITE_SUPPORT_URL` stubbed → link to it.
- [ ] Run `npx vitest run src/features/whatsNew` → FAIL.
- [ ] Implement.
- [ ] Run → PASS. Commit `feat: WhatsNewBar component`.

### Task 4: Wire into rooms and landing, verify, ship

**Files:**
- Modify: `src/features/session/Header.tsx:151-269` (return a fragment: `<header>…</header>` then `<WhatsNewBar from="room" pythonRoomHref={…} />`, href = `buildRoomPath(generateSessionId(), 'python', false)` memoized once)
- Modify: `src/routes/Landing.tsx:318` (after `</header>`: `<WhatsNewBar from="landing" pythonRoomHref={buildRoomPath(newRoomId, 'python', isPrivate)} />`)

- [ ] Run `npm test` → all PASS (fix any test that now sees two matching elements).
- [ ] Run `npm run build` → succeeds.
- [ ] Commit `feat: announce Python, Explore and Support in a What's new bar`; push to main.
- [ ] After deploy: open codeshare.in and a Python room in Chrome; check the bar, panel, new-tab behaviour, ✕ persistence after reload, the Output frame still aligned after dismissing, and 375px width.
