-- LAqP.website · Comunidad · 00 · Inspección previa (SÓLO LECTURA)
-- Ejecutar cada bloque por separado y revisar el resultado antes de aplicar 01.

-- A. Versión. Se necesita PostgreSQL 14 o superior.
select version();

-- B. Tablas, columnas y tipos existentes. Tienen que estar profiles, account_settings, staff_roles,
--    comments, comment_reports, saved_items, saved_lineups y ratings.
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('profiles','account_settings','staff_roles','comments','comment_reports','saved_items','saved_lineups','ratings')
order by table_name, ordinal_position;

-- C. Objetos nuevos que no deberían existir todavía. Resultado esperado: 0 filas.
select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in
  ('user_blocks','user_restrictions','notifications','friendships','comment_likes','comment_mentions','moderation_log');

-- D. RLS activo en todas las tablas públicas. Esperado: ninguna fila con rowsecurity = false entre las de B.
select tablename, rowsecurity from pg_tables where schemaname = 'public' order by tablename;

-- E. Políticas y triggers actuales (comparar con supabase/schema.sql).
select tablename, policyname, cmd, roles, qual, with_check from pg_policies
where schemaname in ('public', 'storage') order by tablename, policyname;
select event_object_table, trigger_name, action_timing, event_manipulation from information_schema.triggers
where trigger_schema in ('public', 'auth', 'storage') order by 1, 2;

-- F. Funciones privadas: 04 reemplaza validate_comment_insert y validate_comment_update; 06, avatar_is_referenced.
--    01 guarda una copia dentro de la base para la reversión. Conservar igual este resultado como segundo respaldo.
select p.proname, pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'private' order by p.proname;

-- G. Extensiones (citext y pg_trgm tienen que quedar en el esquema extensions).
select e.extname, n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace order by 1;

-- H. Volumen, para estimar tiempos.
select (select count(*) from public.profiles) as perfiles, (select count(*) from public.comments) as comentarios,
  (select count(*) from public.saved_items) as guardados, (select count(*) from public.ratings) as valoraciones,
  pg_size_pretty(pg_database_size(current_database())) as base;

-- I. Cuenta oficial: reemplazar CORREO sólo en el editor, nunca en un archivo.
-- select u.id, p.username, p.display_name, r.role from auth.users u
-- left join public.profiles p on p.id = u.id left join public.staff_roles r on r.user_id = u.id
-- where u.email = 'CORREO';

-- J. Roles actuales. Sólo tendrían que figurar cuentas conocidas. Si hay más de una con «admin», 07 se detiene
--    sin cambiar nada: hay que decidir antes cuál queda.
select r.user_id, r.role, p.username from public.staff_roles r left join public.profiles p on p.id = r.user_id;

-- K. Nombres que se parecen al oficial (01 no los cambia; conviene conocerlos).
select id, username, display_name from public.profiles
where regexp_replace(lower(username::text), '[._]', '', 'g') ~ '^(laqp|admin|moderador|moderator|soporte|support)';

-- L. Permisos vigentes sobre las tablas que toca la etapa (01 los guarda para la reversión).
select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type) as permisos
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated', 'service_role')
  and table_name in ('profiles','account_settings','comments','comment_reports','staff_roles')
group by 1, 2 order by 1, 2;

-- M. Claves y restricciones de comments. Tienen que figurar comments_parent_id_fkey (RESTRICT) y comments_user_id_fkey (CASCADE).
select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.comments'::regclass order by 1;

-- N. ¿Está aplicado avatar-lifecycle.sql? 06 lo necesita. Esperado: las tres columnas con valor.
select to_regprocedure('private.avatar_can_delete(text)') as guarda, to_regprocedure('private.avatar_is_referenced(text)') as referencia,
  (select tgname from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'avatars_delete_guard') as trigger_borrado;
--    Esperado: 0 filas. Si aparecen, hay aplicada una versión anterior de ese archivo (ver «Riesgos» en README.md).
select policyname from pg_policies where schemaname = 'storage' and policyname in ('avatars_immutable', 'avatars_webp_only');

-- O. Bucket de avatares y archivos por formato, para estimar cuánto falta optimizar.
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars';
select metadata ->> 'mimetype' as formato, count(*) as archivos, pg_size_pretty(sum((metadata ->> 'size')::bigint)) as peso
from storage.objects where bucket_id = 'avatars' group by 1 order by 1;

-- P. Cuentas con archivos propios en Storage.
select count(distinct split_part(name, '/', 1)) as cuentas from storage.objects where bucket_id = 'avatars';

-- Q. Datos de otras funciones (por ejemplo, LAqP Draft) que impedirían eliminar una cuenta, o que quedarían sin dueño.
--    Esperado: 0 filas con RESTRICT o NO ACTION («r» o «a»), salvo comments_parent_id_fkey, que no figura acá.
select conrelid::regclass as tabla, conname, confdeltype from pg_constraint
where contype = 'f' and confrelid in ('auth.users'::regclass, 'public.profiles'::regclass) and confdeltype in ('r', 'a')
  and connamespace::regnamespace::text not in ('auth', 'storage');
--    Columnas con el ID de una persona y sin clave: la baja no las alcanza. Esperado: ninguna de tablas del sitio.
select c.table_schema, c.table_name, c.column_name from information_schema.columns c
join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
where c.table_schema not in ('auth', 'storage', 'pg_catalog', 'information_schema', 'realtime', 'vault', 'extensions')
  and c.data_type = 'uuid' and c.column_name ~ '(user|owner|author|actor|profile)'
  and not exists (select 1 from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
    where k.contype = 'f' and k.conrelid = format('%I.%I', c.table_schema, c.table_name)::regclass and a.attname = c.column_name);

-- R. ¿Storage impide eliminar una cuenta que tiene fotos? Esperado: clave_antigua = false (comprobado el 2026-12-24). Si
--    fuera true, no desplegar account-delete: la baja fallaría, sin borrar nada, para quien tenga foto propia.
select exists (select 1 from pg_constraint where conrelid = 'storage.objects'::regclass and conname = 'objects_owner_fkey') as clave_antigua;

-- S. Fuera de SQL: en Project Settings > Data API, «Exposed schemas» NO debe incluir private.
--    En Authentication > Providers > Email conviene tener activado «Secure password change»: sin eso, quien encuentre una
--    sesión abierta puede cambiar la contraseña sin saber la anterior.
