-- LAqP.website · Comunidad · 01 · Base: identidad, privacidad, bloqueos y límites
-- ESTADO: APLICADO en producción el 2026-12-24. Requiere supabase/schema.sql ya instalado.
-- Afecta: public.profiles (+2 columnas), public.account_settings (+4 columnas).
-- Crea: public.user_blocks, public.user_restrictions, private.rate_counters, private.community_state
-- (la foto del estado anterior que usa 99-reversion.sql) y funciones privadas.
-- No borra ni reescribe datos. Las columnas nuevas nacen con un valor por defecto. Se puede repetir.

begin;
-- Si otra operación tiene tomada una tabla, la migración falla y no deja la web esperando.
set local lock_timeout = '5s';

-- 0. Estado anterior. Guarda lo que hay HOY en la base (no lo que dice el repositorio) antes de reemplazarlo.
--    Cada dato se guarda una sola vez: repetir una migración no pisa el original.
create table if not exists private.community_state (
  kind text not null,
  name text not null,
  value text not null,
  saved_at timestamptz not null default now(),
  primary key (kind, name)
);
alter table private.community_state enable row level security;
revoke all on private.community_state from public, anon, authenticated;

create or replace function private.remember(p_kind text, p_name text, p_value text)
returns void language sql set search_path = '' as $$
  insert into private.community_state (kind, name, value) values (p_kind, p_name, p_value)
  on conflict (kind, name) do nothing;
$$;

-- Definición exacta de una función existente. Si no existe no anota nada, y la reversión la elimina.
create or replace function private.remember_function(p_function text)
returns void language sql set search_path = '' as $$
  select private.remember('function', p_function, pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure(p_function)::oid))
  where pg_catalog.to_regprocedure(p_function) is not null;
$$;

-- Permisos de tabla y de columna, como sentencias GRANT.
create or replace function private.remember_grants(p_table regclass)
returns void language sql set search_path = '' as $$
  select private.remember('grants', p_table::text, coalesce(string_agg(x.statement, E';\n' order by x.statement), ''))
  from (
    select format('grant %s on %s to %s', a.privilege_type, p_table, r.name) as statement
    from pg_catalog.pg_class c, aclexplode(c.relacl) a
    cross join lateral (select case a.grantee when 0 then 'public' else quote_ident(pg_catalog.pg_get_userbyid(a.grantee)::text) end as name) r
    where c.oid = p_table and r.name in ('public', 'anon', 'authenticated', 'service_role')
    union all
    select format('grant %s (%I) on %s to %s', a.privilege_type, t.attname, p_table, r.name)
    from pg_catalog.pg_attribute t, aclexplode(t.attacl) a
    cross join lateral (select case a.grantee when 0 then 'public' else quote_ident(pg_catalog.pg_get_userbyid(a.grantee)::text) end as name) r
    where t.attrelid = p_table and not t.attisdropped and r.name in ('public', 'anon', 'authenticated', 'service_role')
  ) x;
$$;
revoke all on function private.remember(text, text, text) from public, anon, authenticated;
revoke all on function private.remember_function(text) from public, anon, authenticated;
revoke all on function private.remember_grants(regclass) from public, anon, authenticated;

select private.remember_grants(t) from unnest(array['public.profiles', 'public.account_settings', 'public.comments',
  'public.comment_reports', 'public.staff_roles']::regclass[]) t;

create extension if not exists pg_trgm with schema extensions;

-- 1. Identidad futbolera (pública). Hasta dos clubes y una selección, por ID de la base.
alter table public.profiles
  add column if not exists fan_team_ids text[] not null default '{}',
  add column if not exists national_team_id text;

alter table public.profiles drop constraint if exists profiles_fan_teams_format;
alter table public.profiles add constraint profiles_fan_teams_format check (
  cardinality(fan_team_ids) <= 2
  and array_position(fan_team_ids, null) is null
  and array_to_string(fan_team_ids, ',') ~ '^([0-9]{1,9}(,[0-9]{1,9})?)?$'
  and (cardinality(fan_team_ids) < 2 or fan_team_ids[1] <> fan_team_ids[2])
);
alter table public.profiles drop constraint if exists profiles_national_team_format;
alter table public.profiles add constraint profiles_national_team_format check (
  national_team_id is null or national_team_id ~ '^[0-9]{1,9}$'
);

grant select (fan_team_ids, national_team_id) on public.profiles to anon, authenticated;
grant update (fan_team_ids, national_team_id) on public.profiles to authenticated;

-- Búsqueda por nombre de usuario y nombre visible.
create index if not exists profiles_username_trgm_idx
  on public.profiles using gin (lower(username::text) extensions.gin_trgm_ops);
create index if not exists profiles_display_name_trgm_idx
  on public.profiles using gin (lower(display_name) extensions.gin_trgm_ops);

-- 2. Privacidad y avisos: privados, sólo los lee y cambia cada persona.
--    Lo guardado sigue privado: shared_sections empieza vacío. La lista de amigos no figura: nunca se comparte.
alter table public.account_settings
  add column if not exists shared_sections text[] not null default '{}',
  add column if not exists show_comments boolean not null default true,
  add column if not exists friend_requests text not null default 'everyone',
  add column if not exists muted_notifications text[] not null default '{}';

alter table public.account_settings drop constraint if exists account_settings_community;
alter table public.account_settings add constraint account_settings_community check (
  shared_sections <@ array['player','team','manager','tactic','lineups','ratings']::text[]
  and friend_requests in ('everyone', 'nobody')
  and muted_notifications <@ array['friend_request','friend_accepted','mention','reply']::text[]
  and cardinality(shared_sections) <= 6 and cardinality(muted_notifications) <= 4
);

