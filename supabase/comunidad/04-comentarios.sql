-- LAqP.website · Comunidad · 04 · Comentarios: likes, orden, menciones y respuestas
-- ESTADO: APLICADO en producción el 2026-12-24. Requiere 01, 02 y 03.
-- Afecta: public.comments (+2 columnas; reemplaza sus dos triggers de validación).
-- Crea: public.comment_likes, public.comment_mentions y funciones de lectura.
-- Agrega una política RLS restrictiva: el bloqueo también rige al consultar la tabla sin pasar por la web.
-- No cambia ningún comentario existente. La web publicada hoy sigue funcionando con estos cambios.

begin;
set local lock_timeout = '5s';

select private.remember_function(f) from unnest(array['private.validate_comment_insert()', 'private.validate_comment_update()']) f;

alter table public.comments
  add column if not exists like_count integer not null default 0,
  -- A qué respuesta concreta se contesta. El hilo sigue teniendo un solo nivel (parent_id).
  add column if not exists reply_to_id uuid references public.comments(id) on delete set null;

create index if not exists comments_page_likes_idx
  on public.comments (page_type, page_id, like_count desc, created_at desc) where parent_id is null;
create index if not exists comments_reply_to_idx
  on public.comments (reply_to_id) where reply_to_id is not null;

grant insert (reply_to_id) on public.comments to authenticated;
-- like_count no se puede escribir desde el navegador: no tiene permiso de insert ni de update.

-- Bloqueos en la lectura directa (API REST o GraphQL). Es RESTRICTIVA: se suma con AND a las políticas que ya
-- existen, sin reemplazarlas, así que ninguna otra puede volver a abrir lo que ésta cierra.
-- El equipo de moderación conserva la lectura completa.
drop policy if exists comments_hide_blocked on public.comments;
create policy comments_hide_blocked on public.comments as restrictive
for select to authenticated
using (
  user_id is null
  or user_id <> all ((select private.hidden_authors())::uuid[])
  or (select private.is_staff())
);

