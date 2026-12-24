-- Ahorcado Futbolero · ranking mundial del Individual competitivo.
-- PROPUESTA SIN EJECUTAR: requiere autorización expresa antes de aplicarla en
-- cualquier proyecto de Supabase. Probada sólo en PostgreSQL aislado (PGlite)
-- con cuentas sintéticas: Herramientas/Pruebas/ahorcado-ranking-sql.test.cjs.
--
-- Principios:
--  * El servidor sortea las diez respuestas, recibe sólo letras y calcula todo.
--    Ningún parámetro acepta puntos, errores ni el ID de la cuenta.
--  * Los clientes no tienen permisos sobre las tablas: sólo ejecutan funciones.
--  * Totales y serie mensual se liquidan una sola vez, en la misma transacción
--    que cierra la décima ronda (o el abandono, que cuenta como partida jugada).
--  * Las partidas son efímeras: se borran pasada la ventana de reintento.
--  * Perfiles: se leen de public.profiles al listar; no se copian nombres ni avatares.

create schema if not exists laqp_hangman_private;
revoke all on schema laqp_hangman_private from public;

-- Configuración única: versión activa del plantel y límites prudentes.
create table if not exists laqp_hangman_private.config (
  id boolean primary key default true check (id),
  active_version text not null,
  rules_version smallint not null default 2,
  starts_per_hour smallint not null default 20 check (starts_per_hour between 1 and 200),
  match_ttl interval not null default interval '24 hours',
  retry_window interval not null default interval '7 days'
);

-- Plantel competitivo, cargado por el operador desde database/ahorcado/plantel-*.json
-- (Herramientas/Mantenimiento/ahorcado_pool_sql.cjs). letters alinea cada carácter
-- de answer con su tecla A–Z; '_' marca separadores visibles desde el principio.
create table if not exists laqp_hangman_private.pool (
  version text not null,
  player_id text not null,
  name text not null,
  answer text not null,
  letters text not null check (letters ~ '^[A-Z_]+$' and char_length(letters) = char_length(answer)),
  answer_key text not null check (answer_key ~ '^[A-Z]{3,}$'),
  overall smallint not null check (overall between 40 and 99),
  position text not null,
  club_id text,
  country_id text not null,
  age smallint,
  primary key (version, player_id)
);
create index if not exists pool_version_overall on laqp_hangman_private.pool (version, overall);

create table if not exists laqp_hangman_private.matches (
  match_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_id text not null default 'ahorcado-futbolero',
  rules_version smallint not null,
  version text not null,
  level smallint not null check (level between 0 and 3),
  hardcore boolean not null,
  status text not null default 'playing' check (status in ('playing', 'round_over', 'closed')),
  settled boolean not null default false,
  round smallint not null default 1 check (round between 1 and 10),
  picks text[] not null check (cardinality(picks) = 10),
  guessed text not null default '',
  errors smallint not null default 0 check (errors between 0 and 7),
  score integer not null default 0,
  solved smallint not null default 0,
  log jsonb not null default '[]',
  revision integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null
);
-- Una sola partida competitiva abierta por cuenta: no se puede «volver a sortear».
create unique index if not exists matches_one_open on laqp_hangman_private.matches (user_id) where status <> 'closed';
create index if not exists matches_user_created on laqp_hangman_private.matches (user_id, created_at);

create table if not exists laqp_hangman_private.totals (
  game_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  points bigint not null default 0,
  best integer not null default 0,
  matches integer not null default 0,
  rounds integer not null default 0,
  solved integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (game_id, user_id)
);
create index if not exists totals_order on laqp_hangman_private.totals (game_id, points desc, best desc, user_id);

create table if not exists laqp_hangman_private.monthly (
  game_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  month date not null,
  points bigint not null default 0,
  matches integer not null default 0,
  rounds integer not null default 0,
  solved integer not null default 0,
  primary key (game_id, user_id, month)
);

