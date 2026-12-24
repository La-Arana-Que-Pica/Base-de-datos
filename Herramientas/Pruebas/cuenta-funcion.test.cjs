/* Baja voluntaria de una cuenta: la función «account-delete» real contra PostgreSQL aislado, con distintos niveles
 * de actividad, fallas a mitad de camino, pedidos simultáneos y accesos posteriores. Nunca se conecta a Supabase. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createDatabase, sql } = require('./comunidad-db.cjs');
const load = import(pathToFileURL(path.resolve(__dirname, '../../supabase/functions/account-delete/handler.mjs')));
const id = n => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const URL_ = 'https://npyvbqzgcdoujfxefsdr.supabase.co', PREFIX = `${URL_}/storage/v1/object/public/avatars/`, SITE = 'https://laqp.website';
const [ANA, BETO, MODE, ADMIN] = [1, 2, 3, 4].map(id), NAMES = { [ANA]: 'ana', [BETO]: 'beto', [MODE]: 'mode', [ADMIN]: 'oficial' };
const NOW = 1_800_000_000, part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = (user, amr = [{ method: 'password', timestamp: NOW - 30 }], extra = {}) => `${part({ alg: 'HS256' })}.${part({ sub: user, amr, ...extra })}.firma`;

async function world(fail = {}) {
  const db = await createDatabase({ async seed(base) {
    for (const [user, name] of Object.entries(NAMES)) await base.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)', [user, `${name}@prueba.test`, { username: name }]);
    await base.exec(`insert into public.staff_roles values('${ADMIN}','admin'),('${MODE}','moderator')`);
  } });
  const calls = []; let queue = Promise.resolve();
  const turn = task => { const run = queue.then(task); queue = run.catch(() => {}); return run; };
  const answer = (status, body) => new Response(JSON.stringify(body), { status });
  const exists = async user => (await turn(() => db.query('select 1 from auth.users where id::text=$1', [user]))).rows.length > 0;
  const { createHandler } = await load;
  // fail.at corta el pedido número N a Supabase: antes de que llegue ('antes') o después de cumplido, perdiendo la respuesta ('después').
  let turnNumber = 0;
  const handler = createHandler({ url: URL_, serviceKey: 'clave-de-servicio', now: () => NOW * 1000, async fetcher(address, request = {}) {
    turnNumber += 1; const cut = turnNumber === fail.at;
    if (cut && fail.when === 'antes') throw new Error('se cortó');
    const answered = await supabase(address, request);
    if (cut) throw new Error('se cortó');
    return answered;
  } });
  async function supabase(address, request) {
    const url = new URL(address), auth = request.headers.Authorization; calls.push(`${request.method || 'GET'} ${url.pathname}`);
    if (url.pathname === '/auth/v1/user') { const [, body, sign] = auth.split(' ')[1].split('.'); const sub = sign === 'firma' && JSON.parse(Buffer.from(body, 'base64url')).sub; return sub && await exists(sub) ? answer(200, { id: sub }) : answer(403, {}); }
    assert.equal(auth, 'Bearer clave-de-servicio');
    if (url.pathname.startsWith('/auth/v1/admin/users/')) {
      const user = url.pathname.split('/').pop();
      if (fail.auth) return answer(500, {});
      // Así responden las versiones de Supabase que todavía atan la cuenta a sus archivos. Producción no lo hace.
      if (fail.owned && (await turn(() => db.query('select 1 from storage.objects where owner=$1 or owner_id=$1::text', [user]))).rows.length) return answer(500, { msg: 'es dueña de archivos' });
      await turn(() => db.query('delete from auth.users where id=$1', [user]));
      if (fail.late) await turn(() => db.query("insert into storage.objects(bucket_id,name,metadata) values('avatars',$1,'{\"mimetype\":\"image/webp\",\"size\":9}')", [`${user}/${id(8)}.webp`]));
      if (fail.lost) throw new Error('se cortó');
      return answer(200, {});
    }
    try {
      if (request.method === 'DELETE') { if (fail.storage) return answer(500, {}); const done = []; for (const name of JSON.parse(request.body).prefixes) done.push(...await turn(() => db.as('servidor', 'delete from storage.objects where name=$1 returning name', [name]))); return answer(200, done); }
      return answer(200, await turn(() => db.rpc('servidor', url.pathname.split('/').pop(), JSON.parse(request.body))));
    } catch (error) { return answer(400, { message: error.message }); }
  }
  const send = async (user, username = NAMES[user], { origin = SITE, method = 'POST', bearer = token(user), body = JSON.stringify({ username }) } = {}) => {
    turnNumber = 0;
    const response = await handler(new Request(`${URL_}/functions/v1/account-delete`, { method, ...(method === 'POST' ? { body } : {}), headers: { Origin: origin, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) } }));
    const text = await response.text(); assert.ok(!text.includes('clave-de-servicio')); return [response.status, text ? JSON.parse(text).message : undefined];
  };
  const photo = async user => { const file = `${user}/${id(9)}.webp`; await db.query("insert into storage.objects(bucket_id,name,metadata,owner,owner_id) values('avatars',$1,'{\"mimetype\":\"image/webp\",\"size\":900}',$2,$3)", [file, user, user]); await db.as(user, 'update public.profiles set avatar_url=$1 where id=$2', [PREFIX + file, user]); return file; };
  const traces = async user => { const found = []; for (const { t } of (await db.query("select format('%I.%I', s.nspname, c.relname) t from pg_class c join pg_namespace s on s.oid=c.relnamespace where c.relkind='r' and c.relname <> 'deleted_accounts' and s.nspname in ('public','private','auth','storage')")).rows) if ((await db.query(`select 1 from ${t} r where strpos(to_jsonb(r)::text, '${user}') > 0`)).rows.length) found.push(t); return found; };
  // Actividad en todas las tablas, a la escala que se pida.
  const activity = async (user, n) => {
    await db.exec('set session_replication_role = replica');
    await db.query("insert into public.comments(user_id,page_type,page_id,content) select $1,'player',(g%50)::text,'mío '||g from generate_series(1,$2::int) g", [user, n]);
    await db.query("insert into public.comments(user_id,page_type,page_id,content,parent_id) select $1,'player',c.page_id,'respuesta ajena',c.id from public.comments c where c.user_id=$2 and right(c.content,1)='0'", [BETO, user]);
    await db.query("insert into public.comment_likes(comment_id,user_id) select c.id,$1 from public.comments c where c.user_id=$2", [user, BETO]);
    await db.query("insert into public.saved_items(user_id,item_type,item_id) select $1,'player',g::text from generate_series(1,$2::int) g", [user, n]);
    await db.query("insert into public.ratings(user_id,item_type,item_id,rating) select $1,'tactic',g::text,5 from generate_series(1,$2::int) g", [user, Math.min(n, 2000)]);
    await db.query("insert into public.notifications(user_id,actor_id,kind,comment_id) select $1,$2,'reply',c.id from public.comments c where c.user_id=$2 limit 200", [user, BETO]);
    await db.exec('set session_replication_role = origin');
  };
  // Todo lo que hay en la base, salvo contadores de intentos.
  const snapshot = async () => { const all = {}; for (const { t } of (await db.query("select format('%I.%I', s.nspname, c.relname) t from pg_class c join pg_namespace s on s.oid=c.relnamespace where c.relkind='r' and c.relname <> 'rate_counters' and s.nspname in ('public','private','auth','storage') order by 1")).rows) all[t] = (await db.query(`select to_jsonb(r) x from ${t} r order by to_jsonb(r)::text`)).rows; return JSON.stringify(all); };
  return { db, calls, send, photo, traces, activity, exists, handler, snapshot };
}

test('identidad: hace falta haber vuelto a entrar, con cualquier forma de ingreso', async () => {
  const { recentLogin } = await load, now = NOW * 1000, at = seconds => NOW - seconds;
  for (const [amr, ok] of [[[{ method: 'password', timestamp: at(5) }], true], [[{ method: 'oauth', timestamp: at(599) }], true], [[{ method: 'password', timestamp: at(601) }], false],
    [[{ method: 'password', timestamp: at(9999) }, { method: 'token_refresh', timestamp: at(1) }], false], [[{ method: 'recovery', timestamp: at(1) }], false], [[{ method: 'oauth', timestamp: NOW + 5000 }], false], [[], false], [null, false], ['password', false]]) assert.equal(recentLogin(token(ANA, amr), ANA, now), ok, JSON.stringify(amr));
  assert.equal(recentLogin(token(ANA), BETO, now), false); for (const bad of ['', 'a.b', 'a.%%%.c']) assert.equal(recentLogin(bad, ANA, now), false);
});

test('rechazos: nada cambia si falta un permiso, la identidad o la confirmación', async t => {
  t.mock.method(console, 'error', () => {});
  const { db, calls, send, photo, exists, handler } = await world(); await photo(ANA);
  const old = token(ANA, [{ method: 'password', timestamp: NOW - 5000 }]);
  for (const [expected, ...args] of [[[401, 'login_required'], ANA, 'ana', { bearer: '' }], [[401, 'login_required'], ANA, 'ana', { bearer: token(ANA).replace('firma', 'falsa') }], [[401, 'login_required'], id(7), 'x'],
    [[403, 'origin_not_allowed'], ANA, 'ana', { origin: 'https://otro.test' }], [[405, 'method_not_allowed'], ANA, 'ana', { method: 'GET' }], [[403, 'reauth_required'], ANA, 'ana', { bearer: old }],
    [[400, 'confirmation_mismatch'], ANA, 'beto'], [[400, 'confirmation_mismatch'], ANA, ''], [[400, 'confirmation_mismatch'], ANA, 'ana', { body: 'x'.repeat(5000) }], [[400, 'confirmation_mismatch'], ANA, 'ana', { body: '{"username":["ana"]}' }],
    [[400, 'confirmation_mismatch'], ANA, 'ana', { body: JSON.stringify({ username: 'beto', p_user: BETO, user: BETO }) }], [[403, 'official_admin_protected'], ADMIN]]) assert.deepEqual(await send(...args), expected);
  assert.ok(!calls.some(call => call.startsWith('DELETE'))); for (const user of Object.keys(NAMES)) assert.ok(await exists(user));
  assert.ok((await db.query('select avatar_url from public.profiles where id=$1', [ANA])).rows[0].avatar_url);
  for (let n = 0; n < 12; n += 1) await send(ANA, 'mal'); assert.deepEqual(await send(ANA), [429, 'rate_limited']);
  assert.equal((await handler(new Request(`${URL_}/x`, { method: 'OPTIONS', headers: { Origin: SITE } }))).status, 204);
  // La función de la base no se puede llamar desde el navegador.
  for (const user of [null, ANA, BETO, ADMIN]) await assert.rejects(db.rpc(user, 'account_delete_request', { p_user: BETO, p_username: 'beto' }), /permission denied/);
  await db.close();
});

for (const [name, size] of [['sin actividad', 0], ['con poca actividad', 10], ['con muchísima actividad', 4000]]) test(`baja completa de una cuenta ${name}`, async () => {
  const { db, send, photo, traces, activity } = await world();
  if (size) { await photo(ANA); await activity(ANA, size); await db.rpc(ANA, 'friend_action', { p_user: BETO, p_action: 'request' }); await db.rpc(BETO, 'friend_action', { p_user: ANA, p_action: 'accept' }); await db.rpc(ANA, 'friend_action', { p_user: MODE, p_action: 'block' }); }
  const others = "select id, content, status from public.comments where user_id is not null and user_id <> $1 order by id", before = (await db.query(others, [ANA])).rows;
  const start = Date.now(); assert.deepEqual(await send(ANA, ' Ana '), [200, undefined]); assert.ok(Date.now() - start < 8000, 'por debajo del tiempo de espera');
  assert.deepEqual(await traces(ANA), []);
  assert.deepEqual((await db.query(others, [ANA])).rows, before, 'lo ajeno queda igual');
  const empty = (await db.query("select count(*)::int n, count(*) filter (where status='deleted' and content='')::int clean from public.comments where user_id is null")).rows[0]; assert.deepEqual([empty.n, empty.clean], [size / 10, size / 10]);
  assert.equal((await db.query('select count(*)::int n from public.friendships')).rows[0].n, 0);
  assert.deepEqual(await send(ANA), [401, 'login_required'], 'la sesión vieja ya no sirve');
  await db.close();
});

test('después de la baja, un token todavía vigente no puede escribir ni recrear la cuenta', async () => {
  const { db, send, traces } = await world();
  const [target] = await db.as(BETO, "insert into public.comments(user_id,page_type,page_id,content) values($1,'player','1','hola') returning id", [BETO]);
  await send(ANA);
  const list = (await db.query("select p.proname n, coalesce(p.proargnames[1:p.pronargs],'{}') a from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and has_function_privilege('authenticated',p.oid,'execute')")).rows;
  const value = arg => ({ p_action: 'request', p_liked: true, p_list: 'friends', p_page_type: 'player', p_page_id: '1', p_query: 'beto', p_section: 'player', p_view: 'reports', p_status: 'hidden', p_reason: 'x', p_hours: 1 }[arg] ?? (arg === 'p_comment' || arg === 'p_parent' ? target.id : BETO));
  assert.ok(list.length > 15);
  for (const { n, a } of list) { try { await db.rpc(ANA, n, Object.fromEntries(a.filter(arg => !/limit|offset|sort|mention|ids|before/.test(arg)).map(arg => [arg, value(arg)]))); } catch { /* rechazado */ } }
  for (const statement of ["insert into public.profiles(id,username) values($1,'ana')", "insert into public.comments(user_id,page_type,page_id,content) values($1,'player','1','sigo')", "insert into public.saved_items(user_id,item_type,item_id) values($1,'player','1')",
    "insert into public.ratings(user_id,item_type,item_id,rating) values($1,'tactic','1',5)", "insert into public.saved_lineups(user_id,name,data) values($1,'x','{}')", "insert into public.account_settings(user_id) values($1)",
    `insert into public.comment_reports(comment_id,reporter_id,reason) values('${target.id}',$1,'spam')`]) await assert.rejects(db.as(ANA, statement, [ANA]), undefined, statement);
  assert.deepEqual(await traces(ANA), []);
  assert.equal((await db.query('select status from public.comments where id=$1', [target.id])).rows[0].status, 'visible');
  await db.close();
});

