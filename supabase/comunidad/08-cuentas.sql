-- LAqP.website · Comunidad · 08 · Eliminación de cuentas y topes de almacenamiento
-- ESTADO: APLICADO en producción el 2026-12-24. Requiere 01 a 05.
-- Afecta: public.comments.user_id pasa a admitir nulo («Comentario eliminado» sin autor).
-- Crea: private.deleted_accounts y triggers en profiles, saved_items, saved_lineups y ratings. No borra ni cambia filas.

begin;
set local lock_timeout = '5s';

-- 1. Eliminar una cuenta ------------------------------------------------------------------------------------------
-- Dos tiempos, para que nunca quede a medias:
--   A. Supabase Auth borra la cuenta y, en esa misma transacción, la base borra todo lo demás. Si algo falla, PostgreSQL
--      deshace todo: la cuenta sigue entera, con su foto y sus datos, y se puede volver a intentar.
--   B. Los archivos no participan de una transacción. Por eso se borran después, y la transacción A deja anotada la cuenta
--      en private.deleted_accounts: mientras quede un archivo suyo, cada baja o cambio de foto posterior reintenta borrarlo.
create table if not exists private.deleted_accounts (
  user_id uuid primary key, -- Sólo el ID, que ya no lleva a ninguna persona. Sin clave foránea: la cuenta no existe más.
  deleted_at timestamptz not null default now()
);
alter table private.deleted_accounts enable row level security;
revoke all on private.deleted_accounts from public, anon, authenticated;

-- Antes, comments_parent_id_fkey (ON DELETE RESTRICT) lo impedía si alguien había respondido.
-- Se conserva esa clave: protege los hilos. Lo que cambia es que los comentarios se resuelven antes de borrar el perfil:
--   · los que tienen respuestas de otras personas quedan como «Comentario eliminado», sin texto ni autor;
--   · el resto se borra. Lo que escribieron los demás no se toca.
alter table public.comments alter column user_id drop not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.comments'::regclass and conname = 'comments_author_required') then
    -- Sin autor sólo puede quedar un comentario eliminado.
    alter table public.comments add constraint comments_author_required check (user_id is not null or status = 'deleted') not valid;
    alter table public.comments validate constraint comments_author_required;
  end if;
end;
$$;

create or replace function private.release_account()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  related uuid[];
begin
  insert into private.deleted_accounts (user_id) values (old.id) on conflict (user_id) do update set deleted_at = now();
  -- Espera las respuestas que se estén publicando en este instante e impide otras nuevas.
  perform 1 from public.comments c where c.user_id = old.id order by c.id for update;

  -- El registro de moderación guarda el texto moderado: es un dato personal y se vacía. La acción queda registrada.
  update public.moderation_log l set note = ''
  where l.note <> '' and (l.target_user_id = old.id or l.comment_id in (select c.id from public.comments c where c.user_id = old.id));
  delete from public.comment_reports r using public.comments c where c.id = r.comment_id and c.user_id = old.id;

  -- Hilos ajenos en los que participó, para limpiar después los que queden vacíos.
  select coalesce(array_agg(distinct x.id), '{}') into related from (
    select c.parent_id as id from public.comments c where c.user_id = old.id and c.parent_id is not null
    union select c.reply_to_id from public.comments c where c.user_id = old.id and c.reply_to_id is not null) x;

  update public.comments c set user_id = null, status = 'deleted', content = ''
  where c.user_id = old.id and exists (
    select 1 from public.comments r where (r.parent_id = c.id or r.reply_to_id = c.id) and r.user_id is distinct from old.id);
  delete from public.comments c where c.user_id = old.id and c.parent_id is not null;
  delete from public.comments c where c.user_id = old.id;

  -- «Comentario eliminado» de otras cuentas ya borradas que se quedó sin conversación.
  delete from public.comments c where c.id = any (related) and c.user_id is null and c.parent_id is not null
    and not exists (select 1 from public.comments r where r.reply_to_id = c.id);
  delete from public.comments c where c.user_id is null and c.parent_id is null
    and (c.id = any (related) or c.id in (select t.parent_id from public.comments t where t.id = any (related)))
    and not exists (select 1 from public.comments r where r.parent_id = c.id);
  return old;
  -- El resto (amistades, bloqueos, likes, menciones, avisos, favoritos, alineaciones, valoraciones, ajustes,
  -- reportes hechos, restricciones y contadores) se borra por sus claves ON DELETE CASCADE.
end;
$$;
revoke all on function private.release_account() from public, anon, authenticated;
drop trigger if exists profiles_release_account on public.profiles;
create trigger profiles_release_account before delete on public.profiles
for each row execute function private.release_account();

