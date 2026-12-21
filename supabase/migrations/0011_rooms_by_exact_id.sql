-- Public rooms are "anyone with the link", not "anyone at all".
--
-- Until now the sessions policies were "read/update if public or yours". RLS
-- can't tell "open the room with this id" from "list every room", so anyone
-- holding the public anon key could page through every public room's code
-- (GET /rest/v1/sessions?is_private=eq.false) and rewrite them all in one
-- PATCH. Now:
--
--   * Direct table access (select/update) is owner-only. My Rooms and the
--     owner's privacy switch keep working unchanged.
--   * Anyone else reaches a room only by its exact id, through two functions:
--       get_session(id)          -> the row, if public or yours
--       save_session(id, fields) -> writes code fields of that one room
--   * Creating a room stays a plain INSERT (policy from 0005, unchanged).
--   * The Realtime channel policies (0004, 0006) asked "does a visible room
--     with this id exist" with a subquery that ran under the caller's own
--     (now owner-only) RLS, so collaborators would have been locked out of
--     live sync. They now ask a security definer helper instead.

-- 1. Owner-only direct access ------------------------------------------------

drop policy "read public or own sessions" on public.sessions;
create policy "owners read their own sessions"
  on public.sessions for select
  to authenticated
  using (owner_id = auth.uid());

drop policy "update own or public sessions" on public.sessions;
create policy "owners update their own sessions"
  on public.sessions for update
  to authenticated
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and (
      not is_private
      or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    )
  );

-- 2. Exact-id access for everyone with the link ------------------------------

create or replace function public.get_session(p_id text)
returns setof public.sessions
language sql stable security definer set search_path = '' as $$
  select s.*
    from public.sessions s
   where s.id = p_id
     and (not s.is_private or s.owner_id = auth.uid())
   limit 1;
$$;

-- Writes only the code fields and the derived title; ownership, privacy,
-- type and name stay out of reach (owners change those through the table).
-- Returns false when the room doesn't exist or isn't the caller's to edit.
create or replace function public.save_session(p_id text, p_fields jsonb)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_found boolean;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then
    raise exception 'fields must be an object';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_fields) k
     where k not in ('html', 'css', 'js', 'app_jsx', 'components_jsx', 'react_css', 'title')
  ) then
    raise exception 'unknown or read-only field';
  end if;

  update public.sessions s
     set html           = coalesce(p_fields ->> 'html', s.html),
         css            = coalesce(p_fields ->> 'css', s.css),
         js             = coalesce(p_fields ->> 'js', s.js),
         app_jsx        = coalesce(p_fields ->> 'app_jsx', s.app_jsx),
         components_jsx = coalesce(p_fields ->> 'components_jsx', s.components_jsx),
         react_css      = coalesce(p_fields ->> 'react_css', s.react_css),
         title          = coalesce(p_fields ->> 'title', s.title),
         updated_at     = now()
   where s.id = p_id
     and (not s.is_private or s.owner_id = auth.uid());
  get diagnostics v_found = row_count;
  return v_found;
end;
$$;

-- Used by the Realtime policies below.
create or replace function public.can_use_session_channel(p_id text, p_private boolean)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sessions s
     where s.id = p_id
       and case when p_private
                then s.owner_id = auth.uid()
                else (not s.is_private or s.owner_id = auth.uid())
           end
  );
$$;

-- `from public` alone isn't enough on Supabase: its default privileges also
-- grant new functions to anon explicitly.
revoke all on function public.get_session(text) from public, anon;
revoke all on function public.save_session(text, jsonb) from public, anon;
revoke all on function public.can_use_session_channel(text, boolean) from public, anon;
grant execute on function public.get_session(text) to authenticated;
grant execute on function public.save_session(text, jsonb) to authenticated;
grant execute on function public.can_use_session_channel(text, boolean) to authenticated;

-- 3. Realtime channel policies through the helper ----------------------------

drop policy "session channel visibility matches room visibility (read)" on realtime.messages;
drop policy "session channel visibility matches room visibility (write)" on realtime.messages;
drop policy "private session channel is owner-only (read)" on realtime.messages;
drop policy "private session channel is owner-only (write)" on realtime.messages;

create policy "session channel visibility matches room visibility (read)"
  on realtime.messages for select to authenticated
  using (
    realtime.topic() like 'session:%'
    and public.can_use_session_channel(substring(realtime.topic() from 9), false)
  );

create policy "session channel visibility matches room visibility (write)"
  on realtime.messages for insert to authenticated
  with check (
    realtime.topic() like 'session:%'
    and public.can_use_session_channel(substring(realtime.topic() from 9), false)
  );

create policy "private session channel is owner-only (read)"
  on realtime.messages for select to authenticated
  using (
    realtime.topic() like 'session-private:%'
    and public.can_use_session_channel(substring(realtime.topic() from 17), true)
  );

create policy "private session channel is owner-only (write)"
  on realtime.messages for insert to authenticated
  with check (
    realtime.topic() like 'session-private:%'
    and public.can_use_session_channel(substring(realtime.topic() from 17), true)
  );

-- 4. Same default-grant gap on earlier functions -------------------------------
-- 0009 and 0010 revoked only `from public`, so anon kept execute. Each already
-- refuses a caller with no auth.uid(), so this is tidiness, not a hole.
revoke all on function public.submit_break_score(integer) from anon;
revoke all on function public.submit_feedback(text, text, text, text, text) from anon;
revoke all on function public.claim_feedback_notice(uuid) from anon;