test('un corte en cualquier paso deja la cuenta entera o completamente eliminada, y siempre se puede terminar', async t => {
  t.mock.method(console, 'error', () => {});
  const outcomes = [];
  for (const when of ['antes', 'después']) for (let at = 1; at <= 9; at += 1) {
    const fail = {}, w = await world(fail), { db, send, photo, traces, activity, exists, snapshot } = w;
    const file = await photo(ANA); await activity(ANA, 10);
    await db.as(ANA, "insert into public.saved_lineups(user_id,name,data) values($1,'con mi foto',$2)", [ANA, JSON.stringify({ photo: PREFIX + file })]);
    const before = await snapshot();
    Object.assign(fail, { at, when });
    const [status] = await send(ANA);
    delete fail.at;
    if (await exists(ANA)) {
      assert.equal(await snapshot(), before, `${when} del paso ${at}: ni un dato cambió`); // Foto, perfil, alineaciones: todo.
      assert.notEqual(status, 200);
      assert.deepEqual(await send(ANA), [200, undefined]); outcomes.push('entera');
    } else {
      // Ya no queda ningún dato personal; a lo sumo el archivo, y anotado para reintentar.
      const left = await traces(ANA); assert.ok(!left.length || String(left) === 'storage.objects', `${when} ${at}: ${left}`);
      assert.deepEqual(await db.rpc('servidor', 'account_pending_files'), left.length ? [file] : []);
      outcomes.push(left.length ? 'archivo pendiente' : 'eliminada');
      if (left.length) assert.deepEqual(await send(BETO), [200, undefined]); // La baja de otra persona termina la anterior.
    }
    assert.deepEqual(await traces(ANA), [], `${when} ${at}`);
    await db.close();
  }
  assert.deepEqual([...new Set(outcomes)].sort(), ['archivo pendiente', 'eliminada', 'entera']);
});

