<div align="center">

<img src="public/logo.png" alt="CodeShare logo" width="72" />

# CodeShare

**Real-time collaborative code editor in the browser.**
Share one link and write HTML, CSS, JavaScript, React or Python together, with live output.

[**Try it at codeshare.in →**](https://codeshare.in)

[![CI](https://github.com/deepanshushukla/codeshare/actions/workflows/ci.yml/badge.svg)](https://github.com/deepanshushukla/codeshare/actions/workflows/ci.yml)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Fcodeshare.in&label=codeshare.in)](https://codeshare.in)
[![Sponsor](https://img.shields.io/github/sponsors/deepanshushukla?label=Sponsor&logo=GitHub)](https://github.com/sponsors/deepanshushukla)

<img src="docs/images/landing.png" alt="CodeShare landing page" width="860" />

</div>

## Features

- **Live collaboration.** Everyone on the same link edits the same code and sees who's in the room. No sign-up needed.
- **Three kinds of rooms.**
  - **Web:** HTML, CSS and JavaScript with a live preview and a console.
  - **React:** App, components and CSS, rendered as you type.
  - **Python:** runs in the browser with [Pyodide](https://pyodide.org). Install packages like numpy, pandas and matplotlib; plots show up in the Output pane.
- **Publish and remix.** Share a read-only snapshot of a room, and submit it to the public [Explore gallery](https://codeshare.in/explore).
- **Private rooms.** Sign in with Google or GitHub to make a room only you can open.
- **Export.** Download a room as a single HTML file or a ZIP.
- **Safe by design.** User code runs only in a sandboxed iframe (no `allow-same-origin`); console output comes back over `postMessage`.

<table>
  <tr>
    <td><img src="docs/images/python-room.png" alt="A Python room running code" /></td>
    <td><img src="docs/images/explore.png" alt="The Explore gallery" /></td>
  </tr>
  <tr>
    <td align="center">Python room</td>
    <td align="center">Explore gallery</td>
  </tr>
</table>

## Tech stack

| Area | Tools |
|---|---|
| App | [React 19](https://react.dev), TypeScript, [Vite](https://vite.dev), React Router |
| Editor | [CodeMirror 6](https://codemirror.net) |
| UI | [Radix UI](https://www.radix-ui.com), [lucide-react](https://lucide.dev), Sass modules |
| Backend | [Supabase](https://supabase.com): Postgres, Realtime Broadcast and Presence, Auth |
| Python | [Pyodide](https://pyodide.org) in a Web Worker, micropip for packages |
| Hosting | [Vercel](https://vercel.com) (static app + a few serverless functions in `api/`) |
| Tests | [Vitest](https://vitest.dev), React Testing Library, [Playwright](https://playwright.dev) |

## How it works

- **Postgres** (the `sessions` table) is the source of truth for a room's code. Writes are debounced.
- **Realtime Broadcast** sends each edit to everyone else in the room straight away; **Realtime Presence** tracks who's online.
- **Anonymous Auth** gives every browser an identity that Row Level Security policies use. Rooms are read and written only by exact id, through `get_session` / `save_session`, so they can't be listed or bulk-edited.
- **Execution** happens in a sandboxed `srcdoc` iframe. Python runs in a Web Worker started by that iframe.

More detail: [`docs/supabase-setup.md`](docs/supabase-setup.md) (schema, RLS, Realtime) and [`docs/superpowers/specs/`](docs/superpowers/specs) (design docs for each major feature).

## Getting started

**Requirements:** Node.js 22+, the [Supabase CLI](https://supabase.com/docs/guides/cli) and Docker (the CLI runs Postgres, Realtime and Auth locally).

```bash
git clone https://github.com/deepanshushukla/codeshare.git
cd codeshare
npm install

npx supabase start           # prints an API URL and anon key
cp .env.example .env.local   # put them in VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY

npm run dev
```

After changing anything in `supabase/migrations/`, re-apply the schema with `npx supabase db reset`.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build for production (`dist/`) |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the Vitest suite |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:browser` | Run the sandbox snippet corpus in real Chrome with Playwright |

### Project structure

```
src/
  routes/        pages: Landing, SessionRoute, PublishedRoute, Explore, Review
  features/      session workspace, auth, support, theme, what's new, ...
  lib/           sandbox, Python engine, Supabase client, export, publish
api/             Vercel serverless functions (feedback, gallery notifications, share cards)
supabase/        migrations and local config
e2e/             Playwright tests
docs/            setup notes, design docs and screenshots
```

## Testing

Every pull request runs the unit tests, a production build and the browser tests in CI.
Changes to the sandbox (`src/lib/sandbox.ts`, `OutputFrame.tsx` and friends) must keep `npm run test:browser` green: jsdom can't run sandboxed iframes, so those bugs only show up in a real browser. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Deployment

The app is a static Vite build on Vercel, with `vercel.json` providing the SPA rewrite and security headers. The hosted Supabase project, its environment variables and DNS are set up by hand; see [`docs/supabase-setup.md`](docs/supabase-setup.md).

## Contributing

Bug reports, ideas and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first. For security issues, see [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Support the project

CodeShare is free and run as a side project. If it helps you, you can support it through [GitHub Sponsors](https://github.com/sponsors/deepanshushukla) or the **Support** button on [codeshare.in](https://codeshare.in).
