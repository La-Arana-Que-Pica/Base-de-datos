// Acciones simultáneas de la comunidad con conexiones independientes a un PostgreSQL real, local y descartable.
import { createRequire } from 'node:module';
import { mkdtemp, symlink, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { PLATFORM, MIGRATIONS, sql, root } = require('./comunidad-db.cjs');
const { Client } = require(resolve(root,'../../LAqP-externo/Dependencias-de-pruebas/laqp-rankings/node_modules/pg'));
const workspace = await mkdtemp(resolve(tmpdir(), 'laqp-comunidad-pg-'));
const native = resolve(workspace, 'native');
await symlink(resolve(root,'../../LAqP-externo/Dependencias-de-pruebas/laqp-rankings/node_modules/@embedded-postgres/windows-x64/native'), native, 'junction');
const dir = resolve(workspace, 'cluster');
const probe = createServer(); await new Promise(done => probe.listen(0, '127.0.0.1', done)); const { port } = probe.address(); await new Promise(done => probe.close(done));
const run = (command, args) => { const result = spawnSync(resolve(native, 'bin', `${command}.exe`), args, { encoding: 'utf8', windowsHide: true, timeout: 30000, stdio: command === 'pg_ctl' ? 'ignore' : 'pipe' }); if (result.status !== 0) throw Error(`${command}: ${result.stderr}`); };
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const clients = []; let started = false;
const connect = async user => {
  const client = new Client({ host: '127.0.0.1', port, user: 'prueba', database: 'postgres' });
  await client.connect(); clients.push(client);
  if (user) await client.query(`select set_config('request.jwt.claim.sub', '${user}', false); set role authenticated`);
  return client;
};
try {
  run('initdb', ['-D', dir, '-U', 'prueba', '--auth=trust', '--no-locale', '--encoding=UTF8']);
  run('pg_ctl', ['-D', dir, '-l', resolve(workspace, 'server.log'), '-o', `-h 127.0.0.1 -p ${port}`, '-w', 'start']); started = true;
  const root_ = await connect();
  await root_.query(PLATFORM); await root_.query(sql('schema.sql').replace(/create extension if not exists pgcrypto;/, ''));
  await root_.query(sql('avatar-lifecycle.sql'));
  for (const name of MIGRATIONS) await root_.query(sql(`comunidad/${name}.sql`));
  for (let n = 1; n <= 10; n += 1) await root_.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)', [id(n), `p${n}@prueba.test`, { username: `persona${n}` }]);
  const count = async query => Number((await root_.query(query)).rows[0].count);
  const all = await Promise.all(Array.from({ length: 10 }, (_, n) => connect(id(n + 1))));
  const [a, b] = all;

  // Dos personas se envían la solicitud en el mismo instante: una sola relación, sin errores ni bloqueos mutuos.
  for (let round = 0; round < 10; round += 1) {
    await root_.query('delete from public.friendships; delete from public.notifications; delete from private.rate_counters');
    const results = await Promise.allSettled([a.query(`select public.friend_action('${id(2)}','request')`), b.query(`select public.friend_action('${id(1)}','request')`)]);
    assert.ok(results.every(result => result.status === 'fulfilled'), String(results.find(result => result.reason)?.reason));
    assert.equal(await count('select count(*) from public.friendships'), 1);
  }
  // El mismo like repetido desde dos pestañas y diez cuentas a la vez: el contador coincide con las filas.
  const comment = (await a.query(`insert into public.comments(user_id,page_type,page_id,content) values('${id(1)}','player','7511','Hola') returning id`)).rows[0].id;
  const second = await connect(id(2));
  await Promise.all([...all, second].map(client => client.query('select public.set_comment_like($1, true)', [comment])));
  assert.equal(await count('select count(*) from public.comment_likes'), 10);
  assert.equal(await count('select like_count as count from public.comments'), 10);
  await Promise.all([...all.slice(0, 5), ...all.slice(0, 5)].map(client => client.query('select public.set_comment_like($1, false)', [comment])));
  assert.equal(await count('select like_count as count from public.comments'), 5);
  // Bloquear mientras la otra persona responde: después del bloqueo no queda amistad.
  await Promise.allSettled([a.query(`select public.friend_action('${id(2)}','block')`), b.query(`select public.friend_action('${id(1)}','request')`)]);
  await b.query(`select public.friend_action('${id(1)}','request')`).catch(() => {});
  assert.equal(await count('select count(*) from public.friendships'), 0);
  // Una cuenta se elimina mientras otras le responden, le dan like y la mencionan: o la respuesta entra y queda el lugar
  // marcado, o llega tarde y se rechaza. Nunca falla la baja ni queda una respuesta sin su hilo.
  const extra = await connect();
  const later = "set session_replication_role = replica; update public.comments set created_at = created_at - interval '1 minute'; set session_replication_role = origin";
  let kept = 0;
  for (let round = 0; round < 25; round += 1) {
    const gone = `10000000-0000-4000-8000-${String(round).padStart(12, '0')}`;
    await root_.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)', [gone, `x${round}@prueba.test`, { username: `sevacuenta${round}` }]);
    const author = await connect(gone);
    const thread = (await author.query(`insert into public.comments(user_id,page_type,page_id,content) values('${gone}','team','1','me voy') returning id`)).rows[0].id;
    await root_.query(later); await root_.query('delete from private.rate_counters');
    // Rondas pares: la baja arranca después. Impares: arranca antes que la respuesta.
    const wait = time => new Promise(done => setTimeout(done, time));
    const results = await Promise.allSettled([
      wait(round % 2 ? 2 + round % 6 : 0).then(() => all[2].query(`insert into public.comments(user_id,page_type,page_id,parent_id,content) values('${id(3)}','team','1','${thread}','te contesto @sevacuenta${round}')`)),
      all[3].query('select public.set_comment_like($1, true)', [thread]), all[4].query(`select public.friend_action('${gone}','request')`),
      wait(round % 2 ? 0 : round % 5).then(() => extra.query(`delete from auth.users where id='${gone}'`)),
    ]);
    // PostgreSQL puede cortar un cruce extremo (40P01): se repite y termina. Cualquier otro error es una falla.
    if (results[3].status === 'rejected') { assert.equal(results[3].reason.code, '40P01', results[3].reason.message); await extra.query(`delete from auth.users where id='${gone}'`); }
    const left = (await root_.query('select status, user_id from public.comments where id=$1', [thread])).rows[0];
    const answered = await count(`select count(*) from public.comments where parent_id='${thread}'`);
    assert.equal(Boolean(left), answered === 1); if (left) { kept += 1; assert.deepEqual(left, { status: 'deleted', user_id: null }); }
    assert.equal(await count(`select (select count(*) from public.notifications where '${gone}' in (user_id, actor_id)) + (select count(*) from public.friendships where '${gone}' in (user_low, user_high)) as count`), 0);
    await author.end();
  }
  assert.equal(await count('select count(*) from public.comments c where like_count <> (select count(*) from public.comment_likes l where l.comment_id = c.id)'), 0);
  // Dos asignaciones simultáneas de la cuenta oficial: queda una sola.
  const official = user => sql('comunidad/07-administrador.sql').replace('PEGAR_ACA_EL_ID', user);
  await Promise.allSettled([root_.query(official(id(1))), extra.query(official(id(2)))].map(task => task));
  for (const client of [root_, extra]) await client.query('rollback');
  assert.equal(await count("select count(*) from public.staff_roles where role='admin'"), 1);
  // Bloqueo y mención en el mismo instante: el aviso no se ve.
  await root_.query(later); await root_.query('delete from private.rate_counters; delete from public.user_blocks');
  await Promise.allSettled([all[5].query(`select public.friend_action('${id(7)}','block')`), all[6].query(`insert into public.comments(user_id,page_type,page_id,content) values('${id(7)}','team','2','hola @persona6')`)]);
  assert.equal((await all[5].query('select public.unread_notifications() n')).rows[0].n, 0);
  console.log(`ok concurrencia de comunidad (bajas: ${kept} hilos conservados de 25)`);
} finally {
  await Promise.all(clients.map(client => client.end().catch(() => {})));
  if (started) run('pg_ctl', ['-D', dir, '-m', 'immediate', '-w', 'stop']);
  await rm(native, { force: true }).catch(() => {});
  await rm(workspace, { recursive: true, force: true }).catch(() => {});
}
