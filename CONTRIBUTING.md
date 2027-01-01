# Contributing to CodeShare

Thanks for helping out! This guide covers how to report issues and send changes.

## Reporting bugs and ideas

- Search [existing issues](https://github.com/deepanshushukla/codeshare/issues) first.
- Use the **Bug report** or **Feature request** template. For a bug, include the room type (Web, React or Python), your browser, and the smallest code snippet that shows the problem.
- Security problems: please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Setting up

Follow [Getting started](README.md#getting-started) in the README: Node.js 22+, the Supabase CLI and Docker.

## Making a change

1. Fork the repo and create a branch from `main`.
2. Keep the change focused. Several small pull requests are easier to review than one large one.
3. Add or update tests with the change.
4. Run the checks locally:

   ```bash
   npm test          # unit tests
   npm run build     # type-check + production build
   npm run test:browser   # only needed for sandbox changes (see below)
   ```

5. Open a pull request using the template, and describe what changed and how you tested it.

### Sandbox changes need a real browser

jsdom doesn't run `srcdoc` iframes or enforce `sandbox` flags, so unit tests can't catch sandbox bugs. If you touch `src/lib/sandbox.ts`, `OutputFrame.tsx`, `formatConsoleArg.ts` or `jsLinter.ts`:

- Add the snippet that shows the problem to `src/test/snippetCorpus.ts` first, with the exact output a user should see, and watch it fail.
- Then fix it and make sure both `npm test` and `npm run test:browser` pass.

### Database changes

Schema changes go in a new file under `supabase/migrations/`. Keep the rules in [`docs/supabase-setup.md`](docs/supabase-setup.md) in mind; in particular, rooms are only read and written by exact id through `get_session` / `save_session`, so don't add broad select or update policies.

## Code style

- TypeScript everywhere; keep components small and put framework-free helpers in `src/lib/`.
- Styles are Sass modules using the design tokens in `src/styles/`.
- Match the surrounding code, and write comments that explain *why*, not what.
