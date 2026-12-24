-- LAqP.website · Comunidad · 06 · Avatares: referencias y límite de cambios
-- ESTADO: APLICADO en producción el 2026-12-24. Requiere 01-base.sql y supabase/avatar-lifecycle.sql (aplicarlo antes).
-- Afecta: private.avatar_is_referenced(). Los límites del bucket se cambian en el panel después de 09-cierre.sql, para
-- no cortar la subida de fotos de la web publicada hoy.
-- PostgreSQL no puede leer el contenido de un archivo de Storage: las dimensiones y el formato real los comprueba la
-- función de servidor supabase/functions/avatar. 09-cierre.sql la convierte en la única puerta de entrada.
-- No borra, convierte ni reemplaza ninguna imagen: eso lo hace el procedimiento de mantenimiento
-- Herramientas/Mantenimiento/avatars.py, que primero hace inventario y simulación.

begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regprocedure('private.avatar_can_delete(text)') is null then
    raise exception 'Falta aplicar supabase/avatar-lifecycle.sql antes de este archivo.';
  end if;
end;
$$;

select private.remember_function('private.avatar_is_referenced(text)');

-- La versión anterior recorría TODAS las tablas públicas en cada borrado; con comentarios, likes y
-- avisos sería cada vez más lenta. Un archivo sólo puede usarlo su dueño (el nombre empieza con su ID).
create or replace function private.avatar_is_referenced(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  owner uuid;
begin
  if object_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]+$' then
    return true; -- Nombre inesperado: ante la duda, se conserva.
  end if;
  owner := split_part(object_name, '/', 1)::uuid;
  return exists (select 1 from public.profiles p where p.id = owner and strpos(coalesce(p.avatar_url, ''), object_name) > 0)
      or exists (select 1 from public.saved_lineups l where l.user_id = owner and strpos(l.data::text, object_name) > 0);
end;
$$;
revoke all on function private.avatar_is_referenced(text) from public, anon, authenticated;

-- Permiso para cambiar la foto: hasta 10 por hora. Devuelve la foto actual o nulo si pasó el límite.
-- Sólo la llama la función de servidor, que ya comprobó la sesión.
create or replace function public.avatar_change_gate(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.rate_take(p_user, 'avatar', 10, interval '1 hour') then return null; end if;
  return (select jsonb_build_object('avatar_url', p.avatar_url) from public.profiles p where p.id = p_user);
end;
$$;
revoke all on function public.avatar_change_gate(uuid) from public, anon, authenticated;
grant execute on function public.avatar_change_gate(uuid) to service_role;

commit;
