-- Publish: a frozen, read-only snapshot of a room at its own link (/p/:id),
-- so people can share something finished (a game, a demo) without handing
-- out the room link, where every visitor can edit.
--
--   * One publication per room. Publishing again replaces the snapshot.
--   * The publication id is separate from the room id, so the public link
--     never reveals (or grants edit access to) the room behind it.
--   * Only someone who can open the room may publish it. After that, only the
--     person who published it or the room's owner may update or unpublish it.
--   * Readers get one publication by exact id (get_published); nothing can be
--     listed. Same rule as rooms since 0011.

create table public.published_rooms (
  id text primary key,
  session_id text not null unique references public.sessions(id) on delete cascade,
  published_by uuid not null references auth.users(id) on delete cascade,
  session_type text not null default 'web',
  title text not null default '',
  html text not null default '',
  css text not null default '',
  js text not null default '',
  app_jsx text not null default '',
  components_jsx text not null default '',
  react_css text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint published_session_type_valid check (session_type in ('web', 'react')),
  constraint published_html_length check (char_length(html) < 200000),
  constraint published_css_length check (char_length(css) < 200000),
  constraint published_js_length check (char_length(js) < 200000),
  constraint published_app_jsx_length check (char_length(app_jsx) < 200000),
  constraint published_components_jsx_length check (char_length(components_jsx) < 200000),
  constraint published_react_css_length check (char_length(react_css) < 200000)
);

-- RLS on with no policies: no direct table access at all, only the functions.
alter table public.published_rooms enable row level security;

-- Snapshot the room's current saved content. Returns the publication id.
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
           updated_at = now()
     where id = v_existing.id;
    return v_existing.id;
  end if;

  -- 16 hex chars of md5 over a random uuid: ~64 unguessable bits.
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

-- Removes the room's publication. Returns false if there was nothing to remove.
create or replace function public.unpublish_session(p_session_id text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_found boolean;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from public.published_rooms p
   using public.sessions s
   where p.session_id = p_session_id
     and s.id = p.session_id
     and (p.published_by = auth.uid() or s.owner_id = auth.uid());
  get diagnostics v_found = row_count;
  return v_found;
end;
$$;

-- The publication of a room the caller can open, so the room menu can show
-- "Copy published link" / "Unpublish". can_manage: may update or unpublish.
create or replace function public.get_session_publication(p_session_id text)
returns table (id text, updated_at timestamptz, can_manage boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.updated_at, (p.published_by = auth.uid() or s.owner_id = auth.uid())
    from public.published_rooms p
    join public.sessions s on s.id = p.session_id
   where p.session_id = p_session_id
     and (not s.is_private or s.owner_id = auth.uid());
$$;

-- One publication by exact id, for the /p/:id page. Open to anyone, signed in
-- or not: it's published. Never returns the room id or the publisher.
create or replace function public.get_published(p_id text)
returns table (
  id text, session_type text, title text,
  html text, css text, js text,
  app_jsx text, components_jsx text, react_css text,
  updated_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.session_type, p.title, p.html, p.css, p.js,
         p.app_jsx, p.components_jsx, p.react_css, p.updated_at
    from public.published_rooms p
   where p.id = p_id;
$$;

revoke all on function public.publish_session(text) from public, anon;
revoke all on function public.unpublish_session(text) from public, anon;
revoke all on function public.get_session_publication(text) from public, anon;
revoke all on function public.get_published(text) from public;
grant execute on function public.publish_session(text) to authenticated;
grant execute on function public.unpublish_session(text) to authenticated;
grant execute on function public.get_session_publication(text) to authenticated;
grant execute on function public.get_published(text) to anon, authenticated;
