-- LAqP.website · Comunidad · 99 · Reversión (NO borra datos)
-- ESTADO: PREPARADO. Deshace 01 a 09, aunque se hayan aplicado sólo en parte, y deja funciones, triggers, políticas,
-- permisos y roles EXACTAMENTE como estaban: los repone desde private.community_state, la foto que tomó 01.
-- CONSERVA cuentas, perfiles, comentarios, reportes, favoritos, alineaciones, valoraciones y archivos.
-- Conserva también, sin uso, las tablas y columnas de la comunidad: al volver a aplicar 01 a 08 recuperan su contenido.
--
-- Orden: 98-reabrir.sql → publicar la web anterior → este archivo. Es una sola transacción: si algo falla, no cambia nada.
--
-- Lo único que no vuelve al estado anterior:
--   · los límites del bucket, si se cambiaron: se reponen en el panel de Supabase (ver README.md), antes de 98.
--   · los comentarios de cuentas eliminadas después de 08 siguen como «Comentario eliminado» y sin autor. Por eso, si hay
--     alguno, comments.user_id sigue admitiendo nulo. La web anterior los muestra bien.
--   · una cuenta eliminada sólo se recupera con un respaldo.
--   · avatar-lifecycle.sql es una pieza aparte y queda: sólo impide borrar una foto en uso, también con la web anterior.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('private.community_state') is null then
    raise exception 'No hay estado anterior guardado: la etapa no está aplicada o ya se revirtió.';
  end if;
end;
$$;

-- 1. Políticas nuevas.
drop policy if exists comments_direct_read_own on public.comments;
drop policy if exists comments_direct_update_own on public.comments;
drop policy if exists comments_hide_blocked on public.comments;
drop policy if exists reports_direct_read_closed on public.comment_reports;
drop policy if exists reports_direct_update_closed on public.comment_reports;
drop policy if exists staff_roles_read_own on public.staff_roles;
drop policy if exists account_settings_owner_update on public.account_settings;
drop policy if exists avatars_server_only on storage.objects;
drop policy if exists avatars_immutable on storage.objects;
drop policy if exists avatars_no_listing on storage.objects;

-- 2. Triggers nuevos.
drop trigger if exists comments_process on public.comments;
drop trigger if exists comments_log_moderation on public.comments;
drop trigger if exists comment_likes_count on public.comment_likes;
drop trigger if exists comment_reports_limit on public.comment_reports;
drop trigger if exists profiles_reserved_username on public.profiles;
drop trigger if exists profiles_release_account on public.profiles;
drop trigger if exists staff_roles_guard on public.staff_roles;
drop trigger if exists saved_lineups_limit on public.saved_lineups;
drop trigger if exists saved_items_limit on public.saved_items;
drop trigger if exists ratings_limit on public.ratings;

-- 3. Funciones anteriores: se repone la definición guardada. Antes que las nuevas se eliminen, para que nunca quede
--    un trigger apuntando a una función que ya no existe.
do $$
declare
  saved record;
begin
  for saved in select s.value from private.community_state s where s.kind = 'function' order by s.name loop
    execute saved.value;
  end loop;
end;
$$;

-- 4. Funciones nuevas.
drop function if exists
  public.friend_action(uuid, text), public.get_profile(uuid, text), public.get_profile_comments(uuid, timestamptz, integer),
  public.get_shared_section(uuid, text, integer), public.get_shared_lineup(uuid), public.get_activity_counts(),
  public.list_people(text, integer), public.search_people(text, boolean), public.set_comment_like(uuid, boolean),
  public.get_comments(text, text, text, uuid, integer), public.get_replies(uuid, integer), public.get_comment_thread(uuid),
  public.get_notifications(bigint, integer), public.mark_notifications_read(bigint[]), public.unread_notifications(),
  public.mod_set_comment(uuid, text), public.mod_dismiss_reports(uuid), public.mod_restrict_user(uuid, integer, text),
  public.mod_list(text, integer), public.avatar_change_gate(uuid), public.account_prepare_deletion(uuid),
  public.account_delete_request(uuid, text), public.account_pending_files(uuid);
-- Las firmas que usan la fila de comments o sus tipos propios se resuelven igual que las demás.
drop function if exists
  private.thread_json(public.comments, uuid, uuid[], integer), private.replies_json(uuid, uuid, uuid[], integer, integer),
  private.comment_shown(public.comments, uuid, uuid[]), private.comment_json(public.comments, uuid, uuid[]),
  private.process_comment(), private.count_comment_like(), private.notify(uuid, uuid, text, uuid),
  private.log_comment_moderation(), private.limit_reports(), private.require_staff(),
  private.friend_ids(uuid), private.are_friends(uuid, uuid), private.relation(uuid, uuid), private.user_card(uuid),
  private.role_of(uuid), private.hidden_authors(), private.is_blocked(uuid, uuid), private.require_participant(),
  private.rate_limit(text, integer, interval), private.rate_take(uuid, text, integer, interval),
  private.guard_reserved_username(), private.release_account(), private.limit_saved(), private.guard_staff_roles(),
  private.assign_official_admin(uuid, uuid, text);

-- 5. Roles: sólo las cuentas que tocó 07 vuelven al rol que tenían. Los moderadores agregados después no se tocan.
drop index if exists public.staff_roles_single_admin;
do $$
declare
  saved record;
begin
  for saved in select s.name::uuid as id, s.value as role from private.community_state s where s.kind = 'role' loop
    if saved.role = '' then
      delete from public.staff_roles r where r.user_id = saved.id;
    elsif exists (select 1 from auth.users u where u.id = saved.id) then
      insert into public.staff_roles as r (user_id, role) values (saved.id, saved.role)
      on conflict (user_id) do update set role = excluded.role;
    end if;
  end loop;
end;
$$;

-- 6. Permisos de tablas y columnas, tal como estaban.
do $$
declare
  saved record;
begin
  for saved in select s.name, s.value from private.community_state s where s.kind = 'grants' loop
    execute format('revoke all on %s from public, anon, authenticated, service_role', saved.name); -- También los de columna.
    if saved.value <> '' then execute saved.value; end if;
  end loop;
end;
$$;

-- 7. Índices y restricciones sobre tablas anteriores.
drop index if exists public.profiles_username_trgm_idx, public.profiles_display_name_trgm_idx,
  public.comments_page_likes_idx, public.comments_reply_to_idx, public.comments_hidden_idx;
alter table public.comments drop constraint if exists comments_author_required;
do $$
begin
  if not exists (select 1 from public.comments c where c.user_id is null) then
    alter table public.comments alter column user_id set not null;
  else
    raise notice 'Hay comentarios de cuentas eliminadas: comments.user_id sigue admitiendo nulo.';
  end if;
end;
$$;

-- 8. Fin: se elimina la foto, para que una nueva aplicación tome otra.
drop function if exists private.remember_grants(regclass), private.remember_function(text), private.remember(text, text, text);
drop table private.community_state;

commit;

-- Comprobación: 0 filas. Son funciones y triggers de la comunidad que no deberían quedar.
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'private') and p.proname in ('friend_action', 'get_comments', 'get_profile', 'mod_list',
  'hidden_authors', 'process_comment', 'release_account', 'assign_official_admin', 'avatar_change_gate')
union all
select t.tgname from pg_trigger t where not t.tgisinternal and t.tgname in ('comments_process', 'comment_likes_count',
  'comments_log_moderation', 'profiles_release_account', 'profiles_reserved_username', 'staff_roles_guard');
