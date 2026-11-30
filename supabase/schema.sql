-- =====================================================================
-- NeonPlay — complete database setup.
-- Paste this whole file into Supabase → SQL Editor and click Run.
-- It is safe to run again at any time (it only adds or updates things).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Player profiles and leaderboard scores
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[A-Za-z0-9_]{3,16}$'),
  avatar jsonb not null default '{"emoji":"🎮","color":"violet"}',
  xp integer not null default 0 check (xp >= 0),
  level integer not null default 1,
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
create index if not exists profiles_xp_idx on public.profiles (xp desc);
create index if not exists profiles_username_lower_idx on public.profiles (lower(username));

create table if not exists public.scores (
  user_id uuid not null references auth.users (id) on delete cascade,
  game_id text not null,
  score double precision not null check (score >= 0),
  username text not null,
  avatar jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id)
);
create index if not exists scores_game_score_idx on public.scores (game_id, score);

-- any well-formed game id (new games never need a database change)
alter table public.scores drop constraint if exists scores_game_id_check;
alter table public.scores add constraint scores_game_id_check check (game_id ~ '^[a-z0-9]{2,20}$');

-- Newer Supabase projects don't expose new tables to the website automatically.
-- chess ratings (only the server's chess functions may change these)
alter table public.profiles add column if not exists chess_rating integer not null default 1200;
alter table public.profiles add column if not exists chess_peak integer not null default 1200;
alter table public.profiles add column if not exists chess_games integer not null default 0;
alter table public.profiles add column if not exists chess_wins integer not null default 0;
alter table public.profiles add column if not exists chess_losses integer not null default 0;
alter table public.profiles add column if not exists chess_draws integer not null default 0;
create index if not exists profiles_chess_rating_idx on public.profiles (chess_rating desc) where chess_games > 0;

grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.scores to anon, authenticated;
grant insert, update on public.scores to authenticated;
-- players may save their own progress, but not touch their chess rating columns
revoke insert, update on public.profiles from authenticated;
grant insert (id, username, avatar, xp, level, data, updated_at) on public.profiles to authenticated;
grant update (id, username, avatar, xp, level, data, updated_at) on public.profiles to authenticated;

alter table public.profiles enable row level security;
alter table public.scores enable row level security;

-- Leaderboards are public; players can only write their own rows.
drop policy if exists "profiles readable" on public.profiles;
create policy "profiles readable" on public.profiles for select using (true);
drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update using (auth.uid() = id);

drop policy if exists "scores readable" on public.scores;
create policy "scores readable" on public.scores for select using (true);
drop policy if exists "scores insert own" on public.scores;
create policy "scores insert own" on public.scores for insert with check (auth.uid() = user_id);
drop policy if exists "scores update own" on public.scores;
create policy "scores update own" on public.scores for update using (auth.uid() = user_id);


-- ---------------------------------------------------------------------
-- 2. Sign-up: create the profile row, and skip email verification
-- ---------------------------------------------------------------------
-- Creates a profile for every new account. If the chosen username is
-- missing, invalid or already taken, a free variant is used instead, so
-- this can never make a sign-up fail.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  base text := coalesce(new.raw_user_meta_data ->> 'username', '');
  candidate text;
  n integer := 0;
begin
  if base !~ '^[A-Za-z0-9_]{3,16}$' then
    base := 'player_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  candidate := base;
  while exists (select 1 from public.profiles where lower(username) = lower(candidate)) loop
    n := n + 1;
    candidate := left(base, 15 - length(n::text)) || '_' || n;
  end loop;
  insert into public.profiles (id, username) values (new.id, candidate) on conflict (id) do nothing;
  return new;
exception when others then
  return new; -- never block a sign-up because of the profile
end $$;

-- The statements that touch Supabase's own auth tables are wrapped so that,
-- if your project doesn't allow one of them, the rest of this file still runs.
do $$
begin
  drop trigger if exists on_auth_user_created on auth.users;
  create trigger on_auth_user_created after insert on auth.users
    for each row execute function public.handle_new_user();
exception when others then
  raise notice 'Could not create the profile trigger (%). Profiles will still be created by the website.', sqlerrm;
end $$;

-- Mark every new account's email as confirmed, so players can log in
-- straight away without clicking a link in an email.
create or replace function public.auto_confirm_email()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is null then
    new.email_confirmed_at := now();
  end if;
  return new;
end $$;

do $$
begin
  drop trigger if exists auto_confirm_email on auth.users;
  create trigger auto_confirm_email before insert on auth.users
    for each row execute function public.auto_confirm_email();
  -- confirm anyone who already signed up but never clicked the email link
  update auth.users set email_confirmed_at = now() where email_confirmed_at is null;
exception when others then
  raise notice 'Could not auto-confirm emails (%). Turn off "Confirm email" under Authentication → Sign In / Providers → Email.', sqlerrm;
end $$;

-- give older accounts a profile if they are missing one
do $$
begin
  insert into public.profiles (id, username)
  select u.id, 'player_' || substr(replace(u.id::text, '-', ''), 1, 8)
  from auth.users u
  where not exists (select 1 from public.profiles p where p.id = u.id)
  on conflict do nothing;
exception when others then
  raise notice 'Skipped backfilling profiles (%).', sqlerrm;
end $$;


-- ---------------------------------------------------------------------
-- 3. Online chess
-- Players never write to this table directly: every change goes through
-- the functions below, which check whose turn it is and run the chess
-- clocks on the server.
-- ---------------------------------------------------------------------
create table if not exists public.chess_games (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  is_private boolean not null default false,
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished', 'cancelled')),
  created_by uuid not null references auth.users (id) on delete cascade,
  white uuid references auth.users (id) on delete set null,
  black uuid references auth.users (id) on delete set null,
  white_name text,
  black_name text,
  white_avatar jsonb,
  black_avatar jsonb,
  time_ms integer not null check (time_ms between 60000 and 3600000),
  white_ms integer not null,
  black_ms integer not null,
  moves jsonb not null default '[]'::jsonb,
  last_move_at timestamptz,
  draw_offer text check (draw_offer in ('w', 'b')),
  winner text check (winner in ('w', 'b')),
  result_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.chess_games add column if not exists seen_at timestamptz not null default now();
alter table public.chess_games add column if not exists rematch_id uuid;
alter table public.chess_games add column if not exists rematch_by text;
alter table public.chess_games add column if not exists rated boolean not null default true;
alter table public.chess_games add column if not exists rating_done boolean not null default false;
alter table public.chess_games add column if not exists white_rating integer;
alter table public.chess_games add column if not exists black_rating integer;
alter table public.chess_games add column if not exists white_delta integer;
alter table public.chess_games add column if not exists black_delta integer;
create index if not exists chess_games_waiting_idx on public.chess_games (status, is_private, time_ms, created_at);
create index if not exists chess_games_white_idx on public.chess_games (white);
create index if not exists chess_games_black_idx on public.chess_games (black);

alter table public.chess_games enable row level security;
grant select on public.chess_games to authenticated;

drop policy if exists "chess players can read their games" on public.chess_games;
create policy "chess players can read their games" on public.chess_games
  for select to authenticated
  using (auth.uid() = white or auth.uid() = black or auth.uid() = created_by);

-- live updates
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chess_games') then
    alter publication supabase_realtime add table public.chess_games;
  end if;
end $$;

-- helpers --------------------------------------------------------------
create or replace function public.chess_color_of(g public.chess_games, uid uuid)
returns text language sql immutable as $$
  select case when g.white = uid then 'w' when g.black = uid then 'b' else null end
$$;

create or replace function public.chess_turn_of(g public.chess_games)
returns text language sql immutable as $$
  select case when jsonb_array_length(g.moves) % 2 = 0 then 'w' else 'b' end
$$;

-- ms the side to move has used since the last move (clocks start once both sides have moved)
create or replace function public.chess_elapsed_ms(g public.chess_games)
returns integer language sql stable as $$
  select case
    when g.status <> 'active' or g.last_move_at is null or jsonb_array_length(g.moves) < 2 then 0
    else greatest(0, floor(extract(epoch from (now() - g.last_move_at)) * 1000))::integer
  end
$$;

create or replace function public.chess_rating_of(uid uuid)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce((select chess_rating from public.profiles where id = uid), 1200)
$$;

drop function if exists public.chess_create(integer, boolean, text, jsonb, text);
create or replace function public.chess_create(p_time_ms integer, p_private boolean, p_name text, p_avatar jsonb, p_color text, p_rated boolean)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  g public.chess_games;
  as_white boolean := coalesce(p_color = 'w', random() < 0.5);
  r integer := public.chess_rating_of(auth.uid());
begin
  if uid is null then raise exception 'Log in to play online'; end if;
  insert into public.chess_games (code, is_private, rated, created_by, white, black, white_name, black_name, white_avatar, black_avatar, white_rating, black_rating, time_ms, white_ms, black_ms, seen_at)
  values (
    upper(substr(md5(gen_random_uuid()::text), 1, 6)), coalesce(p_private, false), coalesce(p_rated, true), uid,
    case when as_white then uid end, case when as_white then null else uid end,
    case when as_white then left(p_name, 16) end, case when as_white then null else left(p_name, 16) end,
    case when as_white then p_avatar end, case when as_white then null else p_avatar end,
    case when as_white then r end, case when as_white then null else r end,
    p_time_ms, p_time_ms, p_time_ms, now())
  returning * into g;
  return g;
end $$;

create or replace function public.chess_take_seat(g public.chess_games, uid uuid, p_name text, p_avatar jsonb)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare r public.chess_games;
begin
  update public.chess_games set
    white = coalesce(white, case when white is null then uid end),
    black = coalesce(black, case when black is null and white is not null then uid end),
    white_name = coalesce(white_name, case when white is null then left(p_name, 16) end),
    black_name = coalesce(black_name, case when black is null and white is not null then left(p_name, 16) end),
    white_avatar = coalesce(white_avatar, case when white is null then p_avatar end),
    black_avatar = coalesce(black_avatar, case when black is null and white is not null then p_avatar end),
    white_rating = coalesce(white_rating, case when white is null then public.chess_rating_of(uid) end),
    black_rating = coalesce(black_rating, case when black is null and white is not null then public.chess_rating_of(uid) end),
    status = 'active', last_move_at = now(), updated_at = now()
  where id = g.id
  returning * into r;
  return r;
end $$;

-- Ends a game and, for rated games, updates both players' Elo ratings (once).
create or replace function public.chess_finish(p_id uuid, p_winner text, p_reason text)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare
  r public.chess_games;
  wr integer; br integer; wg integer; bg integer;
  ew double precision; sw double precision;
  kw integer; kb integer; dw integer; db integer;
begin
  update public.chess_games set status = 'finished', winner = p_winner, result_reason = p_reason, draw_offer = null, updated_at = now()
   where id = p_id returning * into r;
  -- games that never really started (fewer than 2 moves) don't count
  if r.rated and not r.rating_done and r.white is not null and r.black is not null and jsonb_array_length(r.moves) >= 2 then
    select chess_rating, chess_games into wr, wg from public.profiles where id = r.white for update;
    select chess_rating, chess_games into br, bg from public.profiles where id = r.black for update;
    wr := coalesce(wr, 1200); br := coalesce(br, 1200); wg := coalesce(wg, 0); bg := coalesce(bg, 0);
    ew := 1.0 / (1.0 + power(10.0, (br - wr) / 400.0));
    sw := case when p_winner = 'w' then 1.0 when p_winner = 'b' then 0.0 else 0.5 end;
    kw := case when wg < 30 then 40 else 20 end;  -- new players' ratings move faster
    kb := case when bg < 30 then 40 else 20 end;
    dw := round(kw * (sw - ew));
    db := round(kb * ((1 - sw) - (1 - ew)));
    update public.profiles set
      chess_rating = greatest(100, chess_rating + dw),
      chess_peak = greatest(chess_peak, chess_rating + dw),
      chess_games = chess_games + 1,
      chess_wins = chess_wins + (case when sw = 1 then 1 else 0 end),
      chess_losses = chess_losses + (case when sw = 0 then 1 else 0 end),
      chess_draws = chess_draws + (case when sw = 0.5 then 1 else 0 end)
    where id = r.white;
    update public.profiles set
      chess_rating = greatest(100, chess_rating + db),
      chess_peak = greatest(chess_peak, chess_rating + db),
      chess_games = chess_games + 1,
      chess_wins = chess_wins + (case when sw = 0 then 1 else 0 end),
      chess_losses = chess_losses + (case when sw = 1 then 1 else 0 end),
      chess_draws = chess_draws + (case when sw = 0.5 then 1 else 0 end)
    where id = r.black;
    update public.chess_games set rating_done = true, white_delta = dw, black_delta = db, white_rating = coalesce(white_rating, wr), black_rating = coalesce(black_rating, br)
     where id = p_id returning * into r;
  end if;
  return r;
end $$;

-- public game functions ------------------------------------------------
create or replace function public.chess_new_game(p_time_ms integer, p_private boolean, p_name text, p_avatar jsonb)
returns public.chess_games language plpgsql security definer set search_path = public as $$
begin
  -- games against a friend are friendly (unrated); quick-match games are rated
  return public.chess_create(p_time_ms, p_private, p_name, p_avatar, null, not coalesce(p_private, false));
end $$;

create or replace function public.chess_find_match(p_time_ms integer, p_name text, p_avatar jsonb)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  g public.chess_games;
begin
  if uid is null then raise exception 'Log in to play online'; end if;
  -- someone else waiting with the same time control, still on the page (heartbeat in the last 25 s)?
  -- prefer the opponent whose rating is closest to yours
  select * into g from public.chess_games
   where status = 'waiting' and not is_private and time_ms = p_time_ms and created_by <> uid
     and seen_at > now() - interval '25 seconds'
   order by abs(coalesce(white_rating, black_rating, 1200) - public.chess_rating_of(uid)), created_at
   limit 1
   for update skip locked;
  if found then
    return public.chess_take_seat(g, uid, p_name, p_avatar);
  end if;
  -- already waiting myself? reuse that seat
  select * into g from public.chess_games
   where status = 'waiting' and not is_private and time_ms = p_time_ms and created_by = uid
   order by created_at desc limit 1 for update;
  if found then
    update public.chess_games set seen_at = now() where id = g.id returning * into g;
    return g;
  end if;
  return public.chess_create(p_time_ms, false, p_name, p_avatar, null, true);
end $$;

-- the waiting player's page calls this every few seconds
create or replace function public.chess_heartbeat(p_id uuid)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.chess_games;
begin
  update public.chess_games set seen_at = now()
   where id = p_id and created_by = uid and status = 'waiting'
   returning * into g;
  if not found then
    select * into g from public.chess_games where id = p_id and (white = uid or black = uid or created_by = uid);
  end if;
  return g;
end $$;

create or replace function public.chess_join(p_code text, p_name text, p_avatar jsonb)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  g public.chess_games;
begin
  if uid is null then raise exception 'Log in to play online'; end if;
  select * into g from public.chess_games where code = upper(trim(p_code)) for update;
  if not found then raise exception 'Game not found — check the code'; end if;
  if g.white = uid or g.black = uid then return g; end if;
  if g.status = 'cancelled' then raise exception 'That invite was cancelled'; end if;
  if g.status <> 'waiting' then raise exception 'That game has already started or ended'; end if;
  return public.chess_take_seat(g, uid, p_name, p_avatar);
end $$;

create or replace function public.chess_move(p_id uuid, p_from integer, p_to integer, p_promo text, p_result text default null, p_winner text default null)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  g public.chess_games;
  me text;
  left_ms integer;
begin
  select * into g from public.chess_games where id = p_id for update;
  if not found then raise exception 'Game not found'; end if;
  me := public.chess_color_of(g, uid);
  if me is null then raise exception 'You are not playing in this game'; end if;
  if g.status <> 'active' then raise exception 'This game is not in progress'; end if;
  if public.chess_turn_of(g) <> me then raise exception 'It is not your turn'; end if;
  if p_from not between 0 and 63 or p_to not between 0 and 63 then raise exception 'Bad move'; end if;
  if p_promo is not null and p_promo not in ('q', 'r', 'b', 'n') then raise exception 'Bad promotion'; end if;

  left_ms := case when me = 'w' then g.white_ms else g.black_ms end - public.chess_elapsed_ms(g);
  if left_ms <= 0 then
    update public.chess_games set white_ms = case when me = 'w' then 0 else white_ms end, black_ms = case when me = 'b' then 0 else black_ms end where id = p_id;
    return public.chess_finish(p_id, case when me = 'w' then 'b' else 'w' end, 'timeout');
  end if;

  update public.chess_games set
    moves = moves || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('from', p_from, 'to', p_to, 'promo', p_promo))),
    white_ms = case when me = 'w' then left_ms else white_ms end,
    black_ms = case when me = 'b' then left_ms else black_ms end,
    last_move_at = now(),
    draw_offer = null,
    updated_at = now()
  where id = p_id returning * into g;

  if p_result is not null then
    if p_result not in ('checkmate', 'stalemate', 'insufficient', 'fifty', 'repetition') then raise exception 'Bad result'; end if;
    -- only checkmate has a winner: the player who just moved
    return public.chess_finish(p_id, case when p_result = 'checkmate' then me else null end, p_result);
  end if;
  return g;
