-- LAqP.website · Comunidad · 03 · Amistades, bloqueos, búsqueda y perfiles
-- ESTADO: APLICADO en producción el 2026-12-24. Requiere 01-base.sql y 02-notificaciones.sql.
-- Crea: public.friendships y las funciones públicas de perfil, amistad y búsqueda.
-- La tabla no tiene permisos directos: toda operación pasa por funciones que validan.
-- La lista de amigos es privada, sin excepciones: ninguna función acepta el ID de otra persona para pedirla.
-- De los demás sólo se informa la cantidad (get_profile.friend_count).

begin;
set local lock_timeout = '5s';

-- Una fila por par de personas, siempre en el mismo orden: no puede haber dos relaciones.
create table if not exists public.friendships (
  user_low uuid not null references public.profiles(id) on delete cascade,
  user_high uuid not null references public.profiles(id) on delete cascade,
  requested_by uuid not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  primary key (user_low, user_high),
  constraint friendships_order check (user_low < user_high),
  constraint friendships_requester check (requested_by in (user_low, user_high)),
  constraint friendships_status_check check (status in ('pending', 'accepted', 'declined'))
);
create index if not exists friendships_high_idx on public.friendships (user_high, status);
create index if not exists friendships_low_idx on public.friendships (user_low, status);
alter table public.friendships enable row level security;
revoke all on public.friendships from public, anon, authenticated;

-- Estado visto por p_viewer: none, friends, outgoing, incoming, blocked (bloqueado por p_viewer).
-- Un rechazo se ve como «outgoing» para quien pidió: no se le informa que fue rechazado. A los 30 días puede
-- volver a pedirla.
create or replace function private.relation(p_viewer uuid, p_other uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_viewer is null then 'guest'
    when p_viewer = p_other then 'self'
    when exists (select 1 from public.user_blocks b where b.blocker_id = p_viewer and b.blocked_id = p_other) then 'blocked'
    else coalesce((select case
        when f.status = 'accepted' then 'friends'
        when f.status = 'declined' and f.requested_by = p_viewer and f.decided_at > now() - interval '30 days' then 'outgoing'
        when f.status = 'declined' then 'none'
        when f.requested_by = p_viewer then 'outgoing' else 'incoming' end
      from public.friendships f
      where f.user_low = least(p_viewer, p_other) and f.user_high = greatest(p_viewer, p_other)), 'none')
  end;
$$;

create or replace function private.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships f
    where f.user_low = least(a, b) and f.user_high = greatest(a, b) and f.status = 'accepted');
$$;

