-- LAqP.website · Comunidad · 90 · Verificación posterior (SÓLO LECTURA)
-- Cada consulta indica el resultado esperado. 1 a 14, después de 01-08. La 15, después de 09-cierre.sql.
-- Ejecutar con el rol postgres: con el usuario de solo lectura, 2 y 3 dan 0 filas aunque haya permisos de más, y 11 falla.

-- 1. RLS activo en las tablas nuevas: 10 filas, todas true.
select relname, relrowsecurity from pg_class
where oid in ('public.user_blocks'::regclass, 'public.user_restrictions'::regclass, 'public.notifications'::regclass,
  'public.friendships'::regclass, 'public.comment_likes'::regclass, 'public.comment_mentions'::regclass, 'public.moderation_log'::regclass,
  'private.rate_counters'::regclass, 'private.community_state'::regclass, 'private.deleted_accounts'::regclass);

-- 2. Las tablas nuevas no se leen ni escriben directo desde el navegador: 0 filas.
select table_name, grantee, privilege_type from information_schema.role_table_grants
where table_schema in ('public', 'private') and grantee in ('PUBLIC', 'anon', 'authenticated')
  and table_name in ('user_blocks','user_restrictions','notifications','friendships','comment_likes','comment_mentions','moderation_log',
    'rate_counters','community_state','deleted_accounts');

-- 3. Nadie puede asignarse un rol, cambiar de autor un comentario ni alterar el contador de likes: 0 filas.
select table_name, null as column_name, grantee, privilege_type from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'staff_roles' and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role') and privilege_type <> 'SELECT'
union all
select table_name, column_name, grantee, privilege_type from information_schema.column_privileges
where table_schema = 'public' and grantee in ('PUBLIC', 'anon', 'authenticated') and privilege_type in ('INSERT', 'UPDATE')
  and ((table_name = 'comments' and column_name = 'like_count')
    or (table_name = 'comments' and column_name in ('user_id', 'reply_to_id', 'created_at') and privilege_type = 'UPDATE')
    or (table_name = 'account_settings' and column_name = 'username_changed_at') or table_name = 'staff_roles');

-- 4. Funciones privadas ejecutables con sesión. Exactamente 4: avatar_can_delete, hidden_authors, is_admin, is_staff
--    (las usan las políticas RLS). Con anon, ninguna.
select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'private' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
order by 1;

-- 5. Funciones que exigen sesión: 0 filas ejecutables por anon.
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
  and p.proname in ('friend_action','list_people','search_people','set_comment_like','unread_notifications','get_notifications',
    'mark_notifications_read','mod_set_comment','mod_dismiss_reports','mod_restrict_user','mod_list','get_activity_counts');

-- 6. Funciones sólo para el servidor: 0 filas ejecutables con o sin sesión.
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('avatar_change_gate','account_prepare_deletion','account_delete_request','account_pending_files','avatar_maintenance_inventory')
  and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));

-- 7. Toda función SECURITY DEFINER fija su search_path: 0 filas.
select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where p.prosecdef and n.nspname in ('public', 'private')
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');

-- 8. Nada se perdió: comparar con el bloque H de 00-inspeccion.sql.
select (select count(*) from public.profiles) as perfiles, (select count(*) from public.comments) as comentarios,
  (select count(*) from public.saved_items) as guardados, (select count(*) from public.ratings) as valoraciones,
  (select count(*) from public.profiles p where not exists (select 1 from public.account_settings s where s.user_id = p.id)) as sin_configuracion;

-- 9. El contador coincide con los likes reales: 0 filas.
select c.id from public.comments c
where c.like_count <> (select count(*) from public.comment_likes l where l.comment_id = c.id);

-- 10. Una sola cuenta oficial, y la base impide otra: administradores = 1, indice = true, guarda = true.
select (select count(*) from public.staff_roles where role = 'admin') as administradores,
  exists (select 1 from pg_indexes where indexname = 'staff_roles_single_admin') as indice,
  exists (select 1 from pg_trigger where tgname = 'staff_roles_guard') as guarda;

-- 11. Lectura pública: devuelve {"more": false, "items": [], "total": 0}.
select public.get_comments('player', 'no-existe');

-- 12. La reversión tiene de dónde restaurar: 3 funciones y 5 permisos. Figura además 1 rol
--     sólo si 07 cambió alguno: si la cuenta oficial ya era admin, no hay nada que anotar.
select kind, count(*) from private.community_state group by kind order by kind;

-- 13. Los bloqueos rigen también en la lectura directa: 1 fila, RESTRICTIVE.
select policyname, permissive, cmd from pg_policies where tablename = 'comments' and policyname = 'comments_hide_blocked';

-- 14. La lista de amigos es sólo propia: 1 fila, con los argumentos «p_list text, p_offset integer» (ninguno para otra persona).
select pg_get_function_identity_arguments(p.oid) as argumentos from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'list_people';

-- 15. Sólo después de 09: 8 filas, todas RESTRICTIVE; y, después de cambiarlo en el panel, el bucket con 307200 y {image/webp}.
select tablename, policyname, permissive, cmd from pg_policies
where policyname in ('comments_direct_read_own','comments_direct_update_own','reports_direct_read_closed',
  'reports_direct_update_closed','staff_roles_read_own','avatars_server_only','avatars_immutable','avatars_no_listing') order by 1, 2;
select id, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars';

-- 16. Fotos huérfanas (de cuentas que ya no existen, o que su dueño ya no usa) y bajas con archivos sin borrar: 0, 0 y 0.
--     No muestra a quién pertenecen. Si hay alguna, se borran con la API: eliminar_cuenta.py --pendientes o avatars.py --cleanup.
select count(*) filter (where u.id is null) as sin_cuenta,
  count(*) filter (where u.id is not null and not private.avatar_is_referenced(o.name)) as sin_uso,
  count(*) filter (where d.user_id is not null and u.id is null) as bajas_pendientes
from storage.objects o left join auth.users u on u.id::text = split_part(o.name, '/', 1)
left join private.deleted_accounts d on d.user_id::text = split_part(o.name, '/', 1)
where o.bucket_id = 'avatars';