alter table laqp_hangman_private.config enable row level security;
alter table laqp_hangman_private.pool enable row level security;
alter table laqp_hangman_private.matches enable row level security;
alter table laqp_hangman_private.totals enable row level security;
alter table laqp_hangman_private.monthly enable row level security;
revoke all on all tables in schema laqp_hangman_private from public, anon, authenticated;

/* ── Ayudantes privados ─────────────────────────────────────────────── */

create or replace function laqp_hangman_private.level_base(p_level smallint) returns integer
language sql immutable as $$ select (array[100, 180, 280, 400])[p_level + 1] $$;

create or replace function laqp_hangman_private.level_range(p_level smallint, out lo smallint, out hi smallint)
language sql immutable as $$ select (array[82, 75, 68, 40])[p_level + 1]::smallint, (array[99, 81, 74, 67])[p_level + 1]::smallint $$;

-- base × (1 − 0,09 × errores) × 1,35 con Hardcore, redondeado una vez. Derrota: 0.
create or replace function laqp_hangman_private.round_points(p_level smallint, p_errors smallint, p_hardcore boolean, p_won boolean) returns integer
language sql immutable as $$
  select case when not p_won or p_errors >= 7 then 0
    else round(laqp_hangman_private.level_base(p_level) * (1 - 0.09 * p_errors) * (case when p_hardcore then 1.35 else 1 end))::integer end
$$;

create or replace function laqp_hangman_private.current_pick(m laqp_hangman_private.matches) returns laqp_hangman_private.pool
language sql stable security definer set search_path = '' as $$
  select p.* from laqp_hangman_private.pool p where p.version = m.version and p.player_id = m.picks[m.round]
$$;

create or replace function laqp_hangman_private.is_solved(p_letters text, p_guessed text) returns boolean
language sql immutable as $$
  select not exists (select 1 from regexp_split_to_table(replace(p_letters, '_', ''), '') as ch where strpos(p_guessed, ch) = 0)
$$;

-- Estado público de una partida: máscara, pistas permitidas y solución sólo al cerrar la ronda.
create or replace function laqp_hangman_private.state(m laqp_hangman_private.matches) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p laqp_hangman_private.pool := laqp_hangman_private.current_pick(m);
  mask jsonb := '[]';
  hits text := '';
  hint jsonb := jsonb_build_object('level', 0);
  last jsonb := null;
  ch text;
  key text;
  i integer;
begin
  for i in 1 .. char_length(p.answer) loop
    ch := substr(p.answer, i, 1);
    key := substr(p.letters, i, 1);
    if key = '_' or strpos(m.guessed, key) > 0 then
      mask := mask || to_jsonb(ch);
    else
      mask := mask || 'null'::jsonb;
    end if;
  end loop;
  for i in 1 .. char_length(m.guessed) loop
    if strpos(p.letters, substr(m.guessed, i, 1)) > 0 then hits := hits || substr(m.guessed, i, 1); end if;
  end loop;
  if not m.hardcore and m.errors >= 5 then
    hint := jsonb_build_object('level', case when m.errors >= 6 then 2 else 1 end, 'position', p.position);
    if m.errors >= 6 then
      hint := hint || jsonb_build_object('club', p.club_id, 'country', p.country_id, 'age', p.age);
    end if;
  end if;
  if m.status <> 'playing' then
    last := (m.log -> -1) || jsonb_build_object('answer', p.answer, 'overall', p.overall, 'position', p.position,
      'club', p.club_id, 'country', p.country_id, 'age', p.age);
  end if;
  return jsonb_build_object(
    'match', m.match_id, 'revision', m.revision, 'status', m.status, 'round', m.round, 'level', m.level,
    'hardcore', m.hardcore, 'score', m.score, 'solved', m.solved, 'guessed', m.guessed, 'hits', hits,
    'errors', m.errors, 'mask', mask, 'hint', hint, 'last', last, 'version', m.version,
    'log', case when m.status = 'closed' then m.log else '[]'::jsonb end);
end $$;

