-- LAqP.website · Comunidad · 99b · Borrar los datos de la comunidad
-- ##########################  IRREVERSIBLE  ##########################
-- Elimina para siempre amistades, bloqueos, likes, menciones, avisos, restricciones, registro de moderación, clubes elegidos
-- y preferencias de privacidad. Sólo se recuperan restaurando un respaldo (pg_dump) hecho ANTES de este paso.
-- NO hace falta para volver a la web anterior: alcanza con 99-reversion.sql. Sirve sólo para abandonar la etapa.
-- No toca cuentas, perfiles, comentarios, reportes, favoritos, alineaciones, valoraciones ni archivos.
--
-- Requiere 99-reversion.sql ya ejecutado y, en la misma ejecución, esta línea sin los guiones:
-- set laqp.confirmar = 'BORRAR DATOS DE COMUNIDAD';

begin;
set local lock_timeout = '5s';

do $$
begin
  if coalesce(current_setting('laqp.confirmar', true), '') <> 'BORRAR DATOS DE COMUNIDAD' then
    raise exception 'Falta la confirmación. No se borró nada.';
  end if;
  if to_regclass('private.community_state') is not null then
    raise exception 'Primero hay que ejecutar 99-reversion.sql. No se borró nada.';
  end if;
end;
$$;

drop table if exists public.moderation_log, public.notifications, public.comment_mentions, public.comment_likes,
  public.friendships, public.user_restrictions, public.user_blocks, private.rate_counters, private.deleted_accounts;
alter table public.comments drop column if exists reply_to_id, drop column if exists like_count;
alter table public.profiles drop constraint if exists profiles_fan_teams_format, drop constraint if exists profiles_national_team_format,
  drop column if exists fan_team_ids, drop column if exists national_team_id;
alter table public.account_settings drop constraint if exists account_settings_community,
  drop column if exists shared_sections, drop column if exists show_comments,
  drop column if exists friend_requests, drop column if exists muted_notifications;
-- pg_trgm queda instalada: no ocupa espacio y podría usarla otra parte del proyecto.

commit;