create table if not exists public.comment_likes (
  comment_id uuid not null references public.comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index if not exists comment_likes_user_idx on public.comment_likes (user_id);
alter table public.comment_likes enable row level security;
revoke all on public.comment_likes from public, anon, authenticated;

-- handle: lo que quedó escrito. El vínculo es user_id, aunque la persona cambie de nombre.
create table if not exists public.comment_mentions (
  comment_id uuid not null references public.comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  handle text not null,
  primary key (comment_id, user_id),
  constraint comment_mentions_handle_length check (char_length(handle) between 3 and 24)
);
create index if not exists comment_mentions_user_idx on public.comment_mentions (user_id);
alter table public.comment_mentions enable row level security;
revoke all on public.comment_mentions from public, anon, authenticated;

-- El contador lo mantiene la base.
create or replace function private.count_comment_like()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.comments c
  set like_count = greatest(0, c.like_count + case tg_op when 'INSERT' then 1 else -1 end)
  where c.id = case tg_op when 'INSERT' then new.comment_id else old.comment_id end;
  return null;
end;
$$;
drop trigger if exists comment_likes_count on public.comment_likes;
create trigger comment_likes_count
after insert or delete on public.comment_likes
for each row execute function private.count_comment_like();

-- Un like por cuenta: la clave primaria impide duplicarlo aunque se repita la llamada.
create or replace function public.set_comment_like(p_comment uuid, p_liked boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_participant();
  target public.comments%rowtype;
begin
  select * into target from public.comments c where c.id = p_comment;
  if target.id is null or target.status <> 'visible' then
    raise exception 'comment_unavailable' using errcode = 'P0002';
  end if;
  perform private.rate_limit('like', 60, interval '1 minute');
  if p_liked then
    if private.is_blocked(me, target.user_id) then
      raise exception 'relation_unavailable' using errcode = '42501';
    end if;
    insert into public.comment_likes (comment_id, user_id) values (p_comment, me) on conflict do nothing;
  else
    delete from public.comment_likes l where l.comment_id = p_comment and l.user_id = me;
  end if;
  return (select jsonb_build_object('liked', p_liked, 'like_count', c.like_count)
          from public.comments c where c.id = p_comment);
end;
$$;

-- Validación al publicar: la de siempre, más restricciones, bloqueos y respuesta a una respuesta.
create or replace function private.validate_comment_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  parent_row public.comments%rowtype;
  target_row public.comments%rowtype;
begin
  new.content := btrim(regexp_replace(coalesce(new.content, ''), '[[:space:]]+', ' ', 'g'));
  new.page_id := btrim(new.page_id);
  new.user_id := (select auth.uid());
  new.status := 'visible';
  new.like_count := 0;
  new.created_at := now();
  new.updated_at := new.created_at;

  if new.user_id is null then
    raise exception 'Debés iniciar sesión para comentar.' using errcode = '42501';
  end if;
  perform private.require_participant();
  if char_length(new.content) < 1 or char_length(new.content) > 1000 then
    raise exception 'El comentario debe tener entre 1 y 1000 caracteres.' using errcode = '22001';
  end if;
  -- Dos publicaciones simultáneas de la misma cuenta se atienden de a una.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 1));
  if exists (select 1 from public.comments c
             where c.user_id = new.user_id and c.created_at > now() - interval '10 seconds') then
    raise exception 'Estás comentando demasiado rápido.' using errcode = 'P0001';
  end if;
  perform private.rate_limit('comment', 60, interval '1 hour');

  if new.reply_to_id is not null then
    select * into target_row from public.comments where id = new.reply_to_id;
    if not found or target_row.status <> 'visible' or target_row.id = new.parent_id
       or target_row.parent_id is distinct from new.parent_id then
      new.reply_to_id := null; -- La referencia es sólo informativa.
    elsif private.is_blocked(new.user_id, target_row.user_id) then
      raise exception 'relation_unavailable' using errcode = '42501';
    end if;
  end if;

  if new.parent_id is not null then
    select * into parent_row from public.comments where id = new.parent_id;
    if not found or parent_row.parent_id is not null or parent_row.status <> 'visible' then
      raise exception 'La respuesta debe apuntar a un comentario principal visible.' using errcode = '23514';
    end if;
    if parent_row.page_type <> new.page_type or parent_row.page_id <> new.page_id then
      raise exception 'La respuesta debe pertenecer a la misma página.' using errcode = '23514';
    end if;
    if private.is_blocked(new.user_id, parent_row.user_id) then
      raise exception 'relation_unavailable' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.validate_comment_update()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  staff boolean := private.is_staff();
begin
  -- Cuenta eliminada (08-cuentas.sql): queda «Comentario eliminado» sin autor para no romper el hilo.
  -- El navegador no tiene permiso para escribir user_id.
  if old.user_id is not null and new.user_id is null then
    new := old;
    new.user_id := null;
    new.status := 'deleted';
    new.content := '';
    return new;
  end if;
  new.user_id := old.user_id;
  new.page_type := old.page_type;
  new.page_id := old.page_id;
  new.parent_id := old.parent_id;
  new.created_at := old.created_at;

  -- Cambio del contador de likes o de una referencia borrada: no es una edición.
  -- El navegador no tiene permiso sobre estas columnas.
  if new.content is not distinct from old.content and new.status = old.status
     and (new.like_count <> old.like_count or new.reply_to_id is distinct from old.reply_to_id) then
    return new;
  end if;
  new.like_count := old.like_count;
  new.reply_to_id := old.reply_to_id;

  if old.status = 'deleted' and new.status <> 'deleted' then
    raise exception 'Un comentario eliminado no puede restaurarse.' using errcode = '42501';
  end if;

  -- SQL Editor/administración directa no lleva un JWT de usuario.
  if actor is null then
    new.updated_at := now();
    if new.status = 'deleted' then new.content := ''; end if;
    return new;
  end if;

  if actor <> old.user_id then
    if not staff then
      raise exception 'No podés modificar comentarios ajenos.' using errcode = '42501';
    end if;
    -- Un moderador no puede actuar sobre la administración.
    if private.role_of(old.user_id) = 'admin' and not private.is_admin() then
      raise exception 'No podés moderar a la administración.' using errcode = '42501';
    end if;
    if new.content is distinct from old.content then
      raise exception 'Moderación puede cambiar el estado, no el contenido.' using errcode = '42501';
    end if;
  elsif not private.is_admin() then -- También para quien modera: nadie deshace por su cuenta lo que le moderaron.
    if old.status <> 'visible' then
      raise exception 'No podés restaurar un comentario eliminado u oculto.' using errcode = '42501';
    end if;
    if new.status not in ('visible', 'deleted') then
      raise exception 'Estado de comentario no permitido.' using errcode = '42501';
    end if;
    -- Con una restricción vigente se puede borrar lo propio, pero no editarlo.
    if new.status = 'visible' then
      perform private.require_participant();
      if new.content is distinct from old.content then perform private.rate_limit('edit', 60, interval '1 hour'); end if;
    end if;
  end if;

  if new.status = 'deleted' then
    new.content := '';
  else
    new.content := btrim(regexp_replace(coalesce(new.content, ''), '[[:space:]]+', ' ', 'g'));
    if char_length(new.content) < 1 or char_length(new.content) > 1000 then
      raise exception 'El comentario debe tener entre 1 y 1000 caracteres.' using errcode = '22001';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Menciones y avisos: la base lee el texto guardado; el navegador no decide a quién se avisa.