end $$;

create or replace function public.chess_resign(p_id uuid)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.chess_games; me text;
begin
  select * into g from public.chess_games where id = p_id for update;
  me := public.chess_color_of(g, uid);
  if me is null then raise exception 'You are not playing in this game'; end if;
  if g.status = 'finished' then return g; end if;
  if g.status <> 'active' then raise exception 'You cannot resign this game'; end if;
  return public.chess_finish(p_id, case when me = 'w' then 'b' else 'w' end, 'resign');
end $$;

create or replace function public.chess_offer_draw(p_id uuid)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.chess_games; me text;
begin
  select * into g from public.chess_games where id = p_id for update;
  me := public.chess_color_of(g, uid);
  if me is null or g.status <> 'active' then raise exception 'You cannot offer a draw now'; end if;
  update public.chess_games set draw_offer = me, updated_at = now() where id = p_id returning * into g;
  return g;
end $$;

create or replace function public.chess_answer_draw(p_id uuid, p_accept boolean)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.chess_games; me text;
begin
  select * into g from public.chess_games where id = p_id for update;
  me := public.chess_color_of(g, uid);
  if me is null or g.status <> 'active' or g.draw_offer is null or g.draw_offer = me then raise exception 'There is no draw offer to answer'; end if;
  if p_accept then return public.chess_finish(p_id, null, 'agreement'); end if;
  update public.chess_games set draw_offer = null, updated_at = now() where id = p_id returning * into g;
  return g;