test('baja con foto: sólo se van los archivos de esa cuenta, con las API oficiales y sin huérfanas', async () => {
  const { db, calls, send, photo } = await world(), orphans = sql('comunidad/90-verificacion.sql').split('-- 16.')[1].replace(/^[\s\S]*?\nselect/, 'select');
  const mine = await photo(ANA), other = await photo(BETO), older = `${ANA}/avatar.webp`; // También la que dejó la web anterior.
  await db.query("insert into storage.objects(bucket_id,name,metadata,owner,owner_id) values('avatars',$1,'{}',$2,$3)", [older, ANA, ANA]);
  const row = async () => (await db.query('select to_jsonb(o) o, to_jsonb(p) p from storage.objects o join public.profiles p on p.id=$2 where o.name=$1', [other, BETO])).rows, before = await row();
  assert.deepEqual((await db.query(orphans)).rows, [{ sin_cuenta: 0, sin_uso: 1, bajas_pendientes: 0 }]);
  assert.deepEqual(await send(ANA), [200, undefined]);
  assert.deepEqual((await db.query('select name from storage.objects')).rows, [{ name: other }]); assert.deepEqual(await row(), before);
  assert.deepEqual((await db.query(orphans)).rows, [{ sin_cuenta: 0, sin_uso: 0, bajas_pendientes: 0 }]);
  const steps = calls.filter(call => call.startsWith('DELETE')); assert.deepEqual(steps, [`DELETE /auth/v1/admin/users/${ANA}`, 'DELETE /storage/v1/object/avatars']);
  assert.ok(mine); assert.ok(!/(update|insert into|delete from)\s+storage\./i.test(['00-inspeccion', '01-base', '08-cuentas', '09-cierre', '98-reabrir', '99-reversion'].map(name => sql(`comunidad/${name}.sql`)).join('\n')));
  await db.close();
});

