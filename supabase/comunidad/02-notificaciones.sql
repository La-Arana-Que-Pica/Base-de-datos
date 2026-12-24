-- LAqP.website · Comunidad · 02 · Notificaciones
-- ESTADO: APLICADO en producción el 2026-12-24. Requiere 01-base.sql.
-- Crea: public.notifications y sus funciones. No modifica tablas existentes.
-- Las escribe sólo la base (amistades y comentarios); el navegador lee y marca como leídas.
-- Para sumar una categoría: ampliar notifications_kind_check y account_settings_community.

begin;
set local lock_timeout = '5s';

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete cascade,
  kind text not null,
  comment_id uuid references public.comments(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint notifications_kind_check check (kind in ('friend_request', 'friend_accepted', 'mention', 'reply')),
  constraint notifications_not_self check (actor_id is distinct from user_id)
);
create index if not exists notifications_user_idx on public.notifications (user_id, id desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;
-- Una sola notificación por persona y comentario, aunque la mencionen y además le respondan.
create unique index if not exists notifications_comment_once
  on public.notifications (comment_id, user_id) where comment_id is not null;
create unique index if not exists notifications_friend_once
  on public.notifications (user_id, kind, actor_id) where comment_id is null;
create index if not exists notifications_actor_idx on public.notifications (actor_id);

alter table public.notifications enable row level security;
revoke all on public.notifications from public, anon, authenticated;

create or replace function private.notify(p_user uuid, p_actor uuid, p_kind text, p_comment uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or p_user = p_actor or private.is_blocked(p_user, p_actor) then return; end if;
  if exists (select 1 from public.account_settings s
             where s.user_id = p_user and p_kind = any (s.muted_notifications)) then return; end if;
  if p_comment is not null then
    insert into public.notifications (user_id, actor_id, kind, comment_id)
    values (p_user, p_actor, p_kind, p_comment)
    on conflict (comment_id, user_id) where comment_id is not null do nothing;
  else
    -- Se repite como mucho una vez por día, y vuelve a aparecer primera.
    delete from public.notifications n
    where n.user_id = p_user and n.kind = p_kind and n.actor_id = p_actor and n.comment_id is null
      and n.created_at < now() - interval '1 day';
    insert into public.notifications (user_id, actor_id, kind) values (p_user, p_actor, p_kind)
    on conflict (user_id, kind, actor_id) where comment_id is null do nothing;
  end if;
  -- Se guardan las últimas 200 por persona.
  delete from public.notifications n
  where n.user_id = p_user and n.id <= (
    select o.id from public.notifications o where o.user_id = p_user order by o.id desc offset 200 limit 1);
end;
$$;
revoke all on function private.notify(uuid, uuid, text, uuid) from public, anon, authenticated;

-- Contador de la campana: la única consulta periódica. Usa el índice parcial y corta en 100.
create or replace function public.unread_notifications()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from (
    select 1 from public.notifications n
    where n.user_id = (select auth.uid()) and n.read_at is null
      and (n.actor_id is null or n.actor_id <> all ((select private.hidden_authors())::uuid[])) limit 100) x;
$$;

create or replace function public.get_notifications(p_before bigint default null, p_limit integer default 15)
returns jsonb language sql stable security definer set search_path = '' as $$
  with page as (
    select n.* from public.notifications n
    where n.user_id = (select auth.uid()) and (p_before is null or n.id < p_before)
      -- Un aviso que se cruzó con un bloqueo no se muestra.
      and (n.actor_id is null or n.actor_id <> all ((select private.hidden_authors())::uuid[]))
    order by n.id desc limit least(greatest(coalesce(p_limit, 15), 1), 30)
  )
  select jsonb_build_object(
    'unread', public.unread_notifications(),
    'next', case when count(*) = least(greatest(coalesce(p_limit, 15), 1), 30) then min(page.id) end,
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'id', page.id, 'kind', page.kind, 'created_at', page.created_at, 'read', page.read_at is not null,
      'actor', private.user_card(page.actor_id),
      'comment', case when c.id is not null then jsonb_build_object(
        'id', c.id, 'page_type', c.page_type, 'page_id', c.page_id, 'excerpt', left(c.content, 120)) end
    ) order by page.id desc), '[]'::jsonb))
  from page left join public.comments c on c.id = page.comment_id and c.status = 'visible';
$$;

-- p_ids nulo marca todas. Devuelve cuántas quedan sin leer.
create or replace function public.mark_notifications_read(p_ids bigint[] default null)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'login_required' using errcode = '42501'; end if;
  update public.notifications n set read_at = now()
  where n.user_id = (select auth.uid()) and n.read_at is null
    and (p_ids is null or n.id = any (p_ids[1:100]));
  return public.unread_notifications();
end;
$$;

revoke all on function public.unread_notifications() from public, anon;
revoke all on function public.get_notifications(bigint, integer) from public, anon;
revoke all on function public.mark_notifications_read(bigint[]) from public, anon;
grant execute on function public.unread_notifications() to authenticated;
grant execute on function public.get_notifications(bigint, integer) to authenticated;
grant execute on function public.mark_notifications_read(bigint[]) to authenticated;

commit;