end $$;

-- either player may call this; the server decides whether time really ran out
create or replace function public.chess_claim_timeout(p_id uuid)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.chess_games; turn text; left_ms integer;
begin
  select * into g from public.chess_games where id = p_id for update;
  if not found or public.chess_color_of(g, uid) is null then raise exception 'You are not playing in this game'; end if;
  if g.status <> 'active' then return g; end if;
  turn := public.chess_turn_of(g);
  if jsonb_array_length(g.moves) < 2 then
    -- clocks haven't started: a player who doesn't make their first move within 60 s loses
    if now() - g.last_move_at > interval '60 seconds' then
      return public.chess_finish(p_id, case when turn = 'w' then 'b' else 'w' end, 'abandoned');
    end if;
    return g;
  end if;
  left_ms := case when turn = 'w' then g.white_ms else g.black_ms end - public.chess_elapsed_ms(g);
  if left_ms <= 0 then
    update public.chess_games set white_ms = case when turn = 'w' then 0 else white_ms end, black_ms = case when turn = 'b' then 0 else black_ms end where id = p_id;
    return public.chess_finish(p_id, case when turn = 'w' then 'b' else 'w' end, 'timeout');
  end if;
  return g;
end $$;

create or replace function public.chess_cancel(p_id uuid)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.chess_games;
begin
  update public.chess_games set status = 'cancelled', updated_at = now()
   where id = p_id and created_by = uid and status = 'waiting' returning * into r;
  return r;