create or replace function private.process_comment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  word text;
  found_id uuid;
  keep uuid[] := '{}';
begin
  if new.status = 'visible' and (tg_op = 'INSERT' or new.content is distinct from old.content) then
    for word in
      select distinct lower(m[1]) from regexp_matches(new.content, '(?:^|[^A-Za-z0-9._@])@([A-Za-z0-9._]{3,24})', 'g') m limit 20
    loop
      -- «@pepe.» al final de una frase es @pepe, salvo que exista ese usuario con punto.
      select p.id into found_id from public.profiles p
      where p.username operator(extensions.=) word::extensions.citext;
      if found_id is null and right(word, 1) = '.' then
        word := rtrim(word, '.');
        select p.id into found_id from public.profiles p
        where p.username operator(extensions.=) word::extensions.citext;
      end if;
      continue when found_id is null or found_id = new.user_id or found_id = any (keep) or private.is_blocked(new.user_id, found_id);
      exit when cardinality(keep) >= 5;
      keep := keep || found_id;
      -- Avisa sólo la primera vez y hasta 60 menciones por día; pasado el límite, el comentario se publica sin avisar.
      if not exists (select 1 from public.comment_mentions m where m.comment_id = new.id and m.user_id = found_id)
         and private.rate_take(new.user_id, 'mention', 60, interval '1 day') then
        perform private.notify(found_id, new.user_id, 'mention', new.id);
      end if;
      insert into public.comment_mentions (comment_id, user_id, handle) values (new.id, found_id, word)
      on conflict (comment_id, user_id) do update set handle = excluded.handle;
    end loop;
    if tg_op = 'UPDATE' then
      delete from public.comment_mentions m where m.comment_id = new.id and m.user_id <> all (keep);
    end if;
  end if;
  if tg_op = 'INSERT' and new.parent_id is not null then
    if new.reply_to_id is not null then
      perform private.notify((select c.user_id from public.comments c where c.id = new.reply_to_id), new.user_id, 'reply', new.id);
    end if;
    perform private.notify((select c.user_id from public.comments c where c.id = new.parent_id), new.user_id, 'reply', new.id);
  end if;
  if tg_op = 'UPDATE' and new.status = 'deleted' and old.status <> 'deleted' then
    delete from public.notifications n where n.comment_id = new.id;
    delete from public.comment_mentions m where m.comment_id = new.id;
    delete from public.comment_likes l where l.comment_id = new.id;
  end if;
  return null;
end;
$$;
drop trigger if exists comments_process on public.comments;
create trigger comments_process
after insert or update of content, status on public.comments
for each row execute function private.process_comment();

