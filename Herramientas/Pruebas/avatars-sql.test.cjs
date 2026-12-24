const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
// Isolated PostgreSQL runtime, pinned in .tmp; never connects to Supabase.
const { PGlite } = require(require('./externo.cjs').DEPENDENCIAS + '/avatar-tools/node_modules/@electric-sql/pglite');
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const prefix = 'https://npyvbqzgcdoujfxefsdr.supabase.co/storage/v1/object/public/avatars/';
const old = owner + '/old.webp';
const next = owner + '/33333333-3333-4333-8333-333333333333.webp';

test('políticas y triggers de avatar en PostgreSQL aislado', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema storage; create schema private;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table public.profiles(id uuid primary key, avatar_url text);
      create table public.saved_lineups(id int, data jsonb);
      create table storage.objects(bucket_id text, name text primary key, metadata jsonb,
        created_at timestamptz default now(),updated_at timestamptz default now());
      alter table storage.objects enable row level security;
      alter table public.profiles enable row level security;
      alter table public.saved_lineups enable row level security;
      create policy own_profiles on public.profiles to authenticated using(id=auth.uid()) with check(id=auth.uid());
      create policy own_storage on storage.objects to authenticated
        using(split_part(name,'/',1)=auth.uid()::text) with check(split_part(name,'/',1)=auth.uid()::text);
      grant usage on schema auth,storage,public to authenticated,anon,service_role;
      grant all on storage.objects,public.profiles to authenticated,service_role;
      grant select on public.saved_lineups to authenticated;
      insert into public.profiles values('${owner}','${prefix + old}'),('${other}',null);
      insert into storage.objects(bucket_id,name,metadata) values('avatars','${old}','{"mimetype":"image/webp","size":100}');
      select set_config('request.jwt.claim.sub','${owner}',false);
    `);
    const sql = fs.readFileSync(path.resolve(__dirname,'../../supabase/avatar-lifecycle.sql'),'utf8');
    await db.exec(sql);
    await db.exec(sql); // Rerunnable setup.
    await db.exec('set role authenticated');
    assert.equal((await db.query(`delete from storage.objects where name='${old}' returning name`)).rows.length,0);
    await assert.rejects(db.exec(`insert into storage.objects(bucket_id,name,metadata) values('avatars','${other}/x.webp','{}')`),/row-level security/);
    // Storage checks INSERT before upload with partial metadata, then rolls back.
    await db.exec(`begin; insert into storage.objects(bucket_id,name,metadata) values('avatars','${next}','{"mimetype":"image/webp","contentLength":100}'); rollback;`);
    await db.exec(`begin; insert into storage.objects(bucket_id,name,metadata) values('avatars','${next}','{"mimetype":"image/webp"}'); rollback;`);
    await db.exec(`insert into storage.objects(bucket_id,name,metadata) values('avatars','${next}','{"mimetype":"image/webp","size":100}')`);
    assert.equal((await db.query(`select public.avatar_cleanup_ready() ok`)).rows[0].ok,true);
    await assert.rejects(db.exec('select public.avatar_maintenance_inventory()'),/permission denied/);
    await db.exec(`update public.profiles set avatar_url='${prefix + next}' where id='${owner}' and avatar_url='${prefix + old}'`);
    await db.exec(`reset role; insert into public.saved_lineups values(1,jsonb_build_object('snapshot','${prefix + old}')); set role authenticated;`);
    // Hidden private snapshot still protects its file under RLS.
    assert.equal((await db.query(`delete from storage.objects where name='${old}' returning name`)).rows.length,0);
    await db.exec('reset role; delete from public.saved_lineups; set role authenticated;');
    assert.equal((await db.query(`delete from storage.objects where name='${old}' returning name`)).rows.length,1);
    await assert.rejects(db.exec(`update public.profiles set avatar_url='${prefix + old}' where id='${owner}'`),/disponible/);
    await db.exec('reset role; set role service_role;');
    await assert.rejects(db.exec(`delete from storage.objects where name='${next}'`),/referenciado/);
    const inventory = (await db.query('select public.avatar_maintenance_inventory() inventory')).rows[0].inventory;
    assert.equal(inventory.objects.length,1);
    assert.equal(inventory.objects[0].referenced,true);
  } finally { await db.close(); }
});