-- Liquidación idempotente: totales y mes UTC, una vez por partida.
create or replace function laqp_hangman_private.settle(p_match uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m laqp_hangman_private.matches;
begin
  update laqp_hangman_private.matches set settled = true, status = 'closed', updated_at = now()
    where match_id = p_match and not settled returning * into m;
  if not found then return; end if;
  insert into laqp_hangman_private.totals as t (game_id, user_id, points, best, matches, rounds, solved)
    values (m.game_id, m.user_id, m.score, m.score, 1, 10, m.solved)
    on conflict (game_id, user_id) do update set points = t.points + excluded.points, best = greatest(t.best, excluded.best),
      matches = t.matches + 1, rounds = t.rounds + 10, solved = t.solved + excluded.solved, updated_at = now();
  insert into laqp_hangman_private.monthly as mo (game_id, user_id, month, points, matches, rounds, solved)
    values (m.game_id, m.user_id, date_trunc('month', now() at time zone 'utc')::date, m.score, 1, 10, m.solved)
    on conflict (game_id, user_id, month) do update set points = mo.points + excluded.points,
      matches = mo.matches + 1, rounds = mo.rounds + 10, solved = mo.solved + excluded.solved;
end $$;

-- Partida abierta de la cuenta; si caducó, se liquida como abandono y no se devuelve.
create or replace function laqp_hangman_private.open_match(p_user uuid) returns laqp_hangman_private.matches
language plpgsql security definer set search_path = '' as $$
declare m laqp_hangman_private.matches;
begin
  select * into m from laqp_hangman_private.matches where user_id = p_user and status <> 'closed' for update;
  if found and m.expires_at < now() then
    perform laqp_hangman_private.settle(m.match_id);
    return null;
  end if;
  return m;
end $$;

create or replace function laqp_hangman_private.owned(p_match uuid) returns laqp_hangman_private.matches
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  m laqp_hangman_private.matches;
begin
  if uid is null then raise exception 'auth_required' using errcode = '42501'; end if;
  select * into m from laqp_hangman_private.matches where match_id = p_match and user_id = uid for update;
  if not found then raise exception 'match_not_found' using errcode = 'P0001'; end if;
  -- Caducada: se liquida como abandono y se devuelve cerrada (un error desharía la liquidación).
  if m.status <> 'closed' and m.expires_at < now() then
    perform laqp_hangman_private.settle(m.match_id);
    select * into m from laqp_hangman_private.matches where match_id = p_match;
  end if;
  return m;
end $$;

/* ── Funciones públicas (RPC) ───────────────────────────────────────── */

create or replace function public.laqp_hangman_start(p_level smallint, p_hardcore boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cfg laqp_hangman_private.config;
  m laqp_hangman_private.matches;
  r record;
  chosen text[];
begin
  if uid is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if p_level is null or p_level not between 0 and 3 or p_hardcore is null then raise exception 'invalid_preset' using errcode = '22023'; end if;
  m := laqp_hangman_private.open_match(uid);
  -- Ya hay una partida abierta: se reanuda la misma, nunca se sortea otra.
  if m.match_id is not null then return laqp_hangman_private.state(m); end if;
  select * into cfg from laqp_hangman_private.config;
  if not found then raise exception 'ranking_not_configured' using errcode = 'P0001'; end if;
  if (select count(*) from laqp_hangman_private.matches where user_id = uid and created_at > now() - interval '1 hour') >= cfg.starts_per_hour then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  r := laqp_hangman_private.level_range(p_level);
  select array_agg(player_id) into chosen from (
    select player_id from (
      select distinct on (answer_key) player_id, answer_key from laqp_hangman_private.pool
      where version = cfg.active_version and overall between r.lo and r.hi order by answer_key, random()
    ) d order by random() limit 10
  ) s;
  if coalesce(cardinality(chosen), 0) < 10 then raise exception 'pool_too_small' using errcode = 'P0001'; end if;
  insert into laqp_hangman_private.matches (user_id, rules_version, version, level, hardcore, picks, expires_at)
    values (uid, cfg.rules_version, cfg.active_version, p_level, p_hardcore, chosen, now() + cfg.match_ttl)
    returning * into m;
  return laqp_hangman_private.state(m);
end $$;

create or replace function public.laqp_hangman_active() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  m laqp_hangman_private.matches;
begin
  if uid is null then raise exception 'auth_required' using errcode = '42501'; end if;
  m := laqp_hangman_private.open_match(uid);
  if m.match_id is null then return null; end if;
  return laqp_hangman_private.state(m);
end $$;

create or replace function public.laqp_hangman_guess(p_match uuid, p_revision integer, p_letter text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m laqp_hangman_private.matches := laqp_hangman_private.owned(p_match);
  p laqp_hangman_private.pool;
  cfg laqp_hangman_private.config;
  won boolean;
  pts integer;
begin
  -- Reintento de una acción ya aplicada: se devuelve el estado sin cobrar otra vez.
  if p_revision is null or p_revision < m.revision or m.status <> 'playing' then return laqp_hangman_private.state(m); end if;
  if p_revision > m.revision then raise exception 'stale_revision' using errcode = 'P0001'; end if;
  if p_letter is null or p_letter !~ '^[A-Z]$' then raise exception 'invalid_letter' using errcode = '22023'; end if;
  if strpos(m.guessed, p_letter) > 0 then return laqp_hangman_private.state(m); end if;
  p := laqp_hangman_private.current_pick(m);
  select * into cfg from laqp_hangman_private.config;
  m.guessed := m.guessed || p_letter;
  if strpos(p.letters, p_letter) = 0 then m.errors := m.errors + 1; end if;
  won := laqp_hangman_private.is_solved(p.letters, m.guessed);
  if won or m.errors >= 7 then
    pts := laqp_hangman_private.round_points(m.level, m.errors, m.hardcore, won);
    m.score := m.score + pts;
    m.solved := m.solved + case when won then 1 else 0 end;
    m.log := m.log || jsonb_build_array(jsonb_build_object('name', p.name, 'errors', m.errors, 'points', pts, 'won', won));
    m.status := 'round_over';
  end if;
  update laqp_hangman_private.matches set guessed = m.guessed, errors = m.errors, score = m.score, solved = m.solved, log = m.log,
    status = m.status, revision = m.revision + 1, updated_at = now(), expires_at = now() + coalesce(cfg.match_ttl, interval '24 hours')
    where match_id = m.match_id returning * into m;
  if m.status = 'round_over' and m.round = 10 then
    perform laqp_hangman_private.settle(m.match_id);
    select * into m from laqp_hangman_private.matches where match_id = p_match;
  end if;
  return laqp_hangman_private.state(m);
end $$;

create or replace function public.laqp_hangman_next(p_match uuid, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m laqp_hangman_private.matches := laqp_hangman_private.owned(p_match);
begin
  if p_revision is null or p_revision < m.revision or m.status <> 'round_over' then return laqp_hangman_private.state(m); end if;
  if p_revision > m.revision then raise exception 'stale_revision' using errcode = 'P0001'; end if;
  update laqp_hangman_private.matches set round = round + 1, guessed = '', errors = 0, status = 'playing',
    revision = revision + 1, updated_at = now() where match_id = m.match_id returning * into m;
  return laqp_hangman_private.state(m);
end $$;

-- Abandonar cuenta como partida jugada con los puntos obtenidos: evita descartar partidas malas.
create or replace function public.laqp_hangman_abandon(p_match uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m laqp_hangman_private.matches := laqp_hangman_private.owned(p_match);
begin
  perform laqp_hangman_private.settle(m.match_id);
  select * into m from laqp_hangman_private.matches where match_id = p_match;
  return laqp_hangman_private.state(m);
end $$;

-- Ranking público: 25 filas por página con cursor estable. Misma posición si coinciden acumulado y récord.
create or replace function public.laqp_hangman_leaderboard(p_after_points bigint default null, p_after_best integer default null, p_after_user uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with ranked as (
    select t.user_id, t.points, t.best, rank() over (order by t.points desc, t.best desc) as position,
      pr.username::text as username, pr.display_name, pr.avatar_url
    from laqp_hangman_private.totals t join public.profiles pr on pr.id = t.user_id
    where t.game_id = 'ahorcado-futbolero' and t.matches > 0
  ), page as (
    select * from ranked
    where p_after_points is null or points < p_after_points or (points = p_after_points and best < p_after_best)
      or (points = p_after_points and best = p_after_best and user_id > p_after_user)
    order by points desc, best desc, user_id limit 26
  ), shown as (select * from page order by points desc, best desc, user_id limit 25)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(s) order by s.points desc, s.best desc, s.user_id) from shown s), '[]'::jsonb),
    'next', case when (select count(*) from page) > 25 then
      (select jsonb_build_object('points', points, 'best', best, 'user_id', user_id) from shown order by points, best, user_id desc limit 1) end)
$$;

-- Carrera del titular: totales, posición y últimos seis meses (sin datos = sin fila).
create or replace function public.laqp_hangman_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then raise exception 'auth_required' using errcode = '42501'; end if;
  select jsonb_build_object('user_id', t.user_id, 'points', t.points, 'best', t.best, 'matches', t.matches, 'rounds', t.rounds, 'solved', t.solved,
      'username', pr.username::text, 'display_name', pr.display_name, 'avatar_url', pr.avatar_url,
      'position', (select count(*) + 1 from laqp_hangman_private.totals o where o.game_id = t.game_id and o.matches > 0
        and (o.points > t.points or (o.points = t.points and o.best > t.best))),
      'months', (select jsonb_agg(jsonb_build_object('month', to_char(g.month, 'YYYY-MM'), 'points', coalesce(mo.points, 0), 'matches', coalesce(mo.matches, 0)) order by g.month)
        from generate_series(date_trunc('month', now() at time zone 'utc') - interval '5 months', date_trunc('month', now() at time zone 'utc'), interval '1 month') as g(month)
        left join laqp_hangman_private.monthly mo on mo.game_id = t.game_id and mo.user_id = t.user_id and mo.month = g.month::date))
    into result
  from laqp_hangman_private.totals t left join public.profiles pr on pr.id = t.user_id
  where t.game_id = 'ahorcado-futbolero' and t.user_id = uid;
  return result;
end $$;

-- Mantenimiento (sólo service_role, por ejemplo con pg_cron): liquida caducadas y borra estado efímero.
create or replace function laqp_hangman_private.purge() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  cfg laqp_hangman_private.config;
  r record;
  removed integer;
begin
  select * into cfg from laqp_hangman_private.config;
  for r in select match_id from laqp_hangman_private.matches where status <> 'closed' and expires_at < now() loop
    perform laqp_hangman_private.settle(r.match_id);
  end loop;
  delete from laqp_hangman_private.matches where status = 'closed' and updated_at < now() - coalesce(cfg.retry_window, interval '7 days');
  get diagnostics removed = row_count;
  return removed;
end $$;

revoke all on all functions in schema laqp_hangman_private from public, anon, authenticated;
revoke all on function public.laqp_hangman_start(smallint, boolean), public.laqp_hangman_active(), public.laqp_hangman_guess(uuid, integer, text),
  public.laqp_hangman_next(uuid, integer), public.laqp_hangman_abandon(uuid), public.laqp_hangman_leaderboard(bigint, integer, uuid),
  public.laqp_hangman_me() from public;
grant execute on function public.laqp_hangman_start(smallint, boolean), public.laqp_hangman_active(), public.laqp_hangman_guess(uuid, integer, text),
  public.laqp_hangman_next(uuid, integer), public.laqp_hangman_abandon(uuid), public.laqp_hangman_me() to authenticated;
grant execute on function public.laqp_hangman_leaderboard(bigint, integer, uuid) to anon, authenticated;
grant execute on function laqp_hangman_private.purge() to service_role;