-- Al reaplicar después de una reversión: lo borrado mientras tanto no conserva likes, menciones ni avisos,
-- y el contador vuelve a coincidir. En la primera aplicación no hace nada.
delete from public.comment_likes l using public.comments c where c.id = l.comment_id and c.status = 'deleted';
delete from public.comment_mentions m using public.comments c where c.id = m.comment_id and c.status = 'deleted';
delete from public.notifications n using public.comments c where c.id = n.comment_id and c.status <> 'visible';
update public.comments c set like_count = x.n
from (select l.comment_id, count(*)::integer as n from public.comment_likes l group by l.comment_id) x
where x.comment_id = c.id and c.like_count <> x.n;
update public.comments c set like_count = 0
where c.like_count <> 0 and not exists (select 1 from public.comment_likes l where l.comment_id = c.id);

-- Un comentario tal como lo muestra la web.
create or replace function private.comment_json(c public.comments, p_me uuid, p_hidden uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'parent_id', c.parent_id, 'reply_to_id', c.reply_to_id, 'status', c.status,
    'content', c.content, 'created_at', c.created_at,
    'edited', c.status = 'visible' and c.updated_at > c.created_at + interval '1 second',
    'like_count', c.like_count,
    'liked', p_me is not null and exists (select 1 from public.comment_likes l where l.comment_id = c.id and l.user_id = p_me),
    'author', case when c.status <> 'deleted' then private.user_card(c.user_id) end,
    'mentions', case when c.content like '%@%' then coalesce((
      select jsonb_agg(jsonb_build_object('id', m.user_id, 'handle', m.handle, 'username', p.username::text))
      from public.comment_mentions m join public.profiles p on p.id = m.user_id
      where m.comment_id = c.id and m.user_id <> all (p_hidden)), '[]'::jsonb)
      else '[]'::jsonb end);
$$;

-- Quién ve qué: lo visible, lo eliminado (como «Comentario eliminado») y lo propio oculto.
-- Nunca lo de una persona con la que hay un bloqueo (p_hidden sale de private.hidden_authors()).
-- Sin SECURITY DEFINER a propósito: sólo la llaman funciones que ya lo son, y así PostgreSQL puede integrarla a la
-- consulta y usar los índices en lugar de evaluarla fila por fila.
create or replace function private.comment_shown(c public.comments, p_me uuid, p_hidden uuid[])
returns boolean language sql stable as $$
  select (c.status in ('visible', 'deleted') or c.user_id = p_me) and (c.user_id is null or c.user_id <> all (p_hidden));
$$;

create or replace function private.replies_json(p_parent uuid, p_me uuid, p_hidden uuid[], p_offset integer, p_limit integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.comment_json(x.c, p_me, p_hidden) order by (x.c).created_at, (x.c).id), '[]'::jsonb) from (
    select c from public.comments c where c.parent_id = p_parent and private.comment_shown(c, p_me, p_hidden)
    order by c.created_at, c.id offset greatest(p_offset, 0) limit p_limit) x;
$$;

