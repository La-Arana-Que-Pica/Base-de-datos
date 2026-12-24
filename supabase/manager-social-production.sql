-- Ejecutar una sola vez en Supabase producción para habilitar DTs en
-- comentarios y favoritos. Conserva datos, RLS, policies y grants existentes.

begin;

alter table public.comments
  drop constraint if exists comments_page_type_check;

alter table public.comments
  add constraint comments_page_type_check
  check (page_type in ('player', 'team', 'tactic', 'download', 'manager'))
  not valid;

alter table public.comments
  validate constraint comments_page_type_check;

alter table public.saved_items
  drop constraint if exists saved_items_type_check;

alter table public.saved_items
  add constraint saved_items_type_check
  check (item_type in ('player', 'team', 'tactic', 'manager'))
  not valid;

alter table public.saved_items
  validate constraint saved_items_type_check;

commit;
