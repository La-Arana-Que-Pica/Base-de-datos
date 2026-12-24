-- LAqP.website · Comunidad · 09 · Cierre del acceso directo
-- ESTADO: PREPARADO, NO APLICADO. Ejecutar DESPUÉS de publicar la web nueva y la función «avatar», y de probarlas.
-- La web publicada hoy lee estas tablas en forma directa y sube la foto sin pasar por el servidor: si se ejecuta antes,
-- dejaría de mostrar comentarios. Se deshace con 98-reabrir.sql, sin perder datos.
--
-- Todas las políticas son RESTRICTIVAS: se suman con AND a las existentes, sin borrarlas ni reemplazarlas.
-- Las funciones de la web (get_comments, mod_list…) no dependen de estas políticas y siguen igual.

begin;
set local lock_timeout = '5s';

-- 1. Comentarios: en forma directa, cada cuenta alcanza sólo los suyos (los necesita para publicar, editar y borrar).
--    Sin esto, una consulta por user_id mostraría el historial de quien eligió ocultarlo, y el autor de lo eliminado.
drop policy if exists comments_direct_read_own on public.comments;
create policy comments_direct_read_own on public.comments as restrictive
for select to anon, authenticated using (user_id = (select auth.uid()));
drop policy if exists comments_direct_update_own on public.comments;
create policy comments_direct_update_own on public.comments as restrictive
for update to authenticated using (user_id = (select auth.uid()));

-- 2. Reportes: se crean desde la web, pero se leen y resuelven sólo con las funciones de moderación, que registran.
drop policy if exists reports_direct_read_closed on public.comment_reports;
create policy reports_direct_read_closed on public.comment_reports as restrictive
for select to authenticated using (false);
drop policy if exists reports_direct_update_closed on public.comment_reports;
create policy reports_direct_update_closed on public.comment_reports as restrictive
for update to authenticated using (false);

-- 3. Roles: cada cuenta consulta sólo el suyo. La insignia pública la entregan las funciones.
drop policy if exists staff_roles_read_own on public.staff_roles;
create policy staff_roles_read_own on public.staff_roles as restrictive
for select to anon, authenticated using (user_id = (select auth.uid()));

-- 4. Avatares: sólo guarda archivos la función de servidor, que comprueba formato y dimensiones reales.
--    Las fotos se siguen viendo por su dirección pública; lo que se cierra es listar los archivos de todas las cuentas.
drop policy if exists avatars_server_only on storage.objects;
create policy avatars_server_only on storage.objects as restrictive
for insert to anon, authenticated with check (bucket_id <> 'avatars');
-- Una dirección publicada nunca cambia de contenido: cada foto nueva tiene su propio nombre.
drop policy if exists avatars_immutable on storage.objects;
create policy avatars_immutable on storage.objects as restrictive
for update to authenticated using (bucket_id <> 'avatars') with check (bucket_id <> 'avatars');
drop policy if exists avatars_no_listing on storage.objects;
create policy avatars_no_listing on storage.objects as restrictive
for select to anon, authenticated using (bucket_id <> 'avatars' or split_part(name, '/', 1) = (select auth.uid())::text);
-- Los límites del bucket (300 KB, sólo WebP) son una segunda barrera y se cambian desde el panel de Supabase, no por SQL:
-- ver «Límites del bucket» en README.md.

commit;
