-- Gallery: a public /explore list of published rooms, reviewed before listing.
--
--   * A publisher with a real account (not anonymous) asks to list their
--     publication. It goes to 'pending' and the maintainer is emailed.
--   * Only gallery admins (private.gallery_admins, by account email) can
--     approve, reject, hide or unlist. They do it on /review while logged in.
--   * Republishing a listed or pending entry changes its content, so it goes
--     back to 'pending': nothing unreviewed is ever listed.
--   * list_gallery() is the only listing function, and it returns 'listed'
--     entries only.
--
-- Status: none -> pending -> listed | rejected; listed -> hidden (after a
-- report) or none (withdrawn/unlisted). A rejected or hidden entry can be
-- resubmitted only after it has been republished.

alter table public.published_rooms
  add column gallery_status text not null default 'none',
  add column gallery_submitted_by uuid references auth.users(id) on delete set null,
  add column gallery_submitted_at timestamptz,
  add column gallery_notified_at timestamptz,
  add column gallery_reviewed_at timestamptz,
  add column gallery_listed_at timestamptz,
  add constraint gallery_status_valid
    check (gallery_status in ('none', 'pending', 'listed', 'rejected', 'hidden'));

create index published_rooms_gallery_listed
  on public.published_rooms (gallery_listed_at desc)
  where gallery_status = 'listed';

-- Admins live outside the API-exposed schema. Add one with:
--   insert into private.gallery_admins (email) values ('you@example.com');
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.gallery_admins (
  email text primary key check (email = lower(email))
);

create or replace function public.is_gallery_admin()
returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
     and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
     and exists (
       select 1 from private.gallery_admins a
        where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
     );
$$;