test('un archivo pendiente también lo termina un cambio de foto, y nunca toca los de cuentas vigentes', async t => {
  t.mock.method(console, 'error', () => {});
  const fail = { storage: true }, { db, send, photo, traces } = await world(fail);
  const mine = await photo(ANA), other = await photo(BETO);
  assert.deepEqual(await send(ANA), [200, undefined]); assert.deepEqual(await traces(ANA), ['storage.objects']);
  assert.deepEqual(await db.rpc('servidor', 'account_pending_files'), [mine]);
  // Un respaldo restaurado: si la cuenta vuelve a existir, sus archivos dejan de estar pendientes.
  await db.exec('begin'); await db.query("insert into auth.users(id,raw_user_meta_data) values($1,'{}')", [ANA]); assert.deepEqual(await db.rpc('servidor', 'account_pending_files'), []); await db.exec('rollback');
  for (const user of [null, ANA, BETO, ADMIN]) await assert.rejects(db.rpc(user, 'account_pending_files'), /permission denied/);
  const { createService } = await import(pathToFileURL(path.resolve(__dirname, '../../supabase/functions/_shared/servidor.mjs')));
  const removed = []; const service = createService({ url: URL_, serviceKey: 'x', async fetcher(address, request) {
    if (request.method === 'DELETE') { const names = JSON.parse(request.body).prefixes; removed.push(...names); for (const name of names) await db.as('servidor', 'delete from storage.objects where name=$1', [name]); return new Response(JSON.stringify(names.map(name => ({ name })))); }
    return new Response(JSON.stringify(await db.rpc('servidor', 'account_pending_files', JSON.parse(request.body)))); } });
  await service.cleanDeletedAccounts(); await service.cleanDeletedAccounts();
  assert.deepEqual(removed, [mine]); assert.deepEqual(await traces(ANA), []);
  assert.equal((await db.query('select count(*)::int n from storage.objects where name=$1', [other])).rows[0].n, 1);
  await db.close();
});

