/* PostgreSQL aislado con el esquema real (supabase/schema.sql) y las migraciones de comunidad.
 * Lo usan las pruebas de SQL y las de navegador. Nunca se conecta a Supabase. */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const modules = path.join(require('./externo.cjs').DEPENDENCIAS, 'avatar-tools/node_modules/@electric-sql/pglite');
const { PGlite } = require(modules);
const { citext } = require(path.join(modules, 'dist/contrib/citext.cjs'));
const { pg_trgm } = require(path.join(modules, 'dist/contrib/pg_trgm.cjs'));
const sql = file => fs.readFileSync(path.join(root, 'supabase', file), 'utf8');
// 07 no figura: necesita el ID de la cuenta oficial (se prueba aparte). 09 va después de publicar la web.
const MIGRATIONS = ['01-base', '02-notificaciones', '03-amistades', '04-comentarios', '05-moderacion', '06-avatares', '08-cuentas'];

const PLATFORM = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema storage; create schema private; create schema extensions;
  create extension citext with schema extensions;
  create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}');
  create table auth.identities(user_id uuid, provider text);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
  create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects(bucket_id text, name text primary key, metadata jsonb, owner uuid, owner_id text, created_at timestamptz default now(), updated_at timestamptz default now());
  create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]$$;
  alter table storage.objects enable row level security;
  grant usage on schema auth, storage, public, extensions to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
  grant all on storage.buckets to service_role;
  -- Supabase otorga por defecto todo sobre lo nuevo de public: las migraciones tienen que revocarlo.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

async function createDatabase({ migrate = true, close = migrate, seed } = {}) {
  const db = new PGlite({ extensions: { citext, pg_trgm } });
  await db.exec(PLATFORM);
  await db.exec(sql('schema.sql').replace(/create extension if not exists pgcrypto;/, ''));
  await db.exec(sql('avatar-lifecycle.sql'));
  if (seed) await seed(db);
  if (migrate) await applyCommunity(db);
  if (close) await db.exec(sql('comunidad/09-cierre.sql'));
  // Consulta con la identidad de una persona (o de un visitante), como lo hace PostgREST.
  // 'servidor' es la clave de servicio, sin sesión de nadie.
  db.as = async (user, query, params = []) => {
    const server = user === 'servidor';
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${server ? '' : user || ''}', false); set role ${server ? 'service_role' : user ? 'authenticated' : 'anon'}`);
    try { return (await db.query(query, params)).rows; } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)"); }
  };
  db.rpc = async (user, name, args = {}) => {
    const keys = Object.keys(args);
    const [row] = await db.as(user, `select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, Object.values(args));
    return row.value;
  };
  return db;
}
async function applyCommunity(db) { for (const name of MIGRATIONS) await db.exec(sql(`comunidad/${name}.sql`)); }

module.exports = { createDatabase, applyCommunity, PLATFORM, MIGRATIONS, sql, root };
