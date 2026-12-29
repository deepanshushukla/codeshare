-- Explore's type filter (All / Web / React / Python): list_gallery takes an
-- optional session type. Leaving it out (or null) lists every type, exactly
-- as before, so clients that don't send it keep working.
--
-- The argument list changes, so drop and recreate (grants go with it).

drop function if exists public.list_gallery(timestamptz, integer);

create function public.list_gallery(
  p_before timestamptz default null,
  p_limit integer default 24,
  p_session_type text default null
)
returns table (id text, title text, session_type text, listed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.title, p.session_type, p.gallery_listed_at
    from public.published_rooms p
   where p.gallery_status = 'listed'
     and (p_before is null or p.gallery_listed_at < p_before)
     and (p_session_type is null or p.session_type = p_session_type)
   order by p.gallery_listed_at desc
   limit least(greatest(coalesce(p_limit, 24), 1), 60);
$$;

revoke all on function public.list_gallery(timestamptz, integer, text) from public;
grant execute on function public.list_gallery(timestamptz, integer, text) to anon, authenticated;
