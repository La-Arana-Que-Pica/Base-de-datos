-- LAqP.website · Comunidad · 98 · Reabrir el acceso directo (deshace 09-cierre.sql)
-- ESTADO: PREPARADO. No borra datos. Primer paso de una reversión: con esto la web anterior vuelve a leer los
-- comentarios y a subir fotos, así que se puede volver a publicar antes de ejecutar 99-reversion.sql.
-- Los bloqueos siguen vigentes mientras no se ejecute 99.
-- ANTES: si se cambiaron los límites del bucket, reponerlos en el panel (ver «Límites del bucket» en README.md). La web
-- anterior sube fotos de hasta 2 MB: con 300 KB las rechazaría.

begin;
set local lock_timeout = '5s';
drop policy if exists comments_direct_read_own on public.comments;
drop policy if exists comments_direct_update_own on public.comments;
drop policy if exists reports_direct_read_closed on public.comment_reports;
drop policy if exists reports_direct_update_closed on public.comment_reports;
drop policy if exists staff_roles_read_own on public.staff_roles;
drop policy if exists avatars_server_only on storage.objects;
drop policy if exists avatars_immutable on storage.objects;
drop policy if exists avatars_no_listing on storage.objects;
commit;