create or replace function private.friend_ids(p_user uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select f.user_high from public.friendships f where f.user_low = p_user and f.status = 'accepted'
  union all
  select f.user_low from public.friendships f where f.user_high = p_user and f.status = 'accepted';
$$;

-- Única puerta de entrada para cambiar una relación.
-- Acciones: request, cancel, accept, decline, remove, block, unblock. Devuelve el estado resultante.
create or replace function public.friend_action(p_user uuid, p_action text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  low uuid := least(me, p_user);
  high uuid := greatest(me, p_user);
  row_now public.friendships%rowtype;
begin
  if me is null then raise exception 'login_required' using errcode = '42501'; end if;
  if p_user is null or p_user = me then raise exception 'self_relation' using errcode = '23514'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;

  -- Serializa las acciones sobre el mismo par (dos pestañas, dos solicitudes cruzadas).
  perform pg_advisory_xact_lock(hashtextextended(low::text || high::text, 0));
  select * into row_now from public.friendships f where f.user_low = low and f.user_high = high;

  if p_action = 'request' then
    perform private.require_participant();
    if row_now.status = 'accepted' or (row_now.status = 'pending' and row_now.requested_by = me) then
      return private.relation(me, p_user);
    end if;
    if private.is_blocked(me, p_user) then
      -- Si quien bloqueó es la otra persona, la respuesta es la misma que con las solicitudes cerradas.
      raise exception '%', case when private.relation(me, p_user) = 'blocked' then 'relation_unavailable' else 'requests_closed' end
        using errcode = '42501';
    end if;
    if row_now.status = 'pending' then -- La otra persona ya la había pedido: quedan como amigos.
      update public.friendships f set status = 'accepted', decided_at = now()
      where f.user_low = low and f.user_high = high;
      delete from public.notifications n where n.user_id = me and n.actor_id = p_user and n.kind = 'friend_request';
      perform private.notify(p_user, me, 'friend_accepted');
      return 'friends';
    end if;
    if row_now.status = 'declined' and row_now.requested_by = me and row_now.decided_at > now() - interval '30 days' then
      return 'outgoing'; -- Rechazada hace poco: no se vuelve a molestar ni se revela.
    end if;
    if exists (select 1 from public.account_settings s where s.user_id = p_user and s.friend_requests = 'nobody') then
      raise exception 'requests_closed' using errcode = '42501';
    end if;
    perform private.rate_limit('friend_request', 20, interval '1 day');
    insert into public.friendships as f (user_low, user_high, requested_by) values (low, high, me)
    on conflict (user_low, user_high) do update
      set requested_by = me, status = 'pending', created_at = now(), decided_at = null;
    perform private.notify(p_user, me, 'friend_request');

  elsif p_action = 'cancel' then
    -- Una solicitud ya rechazada no se borra: evita cancelar y volver a pedir.
    delete from public.friendships f
    where f.user_low = low and f.user_high = high and f.status = 'pending' and f.requested_by = me;
    if found then
      delete from public.notifications n where n.user_id = p_user and n.actor_id = me and n.kind = 'friend_request';
    end if;

  elsif p_action in ('accept', 'decline') then
    update public.friendships f
    set status = case p_action when 'accept' then 'accepted' else 'declined' end, decided_at = now()
    where f.user_low = low and f.user_high = high and f.status = 'pending' and f.requested_by = p_user;
    if not found then raise exception 'request_not_found' using errcode = 'P0002'; end if;
    delete from public.notifications n where n.user_id = me and n.actor_id = p_user and n.kind = 'friend_request';
    if p_action = 'accept' then perform private.notify(p_user, me, 'friend_accepted'); end if;

  elsif p_action = 'remove' then
    delete from public.friendships f
    where f.user_low = low and f.user_high = high and f.status = 'accepted';

  elsif p_action = 'block' then
    if private.role_of(p_user) = 'admin' then raise exception 'cannot_block_admin' using errcode = '42501'; end if;
    perform private.rate_limit('block', 60, interval '1 day');
    insert into public.user_blocks (blocker_id, blocked_id) values (me, p_user) on conflict do nothing;
    delete from public.friendships f where f.user_low = low and f.user_high = high;
    delete from public.notifications n
    where (n.user_id = me and n.actor_id = p_user) or (n.user_id = p_user and n.actor_id = me);

  elsif p_action = 'unblock' then
    delete from public.user_blocks b where b.blocker_id = me and b.blocked_id = p_user;

  else
    raise exception 'unknown_action' using errcode = '22023';
  end if;
  return private.relation(me, p_user);
end;
$$;

-- Perfil completo en una consulta, ya filtrado según la privacidad de su dueño.
create or replace function public.get_profile(p_id uuid default null, p_username text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  p public.profiles%rowtype;
  s public.account_settings%rowtype;
  rel text;
  blocked boolean;
begin
  if p_id is not null then
    select * into p from public.profiles x where x.id = p_id;
  else
    select * into p from public.profiles x where x.username operator(extensions.=) btrim(p_username, '@ ')::extensions.citext limit 1;
  end if;
  if p.id is null then return null; end if;
  select * into s from public.account_settings x where x.user_id = p.id;
  rel := private.relation(me, p.id);
  blocked := private.is_blocked(me, p.id);
  -- Con un bloqueo de por medio queda sólo la ficha pública, la misma que ve un visitante sin sesión.
  return jsonb_build_object(
    'id', p.id, 'username', p.username::text, 'display_name', p.display_name, 'avatar_url', p.avatar_url,
    'bio', p.bio, 'created_at', p.created_at, 'role', private.role_of(p.id),
    'fan_team_ids', to_jsonb(p.fan_team_ids), 'national_team_id', p.national_team_id,
    'relation', rel,
    'can_request', rel = 'none' and coalesce(s.friend_requests, 'everyone') = 'everyone' and not blocked,
    -- Sólo la cantidad, igual para todos. Ocultarla ante un bloqueo revelaría que existe.
    'friend_count', (select count(*) from private.friend_ids(p.id)),
    'show_comments', rel = 'self' or (coalesce(s.show_comments, true) and not blocked),
    'shared_sections', case when blocked then '[]'::jsonb else to_jsonb(coalesce(s.shared_sections, '{}')) end
  );
end;
$$;

-- Comentarios visibles de una persona, si decidió mostrarlos.
create or replace function public.get_profile_comments(p_user uuid, p_before timestamptz default null, p_limit integer default 10)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
    select c.id, c.page_type, c.page_id, c.content, c.created_at, c.parent_id is not null as is_reply
    from public.comments c
    where c.user_id = p_user and c.status = 'visible' and (p_before is null or c.created_at < p_before)
      and ((select auth.uid()) = p_user or exists (
        select 1 from public.account_settings s where s.user_id = p_user and s.show_comments)
        and not private.is_blocked((select auth.uid()), p_user))
    order by c.created_at desc limit least(greatest(coalesce(p_limit, 10), 1), 30)) x;
$$;

-- Contenido guardado de otra persona: vacío salvo que haya compartido esa sección.
create or replace function public.get_shared_section(p_user uuid, p_section text, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if not exists (select 1 from public.account_settings s
                 where s.user_id = p_user and p_section = any (s.shared_sections))
     or private.is_blocked((select auth.uid()), p_user) then return '[]'::jsonb; end if;
  if p_section = 'lineups' then
    select jsonb_agg(to_jsonb(x)) into result from (
      select l.id, l.name, l.updated_at from public.saved_lineups l where l.user_id = p_user
      order by l.updated_at desc offset greatest(p_offset, 0) limit 24) x;
  elsif p_section = 'ratings' then
    select jsonb_agg(to_jsonb(x)) into result from (
      select r.item_type, r.item_id, r.rating, r.updated_at from public.ratings r where r.user_id = p_user
      order by r.updated_at desc offset greatest(p_offset, 0) limit 24) x;
  else
    select jsonb_agg(to_jsonb(x)) into result from (
      select i.item_type, i.item_id, i.created_at from public.saved_items i
      where i.user_id = p_user and i.item_type = p_section
      order by i.created_at desc offset greatest(p_offset, 0) limit 24) x;
  end if;
  return coalesce(result, '[]'::jsonb);
end;
$$;

-- Una alineación compartida, para abrirla en el Creador de alineaciones.
create or replace function public.get_shared_lineup(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'name', l.name, 'data', l.data, 'created_at', l.created_at,
    'owner', private.user_card(l.user_id))
  from public.saved_lineups l join public.account_settings s on s.user_id = l.user_id
  where l.id = p_id and 'lineups' = any (s.shared_sections) and not private.is_blocked((select auth.uid()), l.user_id);
$$;

-- Totales de Mi actividad en una sola consulta.
create or replace function public.get_activity_counts()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'comments', (select count(*) from public.comments c where c.user_id = me.id),
    'lineups', (select count(*) from public.saved_lineups l where l.user_id = me.id),
    'ratings', (select count(*) from public.ratings r where r.user_id = me.id),
    'player', 0, 'team', 0, 'manager', 0, 'tactic', 0)
    || coalesce((select jsonb_object_agg(x.item_type, x.n) from (
      select i.item_type, count(*) as n from public.saved_items i where i.user_id = me.id group by i.item_type) x), '{}'::jsonb)
  from (select (select auth.uid()) as id) me;
$$;

-- Listas propias, paginadas: friends, incoming, outgoing y blocked. Siempre de quien tiene la sesión: no hay forma de
-- pedir las de otra persona, tampoco para el equipo de moderación.
create or replace function public.list_people(p_list text, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  ids uuid[];
begin
  if me is null then raise exception 'login_required' using errcode = '42501'; end if;
  if p_list = 'friends' then
    select array_agg(x.id) into ids from (
      select p.id from private.friend_ids(me) f(id) join public.profiles p on p.id = f.id
      order by lower(coalesce(p.display_name, p.username::text)), p.id offset greatest(p_offset, 0) limit 30) x;
  elsif p_list in ('incoming', 'outgoing') then
    select array_agg(x.id) into ids from (
      select case when f.user_low = me then f.user_high else f.user_low end as id
      from public.friendships f
      where me in (f.user_low, f.user_high)
        and case when p_list = 'incoming' then f.status = 'pending' and f.requested_by <> me
                 else private.relation(me, case when f.user_low = me then f.user_high else f.user_low end) = 'outgoing' end
      order by f.created_at desc, id offset greatest(p_offset, 0) limit 30) x;
  elsif p_list = 'blocked' then
    select array_agg(x.id) into ids from (
      select b.blocked_id as id from public.user_blocks b where b.blocker_id = me
      order by b.created_at desc, b.blocked_id offset greatest(p_offset, 0) limit 30) x;
  else
    raise exception 'unknown_list' using errcode = '22023';
  end if;
  return coalesce((select jsonb_agg(private.user_card(u.id) order by u.n)
                   from unnest(ids) with ordinality u(id, n)), '[]'::jsonb);
end;
$$;

-- Búsqueda (sólo con sesión, desde 2 caracteres, 10 resultados). Con p_mention la usa el selector de @:
-- primero amigos, después la cuenta oficial y por último el resto. Sin texto: amigos y cuenta oficial.
create or replace function public.search_people(p_query text, p_mention boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  q text := lower(btrim(coalesce(p_query, ''), ' @'));
  safe text := replace(replace(replace(left(q, 60), '\', '\\'), '%', '\%'), '_', '\_');
  result jsonb;
begin
  if me is null then raise exception 'login_required' using errcode = '42501'; end if;
  if char_length(q) < 2 and not p_mention then return '[]'::jsonb; end if;
  with candidates as (
    select f.id from private.friend_ids(me) f(id) where p_mention
    union select r.user_id from public.staff_roles r where p_mention and r.role = 'admin'
    union (select p.id from public.profiles p
           where char_length(q) >= 2
             and (lower(p.username::text) like '%' || safe || '%' or lower(p.display_name) like '%' || safe || '%')
           order by (lower(p.username::text) like safe || '%') desc, char_length(p.username::text) limit 40)
  ), ranked as (
    select p.id, private.are_friends(me, p.id) as friend, private.role_of(p.id) = 'admin' as official,
      (lower(p.username::text) like safe || '%' or lower(p.display_name) like safe || '%') as prefix, p.username
    from candidates c join public.profiles p on p.id = c.id
    where p.id <> me and not private.is_blocked(me, p.id)
      and (q = '' or lower(p.username::text) like '%' || safe || '%' or lower(p.display_name) like '%' || safe || '%')
  )
  select jsonb_agg(private.user_card(x.id) || jsonb_build_object('friend', x.friend, 'relation', private.relation(me, x.id)))
  into result from (
    select r.* from ranked r
    order by (p_mention and r.friend) desc, coalesce(p_mention and r.official, false) desc, r.prefix desc, r.username
    limit case when p_mention then 8 else 10 end) x;
  return coalesce(result, '[]'::jsonb);
end;
$$;

revoke all on function private.relation(uuid, uuid) from public, anon, authenticated;
revoke all on function private.are_friends(uuid, uuid) from public, anon, authenticated;
revoke all on function private.friend_ids(uuid) from public, anon, authenticated;
revoke all on function public.get_activity_counts() from public, anon;
grant execute on function public.get_activity_counts() to authenticated;
revoke all on function public.friend_action(uuid, text) from public, anon;
revoke all on function public.get_profile(uuid, text) from public;
revoke all on function public.get_profile_comments(uuid, timestamptz, integer) from public;
revoke all on function public.get_shared_section(uuid, text, integer) from public;
revoke all on function public.get_shared_lineup(uuid) from public;
revoke all on function public.list_people(text, integer) from public, anon;
revoke all on function public.search_people(text, boolean) from public, anon;
grant execute on function public.friend_action(uuid, text) to authenticated;
grant execute on function public.search_people(text, boolean) to authenticated;
grant execute on function public.get_profile(uuid, text) to anon, authenticated;
grant execute on function public.get_profile_comments(uuid, timestamptz, integer) to anon, authenticated;
grant execute on function public.get_shared_section(uuid, text, integer) to anon, authenticated;
grant execute on function public.get_shared_lineup(uuid) to anon, authenticated;
grant execute on function public.list_people(text, integer) to authenticated;

commit;
