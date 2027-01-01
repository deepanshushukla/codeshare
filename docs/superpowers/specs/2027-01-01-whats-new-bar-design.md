# "What's new" announcement bar — design (short)

## Intent
Announce recent features (Python rooms, the Explore gallery, Support
CodeShare) to both new visitors and returning users. Returning users live
inside rooms and rarely see the landing page, so the announcement must
appear there too.

## Goals
- A slim, dismissible bar on the landing page and in every room type
  (web, React, Python).
- "See what's new" opens a small panel: one card per feature with a
  one-line pitch and a button to try it.
- Dismissing hides it in that browser until the next announcement.
- Reusable: the next announcement is a data change, not new UI.

## Non-goals / anti-goals
- No modal or anything that covers the editor (it would interrupt
  interviews and classes — the core use).
- Never navigate a user away from a live room.
- No server state; per-browser is enough.

## Approaches (user picked A)
- **A. Dismissible bar + panel, landing + rooms** — picked. Reaches
  returning users, never blocks a session, panel reusable.
- B. First-visit pop-up dialog — most visible, but covers the editor
  mid-session.
- C. "New" badges only — quietest; returning users who never open menus
  miss it.

## Design
- New feature folder `src/features/whatsNew/`:
  - `announcement.ts` — the current announcement as data: an `id`
    (e.g. `2027-01-python-explore-support`), the bar text, and items
    `{ icon, title, pitch, action }`.
  - `WhatsNewBar.tsx` + `.module.scss` — the bar; "See what's new" opens a
    Radix Popover (portaled, like SupportButton's menu, so CodeMirror's
    stacking context can't hide it) with the cards.
- Dismissal: store the dismissed announcement `id` via
  `src/lib/persistedState.ts` (already try/catch-safe); the bar renders
  only when the stored id differs from the current one. Only ✕ dismisses;
  opening the panel or a card does not (my call, to keep it simple).
- Cards and actions:
  - 🐍 **Python rooms** — "Run Python with numpy, pandas and matplotlib
    right in the browser." → starts a new Python room.
  - 🧭 **Explore** — "Browse rooms other people have published." →
    `/explore`.
  - ♥ **Support CodeShare** — "Chip in to keep it free." → the same
    channels as the Support button (`supportChannels()`); the card is
    omitted when none are configured.
- In rooms, every action opens in a **new tab** so the live session is
  never lost. On the landing page they open in place.
- Placement: landing — directly under the header; rooms — inside
  `Header.tsx` (shared by all three workspaces), as a row under the
  header bar.
- Mobile: bar text shortens to "✨ What's new" + ✕; panel is full-width.
- Analytics (Vercel `track`): `whats_new_opened`, `whats_new_clicked`
  (with item), `whats_new_dismissed`.
- Tests (Vitest/RTL): renders when not dismissed; ✕ hides it and
  persists; a new id shows it again; Support card hidden with no channels.

## Left to the builder
Exact copy polish, icons (lucide-react), spacing/colours from existing
tokens, and how the Python action reuses the landing page's room-path
logic (`buildRoomPath` in `Landing.tsx` — move it to a shared helper if
needed).
