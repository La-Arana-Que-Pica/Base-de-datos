-- LAqP.website · Comunidad · 07 · Cuenta oficial (única)
-- ESTADO: APLICADO en producción el 2026-12-24. Requiere 01 a 05. Se ejecuta a mano.
-- Garantiza una sola cuenta con rol «admin», ligada al ID interno e inmutable de Supabase Auth.
--
-- 1. Buscar el ID con el bloque I de 00-inspeccion.sql.
-- 2. Pegarlo al final de este archivo SÓLO en el editor de Supabase. No guardar en Git el ID ni el correo.
-- 3. Si ya hubiera otra cuenta administradora, se detiene sin cambiar nada y dice qué hacer.

begin;
set local lock_timeout = '5s';

-- Única forma de otorgar el rol. Sólo puede llamarla quien administra la base: no tiene permiso para la API,
-- ni con sesión ni con la clave de servicio.
--   p_user           cuenta que queda como administradora.
--   p_replace        ID de la administradora actual, sólo si hay que reemplazarla. Tiene que coincidir.
--   p_replace_role   qué rol conserva la reemplazada: 'moderator' o nulo (ninguno).
create or replace function private.assign_official_admin(p_user uuid, p_replace uuid default null, p_replace_role text default null)
returns table (id uuid, username text, previous_role text, role text)
language plpgsql security definer set search_path = '' as $$
declare
  others uuid[];
  before_role text;
begin
  if (select auth.uid()) is not null then raise exception 'staff_only' using errcode = '42501'; end if;
  -- Dos asignaciones simultáneas se atienden de a una.
  lock table public.staff_roles in share row exclusive mode;
  if not exists (select 1 from public.profiles p join auth.users u on u.id = p.id where p.id = p_user) then
    raise exception 'Ese ID no corresponde a una cuenta con perfil.';
  end if;
  if p_replace_role is not null and p_replace_role <> 'moderator' then
    raise exception 'La cuenta reemplazada sólo puede quedar como moderator o sin rol.';
  end if;
  select coalesce(array_agg(r.user_id order by r.user_id), '{}') into others
  from public.staff_roles r where r.role = 'admin' and r.user_id <> p_user;
  if cardinality(others) > 0 and others is distinct from array[p_replace] then
    raise exception 'Ya hay % cuenta(s) con rol admin distintas de la indicada. No se cambió nada.', cardinality(others)
      using detail = 'IDs: ' || array_to_string(others, ', '),
            hint = 'Si es correcto reemplazarla, pasá su ID como segundo argumento. Si hay más de una, resolvé antes las que sobran.';
  end if;

  select r.role into before_role from public.staff_roles r where r.user_id = p_user;
  perform set_config('laqp.admin_change', 'on', true);
  if cardinality(others) > 0 then
    perform private.remember('role', p_replace::text, 'admin');
    if p_replace_role is null then delete from public.staff_roles r where r.user_id = p_replace;
    else update public.staff_roles r set role = p_replace_role where r.user_id = p_replace; end if;
    insert into public.moderation_log (action, target_user_id, note) values ('admin_replaced', p_replace, coalesce(p_replace_role, ''));
  end if;
  if before_role is distinct from 'admin' then
    perform private.remember('role', p_user::text, coalesce(before_role, ''));
    insert into public.staff_roles as r (user_id, role) values (p_user, 'admin')
    on conflict (user_id) do update set role = excluded.role;
    insert into public.moderation_log (action, target_user_id, note) values ('admin_assigned', p_user, coalesce(before_role, ''));
  end if;
  perform set_config('laqp.admin_change', 'off', true);
  return query select p.id, p.username::text, before_role, r.role
    from public.staff_roles r join public.profiles p on p.id = r.user_id where r.role = 'admin';
end;
$$;
revoke all on function private.assign_official_admin(uuid, uuid, text) from public, anon, authenticated;

-- La fila administradora no se crea, cambia ni borra por otro camino (tampoco al eliminar la cuenta por error).
-- Los moderadores se siguen dando de alta y de baja desde el SQL Editor.
create or replace function private.guard_staff_roles()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null then raise exception 'staff_only' using errcode = '42501'; end if;
  if coalesce(current_setting('laqp.admin_change', true), '') <> 'on'
     and 'admin' in (case when tg_op <> 'INSERT' then old.role end, case when tg_op <> 'DELETE' then new.role end) then
    raise exception 'official_admin_protected' using errcode = '42501',
      hint = 'La cuenta oficial sólo cambia con private.assign_official_admin().';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function private.guard_staff_roles() from public, anon, authenticated;
drop trigger if exists staff_roles_guard on public.staff_roles;
create trigger staff_roles_guard before insert or update or delete on public.staff_roles
for each row execute function private.guard_staff_roles();

-- PEGAR ACÁ EL ID. Sin reemplazarlo, falla y no queda aplicado nada. Tiene que devolver UNA fila: la cuenta oficial.
select * from private.assign_official_admin('PEGAR_ACA_EL_ID');

-- La base impide que haya dos, aunque alguien escriba la tabla a mano.
create unique index if not exists staff_roles_single_admin on public.staff_roles (role) where role = 'admin';

commit;
