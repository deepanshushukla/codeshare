# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

CodeShare (codeshare.in) is a real-time collaborative code-sharing tool.
A "session" (room) has HTML/CSS/JS editor tabs, a Console tab, and an
Output preview; content and user presence sync live across everyone
viewing the same session URL. Rooms come in three types (`session_type`):
`web`, `react` (App/Components/CSS) and `python` (main.py + a Packages tab,
i.e. requirements.txt, run in the browser by Pyodide -- see "Python rooms").

## Stack

**Vite + React 19 + TypeScript + Supabase + CodeMirror 6 + Radix UI + Sass Modules**

This is a complete rewrite of the original 2020-era CRA/Firebase app.
For design rationale and architecture details, see:
- `docs/superpowers/specs/2026-10-16-codeshare-revamp-design.md` — architectural decisions and feature overview
- `docs/supabase-setup.md` — Supabase setup, schema, auth, Realtime Broadcast/Presence

## Commands

```
npm run dev              # Start Vite dev server (requires supabase start + .env.local)
npm run build            # TypeScript check + Vite production build
npm run preview          # Preview the production build locally
npm test                 # Run the Vitest suite once
npm run test:watch      # Vitest in watch mode
npm run test:browser    # Playwright: run the snippet corpus in real Chrome inside the real sandbox

npx supabase start      # Start local Postgres + Realtime + Auth (printed URL + anon key go in .env.local)
npx supabase db reset   # Re-apply migrations from supabase/migrations/
```

**Before first `npm run dev`**: 
1. Copy `.env.example` to `.env.local`
2. Run `npx supabase start` and copy the output URL + anon key into `.env.local`

## Architecture

### Tech stack
- **Build**: Vite (dev/build) + TypeScript + React 19
- **Backend**: Supabase (Postgres + Realtime Broadcast/Presence + Auth)
- **Editor**: CodeMirror 6 with HTML/CSS/JS language support
- **UI**: Radix UI primitives + lucide-react icons + Sass Modules
- **Execution**: Sandboxed iframe with `postMessage` console bridge (no eval in main thread)
- **Resizable panes**: react-resizable-panels
- **Testing**: Vitest + React Testing Library

### Routing
`src/routes/` — React Router v7:
- `/` → `Landing` (create new session)
- `/code/:sessionId` → `SessionRoute` (editor workspace)
- `/p/:publishId` → `PublishedRoute` (published read-only snapshot: full-screen output, View code, Remix)
- `/explore` → `Explore` (public gallery of approved published rooms)
- `/review`, `/review/:publishId` → `Review` (maintainer-only gallery queue; checked server-side by `is_gallery_admin()`)
- `*` → `NotFound` (404)

### Data flow
- **Postgres** (the `sessions` table) is the source of truth for session content (html/css/js)
- The `session_users` table exists in the migration but is **reserved and currently unused** — no code reads or writes it. It is there for a planned future enhancement (persisting display names across reloads / empty rooms); display names today live only in ephemeral Presence state, so a custom name is lost on reload
- **Realtime Broadcast** carries live edits between connected clients (low latency, debounced updates)
- **Realtime Presence** tracks who's online (automatic join/leave, fixes the old "user stays online forever" bug)
- **Auth** — anonymous sign-in per browser session, used in RLS policies and Presence tracking

### Feature organization
- **`src/features/session/`** — Session workspace components
  - `EditorPane` — tabs, CodeMirror instances, editor state
  - `OutputFrame` — sandboxed iframe runner
  - `ConsolePanel` — rendered console logs (via postMessage bridge)
  - `UsersMenu` — presence list with per-user editable names
  - `PublishDialog` — publish / update / unpublish a read-only snapshot (`src/lib/publish.ts`, migration 0012), and submit it to the gallery (`src/lib/gallery.ts`, migration 0013)
  - `RoomMenu` — the header hamburger: copy link, publish, theme, export (HTML/ZIP via `exportActions`), new room, send feedback, account
  - `RunControls` — Run button + keyboard shortcuts
  - `useSessionChannel` — owns the session's **single** Realtime channel (both the broadcast and the presence binding, registered before one `subscribe()`); `supabase.channel()` dedupes by topic, so creating it in more than one hook is broken by construction — see `docs/supabase-setup.md`
  - `useSession` — React hook for session data sync (takes the channel from `useSessionChannel`)
  - `usePresence` — React hook for presence state (takes the channel from `useSessionChannel`)

- **`src/lib/`** — Framework-agnostic utilities
  - `supabase.ts` — Supabase client setup, anonymous auth bootstrap
  - `sandbox.ts` — iframe execution engine + console.log postMessage bridge
  - `export.ts` — HTML/ZIP file generation (file-saver + jszip)
  - `debounce.ts` — debounced write helper
  - `randomId.ts` — session ID generation

