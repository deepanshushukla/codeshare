-- Python mode: a room type whose code is one main.py plus a requirements.txt
-- (the Packages tab). Both run in the browser through Pyodide; nothing here
-- executes code. Rooms, publish and the gallery all carry the two new fields.

-- 1. Rooms ---------------------------------------------------------------------

alter table public.sessions
  add column python_code text not null default '',
  add column python_packages text not null default '';

alter table public.sessions
  drop constraint session_type_valid,
  add constraint session_type_valid check (session_type in ('web', 'react', 'python')),
  add constraint python_code_length check (char_length(python_code) < 200000),
  add constraint python_packages_length check (char_length(python_packages) < 20000);

-- Same as 0011, plus the two Python fields. get_session returns s.*, so it
-- already includes the new columns.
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
     where k not in ('html', 'css', 'js', 'app_jsx', 'components_jsx', 'react_css',
                     'python_code', 'python_packages', 'title')
  ) then
    raise exception 'unknown or read-only field';
  end if;

  update public.sessions s
     set html            = coalesce(p_fields ->> 'html', s.html),
         css             = coalesce(p_fields ->> 'css', s.css),
         js              = coalesce(p_fields ->> 'js', s.js),
         app_jsx         = coalesce(p_fields ->> 'app_jsx', s.app_jsx),
         components_jsx  = coalesce(p_fields ->> 'components_jsx', s.components_jsx),
         react_css       = coalesce(p_fields ->> 'react_css', s.react_css),
         python_code     = coalesce(p_fields ->> 'python_code', s.python_code),
         python_packages = coalesce(p_fields ->> 'python_packages', s.python_packages),
         title           = coalesce(p_fields ->> 'title', s.title),
         updated_at      = now()
   where s.id = p_id
     and (not s.is_private or s.owner_id = auth.uid());
  get diagnostics v_found = row_count;
  return v_found;
end;
$$;

-- 2. Published snapshots ---------------------------------------------------------

alter table public.published_rooms
  add column python_code text not null default '',
  add column python_packages text not null default '';

alter table public.published_rooms
  drop constraint published_session_type_valid,
  add constraint published_session_type_valid check (session_type in ('web', 'react', 'python')),
  add constraint published_python_code_length check (char_length(python_code) < 200000),
  add constraint published_python_packages_length check (char_length(python_packages) < 20000);

-- Same body as 0013, plus the two Python fields.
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
           python_code = v_room.python_code,
           python_packages = v_room.python_packages,
           updated_at = now(),
           gallery_status = case when gallery_status in ('listed', 'pending') then 'pending' else gallery_status end,
           gallery_submitted_at = case when gallery_status in ('listed', 'pending') then now() else gallery_submitted_at end,
           gallery_notified_at = case when gallery_status in ('listed', 'pending') then null else gallery_notified_at end
     where id = v_existing.id;
    return v_existing.id;
  end if;

  v_id := substr(md5(gen_random_uuid()::text), 1, 16);
  insert into public.published_rooms
    (id, session_id, published_by, session_type, title, html, css, js, app_jsx, components_jsx, react_css,
     python_code, python_packages)
  values
    (v_id, p_session_id, auth.uid(), v_room.session_type,
     coalesce(nullif(trim(v_room.name), ''), v_room.title),
     v_room.html, v_room.css, v_room.js, v_room.app_jsx, v_room.components_jsx, v_room.react_css,
     v_room.python_code, v_room.python_packages);
  return v_id;
end;
$$;

-- Return type changes, so drop and recreate (grants go with it).
drop function if exists public.get_published(text);
create function public.get_published(p_id text)
returns table (
  id text, session_type text, title text,
  html text, css text, js text,
  app_jsx text, components_jsx text, react_css text,
  python_code text, python_packages text,
  updated_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.session_type, p.title, p.html, p.css, p.js,
         p.app_jsx, p.components_jsx, p.react_css,
         p.python_code, p.python_packages, p.updated_at
    from public.published_rooms p
   where p.id = p_id;
$$;

revoke all on function public.get_published(text) from public;
grant execute on function public.get_published(text) to anon, authenticated;