-- Resumen previo de las dos vías de baja (la voluntaria y eliminar_cuenta.py). Sólo lee: los registros de Storage no se
-- modifican por SQL. Cada foto sigue en su lugar y visible hasta que la cuenta deja de existir.
create or replace function public.account_prepare_deletion(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.role_of(p_user) = 'admin' then raise exception 'official_admin_protected' using errcode = '42501'; end if;
  return jsonb_build_object(
    'exists', exists (select 1 from auth.users u where u.id = p_user),
    'files', coalesce((select jsonb_agg(o.name order by o.name) from storage.objects o
      where o.bucket_id = 'avatars' and starts_with(o.name, p_user::text || '/')), '[]'::jsonb),
    'comments', (select count(*) from public.comments c where c.user_id = p_user),
    'kept_as_deleted', (select count(*) from public.comments c where c.user_id = p_user and exists (
      select 1 from public.comments r where (r.parent_id = c.id or r.reply_to_id = c.id) and r.user_id is distinct from p_user)));
end;
$$;
revoke all on function public.account_prepare_deletion(uuid) from public, anon, authenticated;
grant execute on function public.account_prepare_deletion(uuid) to service_role;

-- Archivos que quedaron de cuentas ya eliminadas; con p_user, sólo los de ésa. Los borra la función de servidor con la API
-- de Storage. La anotación se retira al día siguiente de no quedar ninguno: para entonces venció todo permiso anterior.
create or replace function public.account_pending_files(p_user uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  delete from private.deleted_accounts d where d.deleted_at < now() - interval '1 day'
    and not exists (select 1 from storage.objects o where o.bucket_id = 'avatars' and starts_with(o.name, d.user_id::text || '/'));
  return coalesce((select jsonb_agg(x.name) from (
    select o.name from private.deleted_accounts d
    join storage.objects o on o.bucket_id = 'avatars' and starts_with(o.name, d.user_id::text || '/')
    where (p_user is null or d.user_id = p_user) and not exists (select 1 from auth.users u where u.id = d.user_id)
    order by o.name limit 100) x), '[]'::jsonb);
end;
$$;
revoke all on function public.account_pending_files(uuid) from public, anon, authenticated;
grant execute on function public.account_pending_files(uuid) to service_role;

-- Baja voluntaria: la pide supabase/functions/account-delete después de comprobar la sesión y la identidad.
-- Los rechazos se devuelven como dato, sin excepción, para que el intento cuente en el límite.
create or replace function public.account_delete_request(p_user uuid, p_username text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  -- La fila bloqueada pone en orden dos pedidos simultáneos. Si la cuenta ya no está, no hay nada más que comprobar.
  perform 1 from public.profiles p where p.id = p_user for update;
  if not found then return public.account_prepare_deletion(p_user); end if;
  if private.role_of(p_user) = 'admin' then return jsonb_build_object('error', 'official_admin_protected'); end if;
  if not private.rate_take(p_user, 'account_delete', 10, interval '1 hour') then return jsonb_build_object('error', 'rate_limited'); end if;
  if not exists (select 1 from public.profiles p where p.id = p_user and lower(p.username::text) = lower(btrim(p_username))) then
    return jsonb_build_object('error', 'confirmation_mismatch');
  end if;
  return public.account_prepare_deletion(p_user);
end;
$$;
revoke all on function public.account_delete_request(uuid, text) from public, anon, authenticated;
grant execute on function public.account_delete_request(uuid, text) to service_role;

-- 2. Topes por cuenta ---------------------------------------------------------------------------------------------
-- Hasta ahora una cuenta podía llenar la base con alineaciones o favoritos inventados. Los valores quedan muy por
-- encima del uso real y sólo se comprueban al guardar: nadie pierde lo que ya tiene.
create or replace function private.limit_saved()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  total bigint;
  bytes bigint;
begin
  if (select auth.uid()) is null then return new; end if;
  -- Dos guardados simultáneos de la misma cuenta se atienden de a uno: así el tope es exacto.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || tg_table_name, 2));
  if tg_table_name = 'saved_lineups' then
    select count(*), coalesce(sum(pg_column_size(l.data)), 0) into total, bytes
    from public.saved_lineups l where l.user_id = new.user_id and l.id <> new.id;
    -- 100 alineaciones, 2 MB cada una y 20 MB en total (las fotos propias viajan dentro).
    if (tg_op = 'INSERT' and total >= 100) or octet_length(new.data::text) > 2097152 or bytes + pg_column_size(new.data) > 20971520 then
      raise exception 'storage_limit' using errcode = 'P0001';
    end if;
  elsif tg_table_name = 'saved_items' then
    if (select count(*) from public.saved_items i where i.user_id = new.user_id) >= 5000 then
      raise exception 'storage_limit' using errcode = 'P0001';
    end if;
  elsif (select count(*) from public.ratings r where r.user_id = new.user_id) >= 2000 then
    raise exception 'storage_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.limit_saved() from public, anon, authenticated;
drop trigger if exists saved_lineups_limit on public.saved_lineups;
create trigger saved_lineups_limit before insert or update of data on public.saved_lineups
for each row execute function private.limit_saved();
drop trigger if exists saved_items_limit on public.saved_items;
create trigger saved_items_limit before insert on public.saved_items
for each row execute function private.limit_saved();
drop trigger if exists ratings_limit on public.ratings;
create trigger ratings_limit before insert on public.ratings
for each row execute function private.limit_saved();

commit;
