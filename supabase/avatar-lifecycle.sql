-- APLICADO en producción el 2026-12-24. No repetir después de comunidad/06-avatares.sql: repondría una función anterior.
-- Conserva políticas existentes; las nuevas restricciones se combinan con AND.
begin;

-- Lectura administrativa limitada a un booleano. Se necesita SECURITY DEFINER
-- para detectar referencias en filas privadas invisibles bajo RLS del usuario.
create or replace function private.avatar_is_referenced(object_name text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare t record; found_ref boolean;
begin
  for t in select n.nspname, c.relname from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p') and not c.relispartition
  loop
    execute format('select exists(select 1 from %I.%I r where strpos(to_jsonb(r)::text, $1)>0)',
      t.nspname, t.relname) into found_ref using object_name;
    if found_ref then return true; end if;
  end loop;
  return false;
end $$;
revoke all on function private.avatar_is_referenced(text) from public, anon, authenticated;

create or replace function private.avatar_can_delete(object_name text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or object_name !~ ('^' || uid::text || '/[A-Za-z0-9._-]+$') then return false; end if;
  -- Serialize deletion against profile writes, including other tabs/clients.
  perform 1 from public.profiles where id=uid for update;
  if not found then return false; end if;
  return not private.avatar_is_referenced(object_name);
end $$;
revoke all on function private.avatar_can_delete(text) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.avatar_can_delete(text) to authenticated;

drop policy if exists avatars_reference_guard on storage.objects;
create policy avatars_reference_guard on storage.objects as restrictive
for delete to authenticated
using (bucket_id <> 'avatars' or private.avatar_can_delete(name));

-- Las reglas que impiden sobrescribir y subir en forma directa están en comunidad/09-cierre.sql: la web publicada
-- antes de esa etapa guarda la foto siempre en <id>/avatar.webp y la reemplaza, así que las necesita abiertas.

-- A stale form must not resurrect a deleted image. Existing legacy references
-- remain compatible; only changed references need this additional check.
create or replace function private.avatar_profile_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare prefix constant text := 'https://npyvbqzgcdoujfxefsdr.supabase.co/storage/v1/object/public/avatars/';
begin
  new.avatar_url := nullif(btrim(new.avatar_url), ''); -- Este trigger corre antes que normalize_profile().
  if tg_op='UPDATE' and new.avatar_url is not distinct from old.avatar_url then return new; end if;
  if starts_with(new.avatar_url, prefix) and not exists (
    select 1 from storage.objects where bucket_id='avatars'
      and name=substr(new.avatar_url,length(prefix)+1)
      and starts_with(name,new.id::text || '/')
  ) then raise exception 'El avatar ya no está disponible.' using errcode='23514'; end if;
  return new;
end $$;
revoke all on function private.avatar_profile_guard() from public, anon, authenticated;
drop trigger if exists profiles_avatar_guard on public.profiles;
create trigger profiles_avatar_guard before insert or update of avatar_url on public.profiles
for each row execute function private.avatar_profile_guard();

-- Storage API deletes, including the service-role maintenance process, get the
-- same reference check. Never delete storage.objects directly to remove blobs.
create or replace function private.avatar_delete_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.bucket_id <> 'avatars' then return old; end if;
  perform 1 from public.profiles where id::text=split_part(old.name,'/',1) for update;
  if private.avatar_is_referenced(old.name) then
    raise exception 'El avatar sigue referenciado.' using errcode='23514';
  end if;
  return old;
end $$;
revoke all on function private.avatar_delete_guard() from public, anon, authenticated;
drop trigger if exists avatars_delete_guard on storage.objects;
create trigger avatars_delete_guard before delete on storage.objects
for each row execute function private.avatar_delete_guard();

create or replace function public.avatar_maintenance_inventory()
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object('captured_at',now(),
    'objects',coalesce((select jsonb_agg(jsonb_build_object('name',o.name,
      'metadata',o.metadata,'created_at',o.created_at,'updated_at',o.updated_at,
      'referenced',private.avatar_is_referenced(o.name)))
      from storage.objects o where o.bucket_id='avatars'),'[]'::jsonb),
    'profiles',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'avatar_url',p.avatar_url))
      from public.profiles p where p.avatar_url like '%/object/public/avatars/%'),'[]'::jsonb))
$$;
revoke all on function public.avatar_maintenance_inventory() from public, anon, authenticated;
grant execute on function public.avatar_maintenance_inventory() to service_role;

create or replace function public.avatar_cleanup_ready()
returns boolean language sql security invoker set search_path = '' as $$ select true $$;
revoke all on function public.avatar_cleanup_ready() from public, anon;
grant execute on function public.avatar_cleanup_ready() to authenticated;
commit;