test('fallas a mitad de camino, pedidos simultáneos y foto subida en el último instante', async t => {
  t.mock.method(console, 'error', () => {});
  const fail = {}, { db, send, photo, traces, exists, snapshot } = await world(fail); await photo(ANA);
  fail.auth = true; assert.deepEqual(await send(ANA), [503, 'unavailable']); assert.ok(await exists(ANA)); fail.auth = false;
  // Si Supabase volviera a rechazar la baja de quien tiene fotos: ni un dato cambia, foto incluida.
  fail.owned = true; const whole = await snapshot(); assert.deepEqual(await send(ANA), [503, 'unavailable']); assert.equal(await snapshot(), whole); fail.owned = false;
  assert.deepEqual((await Promise.all([send(ANA), send(ANA), send(ANA)])).filter(([status]) => ![200, 401].includes(status)), []); assert.deepEqual(await traces(ANA), []);
  fail.lost = true; assert.deepEqual(await send(BETO), [200, undefined], 'se borró aunque se cortó la respuesta'); fail.lost = false;
  await photo(MODE); fail.late = true; assert.deepEqual(await send(MODE), [200, undefined]); assert.deepEqual(await traces(MODE), []); // También una moderadora puede irse.
  await db.exec(sql('comunidad/98-reabrir.sql')); await db.exec(sql('comunidad/99-reversion.sql'));
  assert.equal((await db.query("select to_regprocedure('public.account_delete_request(uuid,text)') f")).rows[0].f, null);
  await db.close();
});
