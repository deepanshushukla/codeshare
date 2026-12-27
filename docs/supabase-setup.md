# Supabase Setup — CodeShare

This documents the Supabase side of the rewrite: what gets created, how,
and why. Companion to the architecture decisions in
`docs/superpowers/specs/2026-10-16-codeshare-revamp-design.md` — read that
first for the overall rationale (why Supabase over Firebase at all).

## What Supabase is doing for this app

Three Supabase pieces, each replacing a specific Firebase piece:

| Need | Firebase (old) | Supabase (new) | Why the swap |
|---|---|---|---|
| Durable session content (html/css/js) | Realtime Database node | Postgres table, upserted on debounced edit | Real column types + constraints instead of schemaless JSON; a Postgres row is also what a newly-joining client reads to catch up |
| Live edit propagation between connected clients | RTDB `.on("value")` listener | Realtime **Broadcast** channel, one per session | Lower latency than round-tripping every keystroke through Postgres; Postgres stays the durable copy, Broadcast is the "while you're both here" fast path |
| Who's currently in the room | Manually written `users/{id}` + `status` field, no cleanup | Realtime **Presence** on the same channel | Presence tracks join/leave automatically, including on dropped connections — this is the actual fix for the old "user stays online forever" bug, not something we have to hand-roll |
| Per-browser identity | Random id in `sessionStorage`, not scoped per session | Supabase Auth **anonymous sign-in** | Stable id tied to a real (if anonymous) auth session, usable in RLS policies |

## Schema

Two tables, created via a SQL migration (`supabase/migrations/`, applied
with `supabase db push` or via the dashboard SQL editor):

```sql
create table sessions (
  id text primary key,                 -- the session/room id from the URL
  html text not null default '',
  css text not null default '',
  js text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table session_users (
  session_id text not null references sessions(id) on delete cascade,
  user_id uuid not null,               -- auth.uid() of the anonymous user
  name text not null,
  status text not null default 'online',  -- 'online' | 'away'
  last_seen_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
```

`session_users` is **reserved for a planned future enhancement and is not
used by the app today** — nothing in `src/` reads or writes it. It is
created by the migration (with RLS) so the table and its policies are
already in place when that enhancement lands.