end $$;

-- Rematch: the first player to ask creates a new game with colours swapped;
-- when the opponent also asks (accepts), they take the other seat.
create or replace function public.chess_rematch(p_id uuid, p_name text, p_avatar jsonb)
returns public.chess_games language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  old public.chess_games;
  g public.chess_games;
  me text;
begin
  select * into old from public.chess_games where id = p_id for update;
  me := public.chess_color_of(old, uid);
  if me is null then raise exception 'You did not play in that game'; end if;
  if old.status <> 'finished' then raise exception 'That game is not finished yet'; end if;
  if old.rematch_id is not null then
    select * into g from public.chess_games where id = old.rematch_id for update;
    if g.white = uid or g.black = uid then return g; end if;
    if g.status <> 'waiting' then raise exception 'That rematch is no longer available'; end if;
    return public.chess_take_seat(g, uid, p_name, p_avatar);
  end if;
  g := public.chess_create(old.time_ms, true, p_name, p_avatar, case when me = 'w' then 'b' else 'w' end, old.rated);
  update public.chess_games set rematch_id = g.id, rematch_by = me, updated_at = now() where id = p_id;
  return g;
end $$;

-- Only signed-in players may call the game functions; internal helpers stay private.
revoke all on function public.chess_create(integer, boolean, text, jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public.chess_take_seat(public.chess_games, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.chess_finish(uuid, text, text) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'chess_new_game(integer, boolean, text, jsonb)',
    'chess_find_match(integer, text, jsonb)',
    'chess_heartbeat(uuid)',
    'chess_join(text, text, jsonb)',
    'chess_move(uuid, integer, integer, text, text, text)',
    'chess_resign(uuid)',
    'chess_offer_draw(uuid)',
    'chess_answer_draw(uuid, boolean)',
    'chess_claim_timeout(uuid)',
    'chess_cancel(uuid)',
    'chess_rematch(uuid, text, jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- refresh the API's view of the database so the website sees the changes immediately

-- ---------------------------------------------------------------------
-- 4. Typing Race (ranked 1v1)
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists race_rating integer not null default 1200;
alter table public.profiles add column if not exists race_peak integer not null default 1200;
alter table public.profiles add column if not exists race_games integer not null default 0;
alter table public.profiles add column if not exists race_wins integer not null default 0;
alter table public.profiles add column if not exists race_losses integer not null default 0;
alter table public.profiles add column if not exists race_draws integer not null default 0;
alter table public.profiles add column if not exists race_best_wpm integer not null default 0;
create index if not exists profiles_race_rating_idx on public.profiles (race_rating desc) where race_games > 0;

create table if not exists public.race_games (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  is_private boolean not null default false,
  rated boolean not null default true,
  rating_done boolean not null default false,
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished', 'cancelled')),
  created_by uuid not null references auth.users (id) on delete cascade,
  p1 uuid references auth.users (id) on delete set null,
  p2 uuid references auth.users (id) on delete set null,
  p1_name text,
  p2_name text,
  p1_avatar jsonb,
  p2_avatar jsonb,
  p1_rating integer,
  p2_rating integer,
  p1_delta integer,
  p2_delta integer,
  passage integer not null,
  passage_len integer not null check (passage_len between 20 and 1000),
  start_at timestamptz,
  p1_progress integer not null default 0,
  p2_progress integer not null default 0,
  p1_errors integer not null default 0,
  p2_errors integer not null default 0,
  p1_finish_ms integer,
  p2_finish_ms integer,
  p1_seen_at timestamptz,
  p2_seen_at timestamptz,
  winner text check (winner in ('p1', 'p2', 'draw')),
  result_reason text,
  seen_at timestamptz not null default now(),
  rematch_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists race_games_waiting_idx on public.race_games (status, is_private, created_at);
create index if not exists race_games_p1_idx on public.race_games (p1);
create index if not exists race_games_p2_idx on public.race_games (p2);
alter table public.race_games enable row level security;
grant select on public.race_games to authenticated;
drop policy if exists "racers can read their races" on public.race_games;
create policy "racers can read their races" on public.race_games
  for select to authenticated using (auth.uid() = p1 or auth.uid() = p2 or auth.uid() = created_by);
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'race_games') then
    alter publication supabase_realtime add table public.race_games;
  end if;
end $$;

create or replace function public.race_rating_of(uid uuid)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce((select race_rating from public.profiles where id = uid), 1200)
$$;

create or replace function public.race_create(p_private boolean, p_rated boolean, p_name text, p_avatar jsonb, p_passage integer, p_len integer)
returns public.race_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.race_games;
begin
  if uid is null then raise exception 'Log in to race online'; end if;
  insert into public.race_games (code, is_private, rated, created_by, p1, p1_name, p1_avatar, p1_rating, passage, passage_len, seen_at, updated_at)
  values (upper(substr(md5(gen_random_uuid()::text), 1, 6)), coalesce(p_private, false), coalesce(p_rated, true), uid, uid, left(p_name, 16), p_avatar,
          public.race_rating_of(uid), greatest(0, p_passage), p_len, now(), now())
  returning * into g;
  return g;
end $$;

-- second player takes the seat; the race starts 5 seconds later (server clock)
create or replace function public.race_take_seat(p_id uuid, uid uuid, p_name text, p_avatar jsonb)
returns public.race_games language plpgsql security definer set search_path = public as $$
declare r public.race_games;
begin
  update public.race_games set p2 = uid, p2_name = left(p_name, 16), p2_avatar = p_avatar, p2_rating = public.race_rating_of(uid),
    status = 'active', start_at = now() + interval '5 seconds', p1_seen_at = now(), p2_seen_at = now(), updated_at = now()
  where id = p_id returning * into r;
  return r;
end $$;

create or replace function public.race_finish(p_id uuid, p_winner text, p_reason text)
returns public.race_games language plpgsql security definer set search_path = public as $$
declare
  r public.race_games;
  r1 integer; r2 integer; g1 integer; g2 integer;
  e1 double precision; s1 double precision; k1 integer; k2 integer; d1 integer; d2 integer;
  w1 integer; w2 integer;
begin
  update public.race_games set status = 'finished', winner = p_winner, result_reason = p_reason, updated_at = now()
   where id = p_id and status = 'active' returning * into r;
  if not found then
    select * into r from public.race_games where id = p_id;
    return r;
  end if;
  -- best WPM for each finisher
  w1 := case when r.p1_finish_ms > 0 then round((r.passage_len / 5.0) / (r.p1_finish_ms / 60000.0)) end;
  w2 := case when r.p2_finish_ms > 0 then round((r.passage_len / 5.0) / (r.p2_finish_ms / 60000.0)) end;
  if w1 is not null then update public.profiles set race_best_wpm = greatest(race_best_wpm, least(w1, 300)) where id = r.p1; end if;
  if w2 is not null then update public.profiles set race_best_wpm = greatest(race_best_wpm, least(w2, 300)) where id = r.p2; end if;
  -- races where nobody really typed don't count
  if r.rated and not r.rating_done and r.p1 is not null and r.p2 is not null and greatest(r.p1_progress, r.p2_progress) >= 10 then
    select race_rating, race_games into r1, g1 from public.profiles where id = r.p1 for update;
    select race_rating, race_games into r2, g2 from public.profiles where id = r.p2 for update;
    r1 := coalesce(r1, 1200); r2 := coalesce(r2, 1200); g1 := coalesce(g1, 0); g2 := coalesce(g2, 0);
    e1 := 1.0 / (1.0 + power(10.0, (r2 - r1) / 400.0));
    s1 := case when p_winner = 'p1' then 1.0 when p_winner = 'p2' then 0.0 else 0.5 end;
    k1 := case when g1 < 30 then 40 else 20 end;
    k2 := case when g2 < 30 then 40 else 20 end;
    d1 := round(k1 * (s1 - e1));
    d2 := round(k2 * ((1 - s1) - (1 - e1)));
    update public.profiles set race_rating = greatest(100, race_rating + d1), race_peak = greatest(race_peak, race_rating + d1), race_games = race_games + 1,
      race_wins = race_wins + (case when s1 = 1 then 1 else 0 end), race_losses = race_losses + (case when s1 = 0 then 1 else 0 end),
      race_draws = race_draws + (case when s1 = 0.5 then 1 else 0 end) where id = r.p1;
    update public.profiles set race_rating = greatest(100, race_rating + d2), race_peak = greatest(race_peak, race_rating + d2), race_games = race_games + 1,
      race_wins = race_wins + (case when s1 = 0 then 1 else 0 end), race_losses = race_losses + (case when s1 = 1 then 1 else 0 end),
      race_draws = race_draws + (case when s1 = 0.5 then 1 else 0 end) where id = r.p2;
    update public.race_games set rating_done = true, p1_delta = d1, p2_delta = d2 where id = p_id returning * into r;
  end if;
  return r;
end $$;

create or replace function public.race_find_match(p_name text, p_avatar jsonb, p_passage integer, p_len integer)
returns public.race_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.race_games;
begin
  if uid is null then raise exception 'Log in to race online'; end if;
  select * into g from public.race_games
   where status = 'waiting' and not is_private and created_by <> uid and seen_at > now() - interval '20 seconds'
   order by abs(coalesce(p1_rating, 1200) - public.race_rating_of(uid)), created_at
   limit 1 for update skip locked;
  if found then return public.race_take_seat(g.id, uid, p_name, p_avatar); end if;
  select * into g from public.race_games where status = 'waiting' and not is_private and created_by = uid order by created_at desc limit 1 for update;
  if found then
    update public.race_games set seen_at = now(), updated_at = now() where id = g.id returning * into g;
    return g;
  end if;
  return public.race_create(false, true, p_name, p_avatar, p_passage, p_len);
end $$;

create or replace function public.race_new_private(p_name text, p_avatar jsonb, p_passage integer, p_len integer)
returns public.race_games language plpgsql security definer set search_path = public as $$
begin
  return public.race_create(true, false, p_name, p_avatar, p_passage, p_len);
end $$;

create or replace function public.race_join(p_code text, p_name text, p_avatar jsonb)
returns public.race_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.race_games;
begin
  if uid is null then raise exception 'Log in to race online'; end if;
  select * into g from public.race_games where code = upper(trim(p_code)) for update;
  if not found then raise exception 'Race not found — check the code'; end if;
  if g.p1 = uid or g.p2 = uid then return g; end if;
  if g.status = 'cancelled' then raise exception 'That invite was cancelled'; end if;
  if g.status <> 'waiting' then raise exception 'That race has already started or ended'; end if;
  return public.race_take_seat(g.id, uid, p_name, p_avatar);
end $$;

create or replace function public.race_heartbeat(p_id uuid)
returns public.race_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.race_games;
begin
  update public.race_games set seen_at = now(), updated_at = now() where id = p_id and created_by = uid and status = 'waiting' returning * into g;
  if not found then select * into g from public.race_games where id = p_id and (p1 = uid or p2 = uid or created_by = uid); end if;
  return g;
end $$;

-- typing progress: only goes up, can't outrun ~300 WPM, and the first to finish wins
create or replace function public.race_progress(p_id uuid, p_chars integer, p_errors integer)
returns public.race_games language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  g public.race_games;
  me text;
  elapsed double precision;
  allowed integer;
  c integer;
begin
  select * into g from public.race_games where id = p_id for update;
  if not found then raise exception 'Race not found'; end if;
  me := case when g.p1 = uid then 'p1' when g.p2 = uid then 'p2' end;
  if me is null then raise exception 'You are not in this race'; end if;
  if g.status <> 'active' then return g; end if;
  elapsed := extract(epoch from (now() - g.start_at));
  if elapsed < 0 then return g; end if;
  allowed := ceil(elapsed * 25) + 3;
  c := least(greatest(p_chars, 0), g.passage_len, allowed);
  if me = 'p1' then
    update public.race_games set p1_progress = greatest(p1_progress, c), p1_errors = greatest(p1_errors, least(p_errors, 9999)), p1_seen_at = now(),
      p1_finish_ms = case when p1_finish_ms is null and greatest(p1_progress, c) >= passage_len then round(elapsed * 1000) else p1_finish_ms end,
      updated_at = now() where id = p_id returning * into g;
  else
    update public.race_games set p2_progress = greatest(p2_progress, c), p2_errors = greatest(p2_errors, least(p_errors, 9999)), p2_seen_at = now(),
      p2_finish_ms = case when p2_finish_ms is null and greatest(p2_progress, c) >= passage_len then round(elapsed * 1000) else p2_finish_ms end,
      updated_at = now() where id = p_id returning * into g;
  end if;
  if g.p1_finish_ms is not null or g.p2_finish_ms is not null then
    return public.race_finish(p_id,
      case when g.p2_finish_ms is null or (g.p1_finish_ms is not null and g.p1_finish_ms < g.p2_finish_ms) then 'p1'
           when g.p1_finish_ms is null or g.p2_finish_ms < g.p1_finish_ms then 'p2' else 'draw' end, 'finished');
  end if;
  return g;
end $$;

-- after 90 s the one further along wins; an opponent silent for 15 s forfeits
create or replace function public.race_claim(p_id uuid)
returns public.race_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.race_games; me text;
begin
  select * into g from public.race_games where id = p_id for update;
  me := case when g.p1 = uid then 'p1' when g.p2 = uid then 'p2' end;
  if me is null then raise exception 'You are not in this race'; end if;
  if g.status <> 'active' then return g; end if;
  if now() > g.start_at + interval '90 seconds' then
    return public.race_finish(p_id, case when g.p1_progress > g.p2_progress then 'p1' when g.p2_progress > g.p1_progress then 'p2' else 'draw' end, 'time');
  end if;
  if now() > g.start_at + interval '5 seconds' then
    if me = 'p1' and g.p2_seen_at < now() - interval '15 seconds' then return public.race_finish(p_id, 'p1', 'abandoned'); end if;
    if me = 'p2' and g.p1_seen_at < now() - interval '15 seconds' then return public.race_finish(p_id, 'p2', 'abandoned'); end if;
  end if;
  return g;
end $$;

create or replace function public.race_leave(p_id uuid)
returns public.race_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.race_games;
begin
  select * into g from public.race_games where id = p_id for update;
  if not found then raise exception 'Race not found'; end if;
  if g.status = 'waiting' and g.created_by = uid then
    update public.race_games set status = 'cancelled', updated_at = now() where id = p_id returning * into g;
    return g;
  end if;
  if g.status = 'active' and (g.p1 = uid or g.p2 = uid) then
    return public.race_finish(p_id, case when g.p1 = uid then 'p2' else 'p1' end, 'left');
  end if;
  return g;
end $$;

create or replace function public.race_rematch(p_id uuid, p_name text, p_avatar jsonb, p_passage integer, p_len integer)
returns public.race_games language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); old public.race_games; g public.race_games;
begin
  select * into old from public.race_games where id = p_id for update;
  if old.p1 is distinct from uid and old.p2 is distinct from uid then raise exception 'You were not in that race'; end if;
  if old.status <> 'finished' then raise exception 'That race is not finished yet'; end if;
  if old.rematch_id is not null then
    select * into g from public.race_games where id = old.rematch_id for update;
    if g.p1 = uid or g.p2 = uid then return g; end if;
    if g.status <> 'waiting' then raise exception 'That rematch is no longer available'; end if;
    return public.race_take_seat(g.id, uid, p_name, p_avatar);
  end if;
  g := public.race_create(true, old.rated, p_name, p_avatar, p_passage, p_len);
  update public.race_games set rematch_id = g.id, updated_at = now() where id = p_id;
  return g;
end $$;

revoke all on function public.race_create(boolean, boolean, text, jsonb, integer, integer) from public, anon, authenticated;
revoke all on function public.race_take_seat(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.race_finish(uuid, text, text) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'race_find_match(text, jsonb, integer, integer)',
    'race_new_private(text, jsonb, integer, integer)',
    'race_join(text, text, jsonb)',
    'race_heartbeat(uuid)',
    'race_progress(uuid, integer, integer)',
    'race_claim(uuid)',
    'race_leave(uuid)',
    'race_rematch(uuid, text, jsonb, integer, integer)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;


-- ---------------------------------------------------------------------
-- 5. Friends
-- ---------------------------------------------------------------------
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references auth.users (id) on delete cascade,
  addressee uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester <> addressee)
);
create unique index if not exists friendships_pair_idx on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index if not exists friendships_addressee_idx on public.friendships (addressee);
alter table public.friendships enable row level security;
grant select on public.friendships to authenticated;
drop policy if exists "see your own friendships" on public.friendships;
create policy "see your own friendships" on public.friendships for select to authenticated using (auth.uid() = requester or auth.uid() = addressee);