- **`src/styles/`** — Sass setup
  - `tokens.scss` — design tokens (colors, spacing, type scale)
  - `globals.scss` — CSS reset + theme setup (light/dark mode via CSS custom properties)

### Security & correctness
- **Execution sandboxing**: Code runs only in an iframe with `sandbox={SANDBOX_PERMISSIONS}` (`allow-scripts allow-modals allow-forms`, defined once in `src/lib/sandbox.ts`; never `allow-same-origin`). Console output forwarded via postMessage, never eval in main thread.
- **Identity scoping**: Auth user ID (not hand-rolled sessionStorage) drives per-session identity and RLS policies.
- **Room access by exact id**: the `sessions` table is owner-only; everyone else reads/writes a room through `get_session` / `save_session` (`src/lib/rooms.ts`), so public rooms can't be listed or bulk-edited. Don't add a broad select/update policy back. See `docs/supabase-setup.md` → Row Level Security.
- **postMessage**: the console and Run shortcut accept messages only from an iframe on the page (`isFromOwnFrame`); the sandbox bridge accepts commands only from `parent`.
- **Headers** (`vercel.json`): `X-Frame-Options: DENY`, nosniff, Referrer-Policy, Permissions-Policy. No page CSP on purpose: the `srcdoc` sandbox inherits it and needs inline scripts, `eval` and unpkg.
- **Presence cleanup**: Supabase Presence automatically fires leave events on client disconnect, no manual handler needed.
- **Debounced writes**: Local edits are debounced before upserting to Postgres; Broadcast carries immediate copies to connected clients.

For full architecture details, see the design spec above.

## Sandbox changes must be proven in a real browser

jsdom does not run `srcdoc` iframes or enforce `sandbox` flags, so unit tests
cannot catch sandbox bugs (a blank row for `const f = obj.getName; f()`, a dead
React `onSubmit` from a missing `allow-forms`, and `localStorage` throwing all
shipped with a green Vitest suite). The guard is `src/test/snippetCorpus.ts`:

- Each entry is an everyday snippet plus the exact Console output / Output
  text a user should see. `e2e/sandbox.spec.ts` runs it in real Chrome inside
  the real sandbox document; `src/lib/snippetCorpus.lint.test.ts` requires it
  to produce no typo-checker squiggles.
- Any change to `src/lib/sandbox.ts`, `OutputFrame.tsx`, `formatConsoleArg.ts`
  or `jsLinter.ts` must keep `npm run test:browser` and `npm test` green.
- For a "this doesn't work in the playground" report: add the snippet to the
  corpus first, watch it fail, then fix. CI (`.github/workflows/ci.yml`) runs
  both suites on every PR.

## Python rooms

- `PythonSessionWorkspace` (tabs: main.py, Packages, Console, Output) mirrors
  `ReactSessionWorkspace`. Fields: `python_code`, `python_packages`
  (migration 0014; `save_session`/`publish_session`/`get_published` carry them).
- Python runs in a Web Worker started by the sandboxed iframe
  (`PYTHON_WORKER_SOURCE`; a module worker from a `data:` URL -- `blob:` module
  workers don't start in the opaque origin and Pyodide refuses classic ones).
  The engine itself is `src/lib/pythonEngine.ts` (embedded via `.toString()`,
  so it must stay self-contained). Stop = `worker.terminate()`; output streams
  live in batches (floods capped); input() suspends via JS Promise Integration.
  Programs using the `js` module, or input() without JSPI, run on the iframe's
  own thread instead ('page' engine), where Stop replaces the frame.
- `buildPythonSandboxDocument` in `src/lib/sandbox.ts` loads Pyodide
  (`PYODIDE_VERSION`, jsDelivr) for that worker, installs the
  Packages tab with micropip (explicit only; nothing is auto-installed from
  imports), then runs main.py. stdout -> Console logs + the Output terminal,
  stderr -> warnings, tracebacks -> runtime errors (cleaned by
  `cleanPythonTraceback`, which points missing modules at the Packages tab).
  After a run the Console input evaluates Python in main.py's namespace.
- The runtime is warm: the room's Output frame loads Pyodide on open and stays
  mounted at one DOM spot for the room's life (`PythonSessionWorkspace` lays it
  over the Output pane's slot; moving an iframe reloads it). Run posts
  `python-run`; each run gets a fresh `__main__`, packages install once.
- matplotlib: `src/lib/pythonPlots.ts` is a backend selected via MPLBACKEND;
  `plt.show()` (and unshown figures at the end of a run) become PNGs in the
  Output pane, which opens itself on a run's first plot.
- `export.ts` pins the same Pyodide URL separately; bump both together.
- `PYTHON_SNIPPETS` in the corpus run in real Chrome (they download Pyodide,
  so they need network and are slower).