The intended future use: persist a *last known* name/status per user, so a
custom display name survives a reload and so someone joining a room with
nobody else connected still sees who was here. Presence is ephemeral
(in-memory on Supabase's Realtime servers), which is why a durable table
would be needed for that. Until it is implemented, display names live only
in Presence state plus React state, and a renamed user who reloads goes
back to the default `User_xxxx` name. The `last_seen_at` column is there so
that implementation can ignore rows older than, say, a few hours when
rendering the user list, without a cron job.

`html`/`css`/`js` get a `check` constraint on length (e.g.
`char_length(html) < 200000`) — this is the RLS-era replacement for the
old Firebase rules' complete lack of shape/size validation.

### Feedback (`0010_feedback.sql`)

The feedback form (landing page header/footer, and **Send feedback** in a room's menu) stores messages in
`public.feedback`. Clients have no table access; they go through two `security definer` functions:

- `submit_feedback(kind, message, email, page_url, user_agent)` stores a row for `auth.uid()`, rate limited to
  5 an hour / 20 a day per user, and returns its id.
- `claim_feedback_notice(id)` returns that row once, only to its author, and stamps `notified_at`.

After saving, the browser POSTs `{ id }` with its access token to `api/feedback.ts` (a Vercel function), which
claims the row and emails it through Resend. Storage never depends on the email: read `public.feedback` in the
dashboard's table editor. If the Resend call fails the row is still marked notified (no retry).

Vercel env vars for the email (Production): `RESEND_API_KEY`, `FEEDBACK_TO` (comma-separated recipients),
optional `FEEDBACK_FROM` (default `CodeShare Feedback <feedback@codeshare.in>`, which must be on a domain verified
in Resend), and `SUPABASE_URL` / `SUPABASE_ANON_KEY` (falls back to the `VITE_` ones). Without
`RESEND_API_KEY` the endpoint does nothing.

### Published rooms (`0012_published_rooms.sql`)

**Publish** in a room's menu saves a frozen, read-only copy of the room to `public.published_rooms`, served at
`/p/:id` (full-screen output, View code, Remix, Report). The publication id is random (16 hex chars) and separate
from the room id, so the public link never reveals or opens the editable room. One publication per room;
publishing again replaces the snapshot. RLS is on with **no policies**: everything goes through functions.

- `publish_session(session_id)`: anyone who can open the room may publish it; after that only the publisher or the
  room owner may republish. Copies the room's *saved* row, so the client saves the code on screen first.
- `unpublish_session(session_id)`: publisher or room owner.
- `get_session_publication(session_id)`: the room's publication id and whether the caller may manage it.
- `get_published(id)`: one publication by exact id; granted to `anon` too. Never returns the room id or publisher.

`/p/` pages render `noindex`.

### Gallery (`0013_gallery.sql`)

`/explore` lists published rooms the maintainer approved. Columns on `published_rooms`: `gallery_status`
(`none` → `pending` → `listed` | `rejected`; `listed` → `hidden` | `none`) plus submitted/notified/reviewed/listed
timestamps.

- `request_gallery_listing(session_id)`: publisher or room owner, **non-anonymous** only. Max 3 pending per user,
  10 submissions a day. A rejected or hidden entry can be resubmitted only after republishing.
- Republishing a `listed`/`pending` entry sends it back to `pending`, so nothing unreviewed is ever listed.
- After submitting, the browser POSTs `{ id }` to `api/gallery-notify.ts`, which claims the row once
  (`claim_gallery_notice`) and emails `FEEDBACK_TO` a link to `/review/<id>` (same Resend env as feedback).
- `list_gallery(before, limit)`: listed entries only, newest first; granted to `anon`.
- `/review` and `/review/:id`: the maintainer approves, rejects, hides or unlists there while logged in.
  `moderate_gallery`, `list_gallery_review`, `get_gallery_status` check `is_gallery_admin()`: a non-anonymous user
  whose JWT email is in `private.gallery_admins` (a schema the API doesn't expose). Email links never act by
  themselves, so mail scanners prefetching them can't change anything. Add an admin with:

  ```sql
  insert into private.gallery_admins (email) values ('you@example.com');
  ```

## Row Level Security

RLS is **on** for every table; don't disable it. Every visitor is a real
`authenticated` user (anonymous sign-in), so policies key off `auth.uid()`.
Current model for rooms (`sessions`), after `0011_rooms_by_exact_id.sql`:

| Who | How | What |
|---|---|---|
| Owner | the table directly (`owner_id = auth.uid()`) | read/list own rooms (My Rooms), flip privacy |
| Anyone with the link | `get_session(id)` | read one public room (or own private one) by **exact id** |
| Anyone with the link | `save_session(id, fields)` | write code fields + title of that one room |
| Anyone signed in | `insert` (policy from 0005) | create a room owned by self or nobody; private only for non-anonymous owners |

Why functions instead of table policies: RLS can't tell "open the room
with this id" from "list every room", so a `using (not is_private ...)`
select policy let anyone with the public anon key page through every
public room's code and bulk-PATCH them. The functions require an exact id,
and `save_session` rejects any field outside
`html, css, js, app_jsx, components_jsx, react_css, title`.

Other guards:
- `sessions_prevent_ownership_hijack` trigger: only the owner may change
  `owner_id`/`is_private`.
- Realtime topics `session:<id>` / `session-private:<id>` are gated by
  `can_use_session_channel()` (security definer, since the caller's own
  RLS can no longer see other people's public rooms).
- Room ids come from `crypto.getRandomValues` (12 chars base36, about 62
  bits); they're the only thing keeping a public room unlisted.
- On Supabase, new functions are granted to `anon` by default, so
  migrations revoke `from public, anon`, not just `from public`.
- `session_users` is reserved and unused (presence lives in Realtime).

## Auth

Enable **Anonymous sign-ins** in the Supabase dashboard
(Authentication → Providers → Anonymous). On app load:

```ts
const { data } = await supabase.auth.getSession();
if (!data.session) {
  await supabase.auth.signInAnonymously();
}
```

The resulting `auth.uid()` is the stable per-browser identity used as the
Presence key and in Presence `track()` payloads (and would be
`session_users.user_id` if/when that reserved table is put to use).

## Realtime (Broadcast + Presence)

One channel per session, named by session id, carrying both concerns —
and "one" is a hard requirement, not a stylistic preference:

- `supabase.channel(topic)` **dedupes by topic**. Calling it twice with the
  same topic returns the *same* channel object and silently ignores the
  second call's `params`, so a second "creation" loses its
  `config.presence.key`.
- `channel.on('presence' | 'postgres_changes', ...)` **throws** once the
  channel is joining/joined (`cannot add 'presence' callbacks for <topic>
  after subscribe()`), so the hook that runs second cannot add its binding
  at all — uncaught, inside a `useEffect`, which blanks the page.

In this app `useSessionChannel` therefore owns the channel: it creates it
once per session (after anonymous sign-in, because the presence key is a
construction param), registers *both* bindings, calls `subscribe()` once,
and tears down with `supabase.removeChannel(channel)` — `unsubscribe()`
alone leaves the dead channel in the client's registry, where the topic
dedupe keeps handing it back out. `useSession` and `usePresence` receive
that channel and only attach listeners to it.

```ts
const channel = supabase.channel(`session:${sessionId}`, {
  config: { presence: { key: userId } },
});

channel
  .on('broadcast', { event: 'edit' }, ({ payload }) => applyRemoteEdit(payload))
  .on('presence', { event: 'sync' }, () => setUsers(channel.presenceState()))
  .subscribe(async (status) => {
    if (status === 'SUBSCRIBED') {
      await channel.track({ name, status: 'online' });
    }
  });

// on local edit, after the debounced Postgres upsert:
channel.send({ type: 'broadcast', event: 'edit', payload: { field, value, userId } });
```

No `unsubscribe`/disconnect handler is needed for presence *cleanup* —
Presence's `sync`/`join`/`leave` events fire automatically for every
client on the channel when someone's connection drops, which is exactly
the bug fix called out in the design spec.

## Local development

Supabase CLI local stack, not the hosted project, for day-to-day dev:

```
supabase init          # once, creates supabase/ config
supabase start         # local Postgres + Realtime + Auth + Studio
supabase db reset      # (re)apply migrations in supabase/migrations/
```

`.env.local` points the app at the local stack's URL/anon key (printed by
`supabase start`); `.env.production` (or Vercel project env vars) points
at the hosted project. Never commit either `.env` file — only
`.env.example` with placeholder values.

## Hosted project setup (done 2026-11-28)

- **Supabase project** `codeshare` (ref `xbfkwyvgqskjhgwaahty`, ap-southeast-2), linked
  via `supabase link`; migrations 0001–0006 applied with `supabase db push`.
- **Auth**: site URL `https://codeshare.in`; redirect allow-list `https://codeshare.in/**`,
  `https://www.codeshare.in/**`, Vercel preview URLs. Anonymous sign-ins and email
  confirmations on; 6-digit OTP. Subjects/templates from `supabase/templates/`.
- **Email**: custom SMTP via Resend (free tier: 3,000/month, 100/day) —
  host `smtp.resend.com:465`, user `resend`, password = a sending-only Resend API key
  (set in the dashboard only, never committed). Sender `no-reply@codeshare.in`.
  Supabase caps auth email at 30/hour once custom SMTP is on (Auth → Rate Limits).
  The built-in Supabase mailer is not usable in production: it only delivers to
  project team members and template edits are blocked without custom SMTP.
- **DNS (GoDaddy)**: Resend records `resend._domainkey` (TXT, DKIM), `send` and
  `rsend` (CNAME), `_dmarc` (TXT `v=DMARC1; p=none;`). Domain verified in Resend
  (region ap-northeast-1).
- **Vercel**: project `codeshare`, Git-connected; `main` auto-deploys to codeshare.in.
  `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` set for Production.

Re-pushing auth config: `supabase config push` sends the whole `config.toml`,
whose `site_url` is the local one — push from a copy with the production values
above, and review the diff (it also includes MFA/SMS/storage settings) before `--yes`.

## Google / GitHub sign-in

The auth modal offers "Continue with Google" and "Continue with GitHub". No
OTP is involved -- the provider has already verified the email. The flow is
`loginWithOAuth` in `src/lib/supabase.ts`:

1. While still anonymous, it mints a room-claim token (`create_room_claim`,
   migration 0007) and parks it in `localStorage` with the room to make
   private, if the Private switch opened the modal.
2. `signInWithOAuth` sends the browser to the provider, which returns to the
   same page (`redirectTo` = current URL).
3. On reload, an `onAuthStateChange` listener sees the real session and
   redeems the token (`claim_anonymous_rooms`), moving the visitor's anonymous
   rooms to the account -- for a new or existing provider account alike.

Supabase links a provider identity to an existing email/password user with the
same verified email automatically.

**Provider apps** (callback URL for both is `<SUPABASE_URL>/auth/v1/callback`,
i.e. `https://xbfkwyvgqskjhgwaahty.supabase.co/auth/v1/callback` hosted,
`http://127.0.0.1:54321/auth/v1/callback` locally):

- **Google**: Google Cloud Console → APIs & Services → Credentials → OAuth
  client ID (Web application). Add the callback URL under Authorized redirect
  URIs and `https://codeshare.in` under Authorized JavaScript origins.
- **GitHub**: Settings → Developer settings → OAuth Apps → New OAuth App.
  Homepage `https://codeshare.in`, Authorization callback URL = callback URL.

**Hosted**: Authentication → Sign In / Providers → enable Google and GitHub,
paste client id + secret. The existing redirect allow-list
(`https://codeshare.in/**`, …) already covers the return URL.

**Local**: put the credentials in `supabase/.env` (gitignored):

```
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=...
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=...
SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID=...
SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET=...
```

Both providers are `enabled = true` in `config.toml`, so `supabase/.env` must
exist before `supabase start` (restart with `supabase stop && supabase start`
after changing it). The apps: GitHub OAuth app "CodeShare" (one app, both
callback URLs registered) and Google Cloud project `codeshare-516210`
(OAuth client "CodeShare Web", both callback URLs registered). The Google app
starts in Testing mode -- publish it (Audience → Publish app) before public use.

**Google uses its own button, not the redirect.** The redirect flow sends
Google back to `<project>.supabase.co`, so Google's prompt said "continue to
xbfkwyvgqskjhgwaahty.supabase.co", which looked like phishing. The auth modal
renders Google Identity Services' button (`src/lib/googleIdentity.ts`) on
codeshare.in's own origin and passes the ID token to `signInWithIdToken`
(`loginWithGoogleIdToken`), with a SHA-256 nonce. Rooms are handed over in one
go, as for a password login. If the GIS script can't load, the modal falls
back to the redirect button. The client ID's Authorized JavaScript origins must
list every origin the app runs on (`https://codeshare.in`,
`http://localhost:5173`, `http://localhost:5199`, `http://localhost`).
GitHub still uses the redirect flow.

`redirectTo` drops the page's `#fragment`: Supabase appends `#access_token=…`,
so a stray `#` would produce `##access_token=…` and the login would be lost.