grant select (shared_sections, show_comments, friend_requests, muted_notifications)
  on public.account_settings to authenticated;
grant update (shared_sections, show_comments, friend_requests, muted_notifications)
  on public.account_settings to authenticated;
-- username_changed_at sigue sin permiso de escritura: el plazo de 30 días no se puede saltear.

drop policy if exists account_settings_owner_update on public.account_settings;
create policy account_settings_owner_update on public.account_settings
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- Toda cuenta existente tiene su fila de configuración.
insert into public.account_settings (user_id)
select p.id from public.profiles p
on conflict (user_id) do nothing;

-- 3. Bloqueos. Nadie puede saber quién lo bloqueó.
create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);
alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from public, anon, authenticated;
-- Sin políticas: sólo se usa a través de las funciones de 03-amistades.sql.

-- 4. Restricciones de moderación (until nulo = sin vencimiento).
create table if not exists public.user_restrictions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  until timestamptz,
  reason text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint user_restrictions_reason_length check (char_length(reason) <= 300)
);
create index if not exists user_restrictions_created_by_idx on public.user_restrictions (created_by);
alter table public.user_restrictions enable row level security;
revoke all on public.user_restrictions from public, anon, authenticated;

-- 5. Límite de acciones: una fila por persona y acción, no crece con el uso.
create table if not exists private.rate_counters (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  window_start timestamptz not null default now(),
  hits integer not null default 1,
  primary key (user_id, action)
);
alter table private.rate_counters enable row level security;
revoke all on private.rate_counters from public, anon, authenticated;

-- Cuenta una acción y dice si todavía entra en el límite.
create or replace function private.rate_take(p_user uuid, p_action text, p_max integer, p_window interval)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  current_hits integer;
begin
  insert into private.rate_counters as r (user_id, action) values (p_user, p_action)
  on conflict (user_id, action) do update set
    hits = case when r.window_start < now() - p_window then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - p_window then now() else r.window_start end
  returning hits into current_hits;
  return current_hits <= p_max;
end;
$$;

create or replace function private.rate_limit(p_action text, p_max integer, p_window interval)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.rate_take((select auth.uid()), p_action, p_max, p_window) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
end;
$$;

-- Sesión iniciada y sin restricción vigente.
create or replace function private.require_participant()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'login_required' using errcode = '42501';
  end if;
  if exists (select 1 from public.user_restrictions r
             where r.user_id = uid and (r.until is null or r.until > now())) then
    raise exception 'account_restricted' using errcode = '42501';
  end if;
  return uid;
end;
$$;

-- Bloqueo en cualquiera de los dos sentidos.
create or replace function private.is_blocked(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_blocks x
    where (x.blocker_id = a and x.blocked_id = b) or (x.blocker_id = b and x.blocked_id = a));
$$;

-- Personas que quien consulta no puede ver, y que tampoco lo ven: las que bloqueó y las que lo bloquearon.
-- Única excepción: la cuenta oficial sigue visible para quien ella haya bloqueado (sus avisos son para todos).
-- La usan la política RLS de comentarios y todas las lecturas. Se calcula una vez por consulta, no por fila.
create or replace function private.hidden_authors()
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(x.id), '{}') from (
    select b.blocked_id as id from public.user_blocks b where b.blocker_id = (select auth.uid())
    union
    select b.blocker_id from public.user_blocks b where b.blocked_id = (select auth.uid())
      and not exists (select 1 from public.staff_roles r where r.user_id = b.blocker_id and r.role = 'admin')) x;
$$;

create or replace function private.role_of(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select r.role from public.staff_roles r where r.user_id = p_user;
$$;

-- Tarjeta pública de una persona: los únicos datos que salen en listas y avisos.
create or replace function private.user_card(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'username', p.username::text, 'display_name', p.display_name,
    'avatar_url', p.avatar_url, 'role', private.role_of(p.id))
  from public.profiles p where p.id = p_user;
$$;

-- 6. Nombres reservados: nadie puede hacerse pasar por la cuenta oficial.
--    Sólo se comprueba al crear o cambiar el nombre; los existentes no se tocan.
create or replace function private.guard_reserved_username()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  plain text := regexp_replace(lower(new.username::text), '[._]', '', 'g');
begin
  if tg_op = 'UPDATE' and lower(new.username::text) = lower(old.username::text) then return new; end if;
  if (select auth.uid()) is null and tg_op = 'UPDATE' then return new; end if; -- SQL Editor
  if plain ~ '^(laqp|admin|moderador|moderator|soporte|support)' or plain ~ '(laaraniaquepica|laaranaquepica)' then
    if private.role_of(new.id) = 'admin' then return new; end if;
    -- El alta nunca falla: recibe el nombre automático y después puede cambiarlo.
    if tg_op = 'INSERT' then
      new.username := 'usuario_' || substr(replace(new.id::text, '-', ''), 1, 12);
      return new;
    end if;
    raise exception 'username_reserved' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_reserved_username on public.profiles;
create trigger profiles_reserved_username
before insert or update of username on public.profiles
for each row execute function private.guard_reserved_username();

revoke all on function private.rate_take(uuid, text, integer, interval) from public, anon, authenticated;
revoke all on function private.hidden_authors() from public, anon;
grant execute on function private.hidden_authors() to authenticated; -- La evalúa la política RLS. El esquema private no se publica en la API.
revoke all on function private.rate_limit(text, integer, interval) from public, anon, authenticated;
revoke all on function private.require_participant() from public, anon, authenticated;
revoke all on function private.is_blocked(uuid, uuid) from public, anon, authenticated;
revoke all on function private.role_of(uuid) from public, anon, authenticated;
revoke all on function private.user_card(uuid) from public, anon, authenticated;
revoke all on function private.guard_reserved_username() from public, anon, authenticated;

commit;