-- send a request by username; if they already asked you, this accepts it
create or replace function public.friend_request(p_username text)
returns public.friendships language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); other uuid; f public.friendships;
begin
  if uid is null then raise exception 'Log in to add friends'; end if;
  select id into other from public.profiles where lower(username) = lower(trim(p_username));
  if other is null then raise exception 'No player called "%"', trim(p_username); end if;
  if other = uid then raise exception 'That''s you!'; end if;
  select * into f from public.friendships where least(requester, addressee) = least(uid, other) and greatest(requester, addressee) = greatest(uid, other) for update;
  if found then
    if f.status = 'pending' and f.addressee = uid then
      update public.friendships set status = 'accepted', updated_at = now() where id = f.id returning * into f;
    end if;
    return f;
  end if;
  if (select count(*) from public.friendships where requester = uid or addressee = uid) >= 200 then raise exception 'Friend list is full (200)'; end if;
  insert into public.friendships (requester, addressee) values (uid, other) returning * into f;
  return f;
end $$;

create or replace function public.friend_respond(p_id uuid, p_accept boolean)
returns public.friendships language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); f public.friendships;
begin
  select * into f from public.friendships where id = p_id and addressee = uid and status = 'pending' for update;
  if not found then raise exception 'That request is no longer there'; end if;
  if p_accept then
    update public.friendships set status = 'accepted', updated_at = now() where id = p_id returning * into f;
  else
    delete from public.friendships where id = p_id;
    f.status := 'declined';
  end if;
  return f;
end $$;

create or replace function public.friend_remove(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.friendships where id = p_id and (requester = auth.uid() or addressee = auth.uid());
end $$;

-- your friends and requests, with their public profile details
drop function if exists public.my_friends();
create or replace function public.my_friends()
returns table (id uuid, friend uuid, status text, outgoing boolean, username text, avatar jsonb, xp integer, level integer, last_seen timestamptz, chess_rating integer, race_rating integer)
language sql stable security definer set search_path = public as $$
  select f.id,
         case when f.requester = auth.uid() then f.addressee else f.requester end,
         f.status,
         f.requester = auth.uid(),
         p.username, p.avatar, p.xp, p.level, p.updated_at, p.chess_rating, p.race_rating
  from public.friendships f
  join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
  where f.requester = auth.uid() or f.addressee = auth.uid()
  order by f.status, p.updated_at desc
$$;

do $$
declare f text;
begin
  foreach f in array array['friend_request(text)', 'friend_respond(uuid, boolean)', 'friend_remove(uuid)', 'my_friends()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
