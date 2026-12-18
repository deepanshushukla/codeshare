-- Feedback form: messages visitors send from the landing page or a room.
--
-- Write-only for clients. Nobody can read the table through the API -- you
-- read it in the Supabase dashboard (and get an email per message, see
-- api/feedback.ts). Reachable only through the two functions below:
--
--   submit_feedback()        stores a message for the caller, rate limited per
--                            auth user (anonymous users included -- everyone
--                            has one), and returns the new row's id.
--   claim_feedback_notice()  hands that row back exactly once, to the user who
--                            wrote it, so the email function can send it. A
--                            replayed or forged call gets nothing, so the
--                            function can't be used to send mail on its own.

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('bug', 'idea', 'other')),
  message text not null check (char_length(message) between 1 and 4000),
  email text check (email is null or char_length(email) <= 320),
  page_url text check (page_url is null or char_length(page_url) <= 2000),
  user_agent text check (user_agent is null or char_length(user_agent) <= 500),
  created_at timestamptz not null default now(),
  notified_at timestamptz
);

create index feedback_user_created_idx on public.feedback (user_id, created_at desc);

alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

create or replace function public.submit_feedback(
  p_kind text,
  p_message text,
  p_email text,
  p_page_url text,
  p_user_agent text
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_message text := btrim(coalesce(p_message, ''));
  v_email text := nullif(btrim(coalesce(p_email, '')), '');
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if v_message = '' then
    raise exception 'empty message';
  end if;
  -- 5 an hour, 20 a day per user: plenty for a person, a wall for a script.
  if (select count(*) from public.feedback
        where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.feedback
        where user_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'rate limited' using errcode = 'P0001', hint = 'rate_limited';
  end if;

  insert into public.feedback (user_id, kind, message, email, page_url, user_agent)
    values (
      auth.uid(),
      case when p_kind in ('bug', 'idea', 'other') then p_kind else 'other' end,
      left(v_message, 4000),
      left(v_email, 320),
      left(p_page_url, 2000),
      left(p_user_agent, 500)
    )
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.claim_feedback_notice(p_id uuid)
returns table (kind text, message text, email text, page_url text, user_agent text, created_at timestamptz)
language sql security definer set search_path = '' as $$
  update public.feedback f
     set notified_at = now()
   where f.id = p_id
     and f.user_id = auth.uid()
     and f.notified_at is null
  returning f.kind, f.message, f.email, f.page_url, f.user_agent, f.created_at;
$$;

revoke all on function public.submit_feedback(text, text, text, text, text) from public;
revoke all on function public.claim_feedback_notice(uuid) from public;
grant execute on function public.submit_feedback(text, text, text, text, text) to authenticated;
grant execute on function public.claim_feedback_notice(uuid) to authenticated;
