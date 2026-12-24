-- LAqP.website · Comunidad · 05 · Moderación
-- ESTADO: APLICADO en producción el 2026-12-24. Requiere 01 a 04.
-- Afecta: public.staff_roles (sólo confirma que nadie puede escribirla desde la web).
-- Crea: public.moderation_log y las funciones de moderación. Los permisos salen de
-- public.staff_roles, ligada al ID interno de Supabase Auth; nunca del correo ni del nombre.

begin;
set local lock_timeout = '5s';

create table if not exists public.moderation_log (
  id bigint generated always as identity primary key,
  moderator_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_user_id uuid references public.profiles(id) on delete set null,
  comment_id uuid references public.comments(id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now(),
  constraint moderation_log_note_length check (char_length(note) <= 300)
);
create index if not exists moderation_log_moderator_idx on public.moderation_log (moderator_id);
create index if not exists moderation_log_target_idx on public.moderation_log (target_user_id);
create index if not exists moderation_log_comment_idx on public.moderation_log (comment_id);
alter table public.moderation_log enable row level security;
revoke all on public.moderation_log from public, anon, authenticated;

-- Los roles sólo se escriben desde el SQL Editor: tampoco con la clave de servicio.
-- (Los permisos anteriores quedaron guardados en 01 y los repone 99-reversion.sql.)
revoke insert, update, delete, truncate, references, trigger on public.staff_roles from public, anon, authenticated, service_role;

create or replace function private.require_staff()
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'staff_only' using errcode = '42501'; end if;
  return (select auth.uid());
end;
$$;

-- Queda registrada toda acción sobre comentarios ajenos, también si se hace sin pasar por el panel.
create or replace function private.log_comment_moderation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
begin
  if actor is not null and actor <> new.user_id and new.status <> old.status then
    insert into public.moderation_log (moderator_id, action, target_user_id, comment_id, note)
    values (actor, 'comment_' || new.status, new.user_id, new.id, left(old.content, 300));
    if new.status in ('hidden', 'deleted') then
      update public.comment_reports r set status = 'actioned' where r.comment_id = new.id and r.status = 'pending';
      delete from public.notifications n where n.comment_id = new.id;
    end if;
  end if;
  return null;
end;
$$;
drop trigger if exists comments_log_moderation on public.comments;
create trigger comments_log_moderation
after update of status on public.comments
for each row execute function private.log_comment_moderation();

create or replace function public.mod_set_comment(p_comment uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  if p_status not in ('visible', 'hidden', 'deleted') then raise exception 'unknown_action' using errcode = '22023'; end if;
  update public.comments c set status = p_status where c.id = p_comment;
  if not found then raise exception 'comment_unavailable' using errcode = 'P0002'; end if;
end;
$$;

-- Cierra todos los reportes pendientes de un comentario sin tocarlo.
create or replace function public.mod_dismiss_reports(p_comment uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff();
begin
  update public.comment_reports r set status = 'dismissed' where r.comment_id = p_comment and r.status = 'pending';
  if found then
    insert into public.moderation_log (moderator_id, action, target_user_id, comment_id)
    select me, 'reports_dismissed', c.user_id, c.id from public.comments c where c.id = p_comment;
  end if;
end;
$$;

-- p_hours nulo: sin vencimiento. 0: levantar la restricción.
create or replace function public.mod_restrict_user(p_user uuid, p_hours integer, p_reason text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff();
begin
  if p_user = me or private.role_of(p_user) is not null and not private.is_admin() or private.role_of(p_user) = 'admin' then
    raise exception 'cannot_restrict_staff' using errcode = '42501';
  end if;
  if p_hours = 0 then
    delete from public.user_restrictions r where r.user_id = p_user;
    if not found then return; end if;
  else
    if p_hours < 0 or p_hours > 8760 then raise exception 'unknown_action' using errcode = '22023'; end if;
    insert into public.user_restrictions as r (user_id, until, reason, created_by)
    values (p_user, now() + make_interval(hours => p_hours), left(btrim(coalesce(p_reason, '')), 300), me)
    on conflict (user_id) do update
      set until = excluded.until, reason = excluded.reason, created_by = me, created_at = now();
  end if;
  insert into public.moderation_log (moderator_id, action, target_user_id, note)
  values (me, case when p_hours = 0 then 'user_released' else 'user_restricted' end, p_user,
    left(coalesce(p_hours || ' h · ', '') || btrim(coalesce(p_reason, '')), 300));
end;
$$;

-- p_view: reports (pendientes, agrupados por comentario), hidden, restricted, log.
create or replace function public.mod_list(p_view text, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
  skip integer := greatest(p_offset, 0);
begin
  perform private.require_staff();
  if p_view = 'reports' then
    select jsonb_agg(to_jsonb(x)) into result from (
      select c.id, c.page_type, c.page_id, c.content, c.status, c.created_at, private.user_card(c.user_id) as author,
        count(*) as reports, jsonb_agg(distinct r.reason) as reasons, min(r.created_at) as first_report
      from public.comment_reports r join public.comments c on c.id = r.comment_id
      where r.status = 'pending' and c.status <> 'deleted' -- Si lo borró su autor, no queda nada que moderar.
      group by c.id order by count(*) desc, min(r.created_at), c.id offset skip limit 20) x;
  elsif p_view = 'hidden' then
    select jsonb_agg(to_jsonb(x)) into result from (
      select c.id, c.page_type, c.page_id, c.content, c.status, c.created_at, private.user_card(c.user_id) as author
      from public.comments c where c.status = 'hidden' order by c.updated_at desc, c.id offset skip limit 20) x;
  elsif p_view = 'restricted' then
    select jsonb_agg(to_jsonb(x)) into result from (
      select private.user_card(r.user_id) as author, r.until, r.reason, r.created_at
      from public.user_restrictions r where r.until is null or r.until > now()
      order by r.created_at desc, r.user_id offset skip limit 20) x;
  elsif p_view = 'log' then
    select jsonb_agg(to_jsonb(x)) into result from (
      select l.id, l.action, l.note, l.created_at, private.user_card(l.moderator_id) as moderator,
        private.user_card(l.target_user_id) as author
      from public.moderation_log l order by l.id desc offset skip limit 20) x;
  else
    raise exception 'unknown_list' using errcode = '22023';
  end if;
  return coalesce(result, '[]'::jsonb);
end;
$$;

-- Lo oculto se lista sin recorrer toda la tabla.
create index if not exists comments_hidden_idx on public.comments (updated_at desc) where status = 'hidden';

-- Freno a los reportes en masa.
create or replace function private.limit_reports()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null then perform private.rate_limit('report', 20, interval '1 day'); end if;
  return new;
end;
$$;
drop trigger if exists comment_reports_limit on public.comment_reports;
create trigger comment_reports_limit before insert on public.comment_reports
for each row execute function private.limit_reports();

revoke all on function private.require_staff() from public, anon, authenticated;
revoke all on function private.log_comment_moderation() from public, anon, authenticated;
revoke all on function private.limit_reports() from public, anon, authenticated;
revoke all on function public.mod_set_comment(uuid, text) from public, anon;
revoke all on function public.mod_dismiss_reports(uuid) from public, anon;
revoke all on function public.mod_restrict_user(uuid, integer, text) from public, anon;
revoke all on function public.mod_list(text, integer) from public, anon;
grant execute on function public.mod_set_comment(uuid, text) to authenticated;
grant execute on function public.mod_dismiss_reports(uuid) to authenticated;
grant execute on function public.mod_restrict_user(uuid, integer, text) to authenticated;
grant execute on function public.mod_list(text, integer) to authenticated;

commit;
