# Security policy

## Reporting a vulnerability

Please **don't open a public issue** for security problems.

Report them privately through GitHub's
[**Report a vulnerability**](https://github.com/deepanshushukla/codeshare/security/advisories/new)
form (Security tab → Advisories). Include what you found, the steps to reproduce it, and the impact you expect.

You'll get a reply as soon as possible. Once a fix is out, you're welcome to be credited in the advisory.

## Scope

In scope: the app at [codeshare.in](https://codeshare.in) and the code in this repository, for example:

- escaping the code sandbox (user code reaching the CodeShare page, cookies or storage),
- reading or changing rooms you shouldn't have access to, including private rooms,
- bypassing Row Level Security or the room-access functions.

Out of scope: denial-of-service, spam, social engineering, and issues in third-party services (Supabase, Vercel, Pyodide) that aren't caused by how CodeShare uses them.

Only the latest version on `main` (what's deployed at codeshare.in) is supported.