create or replace function private.thread_json(c public.comments, p_me uuid, p_hidden uuid[], p_replies integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.comment_json(c, p_me, p_hidden) || jsonb_build_object(
    'reply_count', (select count(*) from public.comments r where r.parent_id = c.id and private.comment_shown(r, p_me, p_hidden)),
    'replies', private.replies_json(c.id, p_me, p_hidden, 0, p_replies));
$$;

-- Una página de comentarios con autores, likes propios, menciones y primeras respuestas en una sola consulta.
-- p_sort: recent, oldest, likes. p_after: ID del último comentario recibido.
create or replace function public.get_comments(p_page_type text, p_page_id text, p_sort text default 'recent',
  p_after uuid default null, p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  hidden uuid[] := private.hidden_authors();
  lim integer := least(greatest(coalesce(p_limit, 20), 1), 30);
  a public.comments%rowtype;
  items jsonb;
begin
  if p_after is not null then select * into a from public.comments c where c.id = p_after; end if;
  if p_sort = 'likes' then
    select jsonb_agg(private.thread_json(x.c, me, hidden, 3) order by (x.c).like_count desc, (x.c).created_at desc, (x.c).id desc) into items from (
      select c from public.comments c
      where c.page_type = p_page_type and c.page_id = p_page_id and c.parent_id is null and private.comment_shown(c, me, hidden)
        and (a.id is null or (c.like_count, c.created_at, c.id) < (a.like_count, a.created_at, a.id))
      order by c.like_count desc, c.created_at desc, c.id desc limit lim) x;
  elsif p_sort = 'oldest' then
    select jsonb_agg(private.thread_json(x.c, me, hidden, 3) order by (x.c).created_at, (x.c).id) into items from (
      select c from public.comments c
      where c.page_type = p_page_type and c.page_id = p_page_id and c.parent_id is null and private.comment_shown(c, me, hidden)
        and (a.id is null or (c.created_at, c.id) > (a.created_at, a.id))
      order by c.created_at, c.id limit lim) x;
  else
    select jsonb_agg(private.thread_json(x.c, me, hidden, 3) order by (x.c).created_at desc, (x.c).id desc) into items from (
      select c from public.comments c
      where c.page_type = p_page_type and c.page_id = p_page_id and c.parent_id is null and private.comment_shown(c, me, hidden)
        and (a.id is null or (c.created_at, c.id) < (a.created_at, a.id))
      order by c.created_at desc, c.id desc limit lim) x;
  end if;
  return jsonb_build_object(
    'items', coalesce(items, '[]'::jsonb),
    'more', coalesce(jsonb_array_length(items), 0) = lim,
    -- El total sólo se cuenta en la primera página.
    'total', case when p_after is null then (select count(*) from public.comments c
      where c.page_type = p_page_type and c.page_id = p_page_id and c.status = 'visible'
        and c.user_id <> all (hidden)
        -- Las respuestas de un hilo que no se muestra tampoco se cuentan.
        and (c.parent_id is null or exists (select 1 from public.comments t where t.id = c.parent_id and private.comment_shown(t, me, hidden)))) end);
end;
$$;

create or replace function public.get_replies(p_parent uuid, p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  -- Sólo si el comentario principal también se puede ver.
  select coalesce((select private.replies_json(t.id, (select auth.uid()), h.ids, p_offset, 20)
    from (select private.hidden_authors() as ids) h, public.comments t
    where t.id = p_parent and private.comment_shown(t, (select auth.uid()), h.ids)), '[]'::jsonb);
$$;

-- El hilo completo de un comentario enlazado (#comment-…): hasta 100 respuestas.
create or replace function public.get_comment_thread(p_comment uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.thread_json(t, (select auth.uid()), h.ids, 100) || jsonb_build_object('page_type', t.page_type, 'page_id', t.page_id)
  from (select private.hidden_authors() as ids) h, public.comments c join public.comments t on t.id = coalesce(c.parent_id, c.id)
  where c.id = p_comment and private.comment_shown(c, (select auth.uid()), h.ids) and private.comment_shown(t, (select auth.uid()), h.ids);
$$;

revoke all on function private.count_comment_like() from public, anon, authenticated;
revoke all on function private.process_comment() from public, anon, authenticated;
revoke all on function private.comment_json(public.comments, uuid, uuid[]) from public, anon, authenticated;
revoke all on function private.comment_shown(public.comments, uuid, uuid[]) from public, anon, authenticated;
revoke all on function private.replies_json(uuid, uuid, uuid[], integer, integer) from public, anon, authenticated;
revoke all on function private.thread_json(public.comments, uuid, uuid[], integer) from public, anon, authenticated;
revoke all on function public.set_comment_like(uuid, boolean) from public, anon;
revoke all on function public.get_comments(text, text, text, uuid, integer) from public;
revoke all on function public.get_replies(uuid, integer) from public;
revoke all on function public.get_comment_thread(uuid) from public;
grant execute on function public.set_comment_like(uuid, boolean) to authenticated;
grant execute on function public.get_comments(text, text, text, uuid, integer) to anon, authenticated;
grant execute on function public.get_replies(uuid, integer) to anon, authenticated;
grant execute on function public.get_comment_thread(uuid) to anon, authenticated;

commit;
