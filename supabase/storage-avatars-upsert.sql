-- Permisos adicionales necesarios para upsert y limpieza de avatares.
-- Conserva todas las policies existentes. Aplicado con autorización del usuario.
begin;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Avatares lectura propia'
  ) then
    create policy "Avatares lectura propia" on storage.objects
    for select to authenticated
    using (
      bucket_id = 'avatars'
      and (storage.foldername(name))[1] = (select auth.uid()::text)
    );
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Avatares actualizacion propia'
  ) then
    create policy "Avatares actualizacion propia" on storage.objects
    for update to authenticated
    using (
      bucket_id = 'avatars'
      and (storage.foldername(name))[1] = (select auth.uid()::text)
    )
    with check (
      bucket_id = 'avatars'
      and (storage.foldername(name))[1] = (select auth.uid()::text)
    );
  end if;
end;
$$;

commit;
