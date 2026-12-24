// Real independent PostgreSQL connections, isolated loopback cluster only.
import { createRequire } from 'node:module';
import { mkdtemp, readFile, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';
const root=resolve(import.meta.dirname,'../..'),require=createRequire(import.meta.url);
const {Client}=require(resolve(root,'../../LAqP-externo/Dependencias-de-pruebas/laqp-rankings/node_modules/pg'));
const workspace=await mkdtemp(resolve(tmpdir(),'laqp-avatars-pg-'));
const native=resolve(workspace,'native');
await symlink(resolve(root,'../../LAqP-externo/Dependencias-de-pruebas/laqp-rankings/node_modules/@embedded-postgres/windows-x64/native'),native,'junction');
const dir=resolve(workspace,'cluster'),bin=resolve(native,'bin');
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
function run(cmd,args){const r=spawnSync(resolve(bin,cmd+'.exe'),args,{encoding:'utf8',windowsHide:true,timeout:30000});if(r.status!==0)throw Error(r.stderr+' '+r.stdout);}
const clients=[];let started=false;
const id='11111111-1111-4111-8111-111111111111',name=id+'/old.webp';
const url='https://npyvbqzgcdoujfxefsdr.supabase.co/storage/v1/object/public/avatars/'+name;
try{
  run('initdb',['-D',dir,'-U','avatar_test','--auth=trust','--no-locale','--encoding=UTF8']);
  run('pg_ctl',['-D',dir,'-l',resolve(dir,'server.log'),'-o',`-h 127.0.0.1 -p ${port}`,'-w','start']);started=true;
  for(let i=0;i<3;i++){const c=new Client({host:'127.0.0.1',port,user:'avatar_test',database:'postgres'});await c.connect();clients.push(c);}
  const [a,b,observer]=clients;
  await a.query(`create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;create schema storage;create schema private;
    create function auth.uid() returns uuid language sql as $$select '${id}'::uuid$$;
    create table public.profiles(id uuid primary key,avatar_url text);
    create table storage.objects(bucket_id text,name text primary key,metadata jsonb,created_at timestamptz default now(),updated_at timestamptz default now());
    insert into public.profiles values('${id}',null);
    insert into storage.objects(bucket_id,name) values('avatars','${name}');`);
  await a.query(await readFile(resolve(root,'supabase/avatar-lifecycle.sql'),'utf8'));
  async function blocked(){
    for(let i=0;i<250;i++){
      const {rows}=await observer.query('select wait_event_type from pg_stat_activity where pid=$1',[b.processID]);
      if(rows[0]?.wait_event_type==='Lock')return;
      await new Promise(r=>setTimeout(r,20));
    }
    throw Error('Second connection did not wait for profile lock');
  }
  // Delete wins: stale profile update waits, then must reject the missing object.
  await a.query('begin');await a.query('delete from storage.objects where name=$1',[name]);
  const stale=b.query('update public.profiles set avatar_url=$1 where id=$2',[url,id]).then(value=>({value}),error=>({error}));
  await blocked();await a.query('commit');assert.match((await stale).error.message,/disponible/);
  // Profile update wins: deletion waits, then must see the newly committed reference.
  await a.query("insert into storage.objects(bucket_id,name) values('avatars',$1)",[name]);
  await a.query('begin');await a.query('update public.profiles set avatar_url=$1 where id=$2',[url,id]);
  const deletion=b.query('delete from storage.objects where name=$1',[name]).then(value=>({value}),error=>({error}));
  await blocked();await a.query('commit');assert.match((await deletion).error.message,/referenciado/);
  assert.equal((await a.query('select count(*)::int n from storage.objects')).rows[0].n,1);
  console.log('PostgreSQL nativo OK: borrado y actualización simultáneos seguros en ambos órdenes.');
}finally{
  await Promise.allSettled(clients.map(c=>c.end()));
  if(started)run('pg_ctl',['-D',dir,'-m','fast','-w','stop']);
}