-- Republishing resets review: same body as 0012, plus the gallery reset.
create or replace function public.publish_session(p_session_id text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_room public.sessions%rowtype;
  v_existing public.published_rooms%rowtype;
  v_id text;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  select * into v_room
    from public.sessions s
   where s.id = p_session_id
     and (not s.is_private or s.owner_id = auth.uid());
  if not found then
    raise exception 'room not found';
  end if;

  select * into v_existing from public.published_rooms p where p.session_id = p_session_id;
  if found then
    if v_existing.published_by <> auth.uid() and v_room.owner_id is distinct from auth.uid() then
      raise exception 'already published by someone else';
    end if;
    update public.published_rooms
       set session_type = v_room.session_type,
           title = coalesce(nullif(trim(v_room.name), ''), v_room.title),
           html = v_room.html,
           css = v_room.css,
           js = v_room.js,
           app_jsx = v_room.app_jsx,
           components_jsx = v_room.components_jsx,
           react_css = v_room.react_css,
           updated_at = now(),
           gallery_status = case when gallery_status in ('listed', 'pending') then 'pending' else gallery_status end,
           gallery_submitted_at = case when gallery_status in ('listed', 'pending') then now() else gallery_submitted_at end,
           gallery_notified_at = case when gallery_status in ('listed', 'pending') then null else gallery_notified_at end
     where id = v_existing.id;
    return v_existing.id;
  end if;

  v_id := substr(md5(gen_random_uuid()::text), 1, 16);
  insert into public.published_rooms
    (id, session_id, published_by, session_type, title, html, css, js, app_jsx, components_jsx, react_css)
  values
    (v_id, p_session_id, auth.uid(), v_room.session_type,
     coalesce(nullif(trim(v_room.name), ''), v_room.title),
     v_room.html, v_room.css, v_room.js, v_room.app_jsx, v_room.components_jsx, v_room.react_css);
  return v_id;
end;
$$;

-- Return type changes, so drop and recreate.
drop function if exists public.get_session_publication(text);
create function public.get_session_publication(p_session_id text)
returns table (id text, updated_at timestamptz, can_manage boolean, gallery_status text, can_submit boolean)
language sql stable security definer set search_path = '' as $$
  select p.id,
         p.updated_at,
         (p.published_by = auth.uid() or s.owner_id = auth.uid()) as can_manage,
         p.gallery_status,
         (p.published_by = auth.uid() or s.owner_id = auth.uid())
           and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
           and (p.gallery_status = 'none'
                or (p.gallery_status in ('rejected', 'hidden')
                    and p.updated_at > coalesce(p.gallery_reviewed_at, '-infinity'::timestamptz))) as can_submit
    from public.published_rooms p
    join public.sessions s on s.id = p.session_id
   where p.session_id = p_session_id
     and (not s.is_private or s.owner_id = auth.uid());
$$;

create or replace function public.request_gallery_listing(p_session_id text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_pub public.published_rooms%rowtype;
  v_owner uuid;
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'account required';
  end if;

  select p.* into v_pub from public.published_rooms p where p.session_id = p_session_id;
  if not found then
    raise exception 'not published';
  end if;
  select s.owner_id into v_owner from public.sessions s where s.id = p_session_id;
  if v_pub.published_by <> auth.uid() and v_owner is distinct from auth.uid() then
    raise exception 'not allowed';
  end if;

  if v_pub.gallery_status in ('pending', 'listed') then
    return v_pub.gallery_status;
  end if;
  if v_pub.gallery_status in ('rejected', 'hidden')
     and v_pub.updated_at <= coalesce(v_pub.gallery_reviewed_at, '-infinity'::timestamptz) then
    raise exception 'republish before resubmitting';
  end if;

  if (select count(*) from public.published_rooms p
       where p.gallery_submitted_by = auth.uid() and p.gallery_status = 'pending') >= 3 then
    raise exception 'too many pending';
  end if;
  if (select count(*) from public.published_rooms p
       where p.gallery_submitted_by = auth.uid()
         and p.gallery_submitted_at > now() - interval '1 day') >= 10 then
    raise exception 'too many submissions';
  end if;

  update public.published_rooms
     set gallery_status = 'pending',
         gallery_submitted_by = auth.uid(),
         gallery_submitted_at = now(),
         gallery_notified_at = null
   where id = v_pub.id;
  return 'pending';
end;
$$;

create or replace function public.withdraw_gallery_listing(p_session_id text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_found boolean;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  update public.published_rooms p
     set gallery_status = 'none', gallery_listed_at = null
    from public.sessions s
   where p.session_id = p_session_id
     and s.id = p.session_id
     and p.gallery_status in ('pending', 'listed')
     and (p.published_by = auth.uid() or s.owner_id = auth.uid());
  get diagnostics v_found = row_count;
  return v_found;
end;
$$;

-- For api/gallery-notify: the pending submission, once, to its submitter.
create or replace function public.claim_gallery_notice(p_id text)
returns table (id text, title text, session_type text, submitted_at timestamptz)
language sql volatile security definer set search_path = '' as $$
  update public.published_rooms p
     set gallery_notified_at = now()
   where p.id = p_id
     and p.gallery_status = 'pending'
     and p.gallery_notified_at is null
     and p.gallery_submitted_by = auth.uid()
  returning p.id, p.title, p.session_type, p.gallery_submitted_at;
$$;

-- The public gallery: listed entries only, newest first, keyset paginated.
create or replace function public.list_gallery(p_before timestamptz default null, p_limit integer default 24)
returns table (id text, title text, session_type text, listed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.title, p.session_type, p.gallery_listed_at
    from public.published_rooms p
   where p.gallery_status = 'listed'
     and (p_before is null or p.gallery_listed_at < p_before)
   order by p.gallery_listed_at desc
   limit least(greatest(coalesce(p_limit, 24), 1), 60);
$$;

-- Admin: the review queue (pending first) and everything listed or hidden.
create or replace function public.list_gallery_review()
returns table (id text, title text, session_type text, gallery_status text, submitted_at timestamptz, listed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_gallery_admin() then
    raise exception 'not allowed';
  end if;
  return query
    select p.id, p.title, p.session_type, p.gallery_status, p.gallery_submitted_at, p.gallery_listed_at
      from public.published_rooms p
     where p.gallery_status in ('pending', 'listed', 'hidden')
     order by (p.gallery_status = 'pending') desc, coalesce(p.gallery_submitted_at, p.gallery_listed_at) desc
     limit 200;
end;
$$;

-- Admin: status of one entry (content comes from get_published).
create or replace function public.get_gallery_status(p_id text)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_status text;
begin
  if not public.is_gallery_admin() then
    raise exception 'not allowed';
  end if;
  select p.gallery_status into v_status from public.published_rooms p where p.id = p_id;
  return v_status;
end;
$$;

-- Admin: approve | reject | hide | unlist. Returns the new status.
create or replace function public.moderate_gallery(p_id text, p_action text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_new text;
begin
  if not public.is_gallery_admin() then
    raise exception 'not allowed';
  end if;
  select p.gallery_status into v_status from public.published_rooms p where p.id = p_id for update;
  if not found then
    raise exception 'not found';
  end if;

  v_new := case
    when p_action = 'approve' and v_status in ('pending', 'hidden') then 'listed'
    when p_action = 'reject' and v_status = 'pending' then 'rejected'
    when p_action = 'hide' and v_status in ('listed', 'pending') then 'hidden'
    when p_action = 'unlist' and v_status in ('listed', 'hidden') then 'none'
    else null
  end;
  if v_new is null then
    raise exception 'cannot % an entry that is %', p_action, v_status;
  end if;

  update public.published_rooms
     set gallery_status = v_new,
         gallery_reviewed_at = now(),
         gallery_listed_at = case
           when v_new = 'listed' then coalesce(gallery_listed_at, now())
           when v_new = 'none' then null
           else gallery_listed_at
         end
   where id = p_id;
  return v_new;
end;
$$;

revoke all on function public.is_gallery_admin() from public, anon;
revoke all on function public.get_session_publication(text) from public, anon;
revoke all on function public.request_gallery_listing(text) from public, anon;
revoke all on function public.withdraw_gallery_listing(text) from public, anon;
revoke all on function public.claim_gallery_notice(text) from public, anon;
revoke all on function public.list_gallery(timestamptz, integer) from public;
revoke all on function public.list_gallery_review() from public, anon;
revoke all on function public.get_gallery_status(text) from public, anon;
revoke all on function public.moderate_gallery(text, text) from public, anon;
grant execute on function public.is_gallery_admin() to authenticated;
grant execute on function public.get_session_publication(text) to authenticated;
grant execute on function public.request_gallery_listing(text) to authenticated;
grant execute on function public.withdraw_gallery_listing(text) to authenticated;
grant execute on function public.claim_gallery_notice(text) to authenticated;
grant execute on function public.list_gallery(timestamptz, integer) to anon, authenticated;
grant execute on function public.list_gallery_review() to authenticated;
grant execute on function public.get_gallery_status(text) to authenticated;
grant execute on function public.moderate_gallery(text, text) to authenticated;
