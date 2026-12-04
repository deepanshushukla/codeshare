-- Break mode leaderboard: each player's best score, so the game can show a
-- global best next to the personal one.
--
-- One row per auth user (anonymous users included -- everyone has one). Only
-- reachable through the two functions below: submit_break_score() can only
-- raise the caller's own row, and break_global_best() returns a single number,
-- so no user ids or per-user scores are ever exposed.
--
-- The client is the referee here, so a determined cheater can post any score
-- up to the cap. That's an accepted trade-off for a casual break game; the cap
-- keeps an obviously fake number from sticking.

create table public.break_scores (
  user_id uuid primary key references auth.users(id) on delete cascade,
  best integer not null check (best >= 0 and best <= 2000),
  updated_at timestamptz not null default now()
);

create index break_scores_best_idx on public.break_scores (best desc);

alter table public.break_scores enable row level security;
revoke all on public.break_scores from anon, authenticated;

-- Records a finished run. Keeps the higher of the stored and submitted score
-- and returns the (possibly new) global best.
create or replace function public.submit_break_score(p_score integer)
returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_score is null or p_score < 0 or p_score > 2000 then
    raise exception 'invalid score';
  end if;
  if p_score > 0 then
    insert into public.break_scores (user_id, best)
      values (auth.uid(), p_score)
      on conflict (user_id) do update
        set best = excluded.best, updated_at = now()
        where public.break_scores.best < excluded.best;
  end if;
  return coalesce((select max(best) from public.break_scores), 0);
end;
$$;

create or replace function public.break_global_best()
returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(max(best), 0) from public.break_scores;
$$;

revoke all on function public.submit_break_score(integer) from public;
revoke all on function public.break_global_best() from public;
grant execute on function public.submit_break_score(integer) to authenticated;
grant execute on function public.break_global_best() to anon, authenticated;
