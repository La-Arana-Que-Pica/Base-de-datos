/* Segunda auditoría de la comunidad: ataques por la API directa, bajas de cuenta, administrador único,
 * límites y ciclo completo de migración → reversión → reaplicación. PostgreSQL aislado; nunca se conecta a Supabase. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDatabase, applyCommunity, sql } = require('./comunidad-db.cjs');
const id = n => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [ANA, BETO, CARO, TROLL, OFICIAL, MODE] = [1, 2, 3, 4, 5, 6].map(id);
const NAMES = { [ANA]: 'ana', [BETO]: 'beto', [CARO]: 'caro', [TROLL]: 'troll', [OFICIAL]: 'oficial', [MODE]: 'mode' };
const PREFIX = 'https://npyvbqzgcdoujfxefsdr.supabase.co/storage/v1/object/public/avatars/';
const seed = async db => { for (const [user, name] of Object.entries(NAMES)) await db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)', [user, `${name}@prueba.test`, { username: name }]); };

async function world(options = {}) {
  const db = await createDatabase({ seed, ...options });
  const calm = () => db.exec("set session_replication_role = replica; update public.comments set created_at = created_at - interval '11 seconds', updated_at = updated_at - interval '11 seconds'; set session_replication_role = origin");
  const comment = async (user, content, extra = {}) => {
    await calm();
    const row = { user_id: user, page_type: 'player', page_id: '1', content, ...extra }, keys = Object.keys(row);
    return (await db.as(user, `insert into public.comments(${keys}) values(${keys.map((_, i) => `$${i + 1}`)}) returning id`, Object.values(row)))[0].id;
  };
  const friend = (user, other, action) => db.rpc(user, 'friend_action', { p_user: other, p_action: action });
  const befriend = async (a, b) => { await friend(a, b, 'request'); await friend(b, a, 'accept'); };
  const one = async (query, params) => (await db.query(query, params)).rows[0];
  const page = (user, extra = {}) => db.rpc(user, 'get_comments', { p_page_type: 'player', p_page_id: '1', ...extra });
  return { db, calm, comment, friend, befriend, one, page };
}
const no = (promise, pattern = /permission denied|row-level security/) => assert.rejects(promise, pattern);
const roles = "insert into public.staff_roles values";

for (const close of [false, true]) test(`bloqueos: no se eluden por la API directa (${close ? 'con' : 'sin'} 09-cierre)`, async () => {
  const { db, comment, friend, befriend, page } = await world({ close });
  await db.exec(`${roles}('${OFICIAL}','admin'),('${MODE}','moderator')`);
  await befriend(BETO, TROLL); await befriend(BETO, CARO);
  await db.as(BETO, "update public.account_settings set shared_sections='{player,lineups,ratings}' where user_id=$1", [BETO]);
  await db.as(BETO, "insert into public.saved_items(user_id,item_type,item_id) values($1,'player','7')", [BETO]);
  const [lineup] = await db.as(BETO, "insert into public.saved_lineups(user_id,name,data) values($1,'Once','{}') returning id", [BETO]);
  const top = await comment(TROLL, 'Hola @beto'), under = await comment(BETO, 'respuesta', { parent_id: top });
  const third = await comment(CARO, 'tercera', { parent_id: top }), own = await comment(BETO, 'Mío');
  await comment(TROLL, 'en lo tuyo', { parent_id: own }); await db.rpc(TROLL, 'set_comment_like', { p_comment: own, p_liked: true });
  assert.ok((await db.rpc(BETO, 'get_notifications')).items.length >= 2);

  await friend(BETO, TROLL, 'block');
  // Tabla: ni por autor, ni por ID, ni por hilo, ni contando, en ninguno de los dos sentidos.
  for (const [viewer, other, hidden] of [[BETO, TROLL, top], [TROLL, BETO, own]]) {
    for (const [where, value] of [['user_id', other], ['id', hidden]]) assert.deepEqual(await db.as(viewer, `select * from public.comments where ${where} = $1`, [value]), []);
    assert.equal((await db.as(viewer, 'select count(*)::int n from public.comments where user_id = $1', [other]))[0].n, 0);
    // Funciones: listado, total, hilo, respuestas y actividad.
    const seen = await page(viewer), text = JSON.stringify(seen);
    assert.ok(!text.includes(other)); assert.ok(!seen.items.some(item => item.id === hidden));
    assert.equal(seen.total, viewer === BETO ? 1 : 2); // Lo propio y lo de terceros; nunca lo del otro ni lo que cuelga de su hilo.
    assert.equal(await db.rpc(viewer, 'get_comment_thread', { p_comment: hidden }), null);
    assert.deepEqual(await db.rpc(viewer, 'get_replies', { p_parent: hidden }), []);
    assert.deepEqual(await db.rpc(viewer, 'get_profile_comments', { p_user: other }), []);
    assert.equal((await db.rpc(viewer, 'get_notifications')).items.filter(item => item.actor.id === other).length, 0);
    assert.equal((await db.rpc(viewer, 'search_people', { p_query: NAMES[other] })).length, 0);
    assert.equal((await db.rpc(viewer, 'search_people', { p_query: NAMES[other], p_mention: true })).length, 0);
    assert.ok(!(await db.rpc(viewer, 'list_people', { p_list: 'friends' })).some(person => person.id === other));
    // Interacciones escritas directamente.
    await no(comment(viewer, 'x', { parent_id: hidden }), /relation_unavailable/);
    await no(db.rpc(viewer, 'set_comment_like', { p_comment: hidden, p_liked: true }), /relation_unavailable/);
    await no(friend(viewer, other, 'request'), /relation_unavailable|requests_closed/);
  }
  // Perfil: a quien fue bloqueado le queda la ficha pública, sin saber por qué.
  const profile = await db.rpc(TROLL, 'get_profile', { p_id: BETO });
  assert.deepEqual([profile.relation, profile.can_request, profile.friend_count, profile.show_comments, profile.shared_sections], ['none', false, 1, false, []]);
  assert.equal((await db.rpc(null, 'get_profile', { p_id: BETO })).friend_count, 1, 'la cantidad no delata el bloqueo');
  assert.deepEqual(await db.rpc(TROLL, 'get_shared_section', { p_user: BETO, p_section: 'player' }), []);
  assert.equal(await db.rpc(TROLL, 'get_shared_lineup', { p_id: lineup.id }), null);
  await no(friend(TROLL, BETO, 'request'), /requests_closed/);
  for (const user of [BETO, TROLL]) await no(db.as(user, 'select * from public.user_blocks'));
  // Una mención posterior no avisa ni queda vinculada; una respuesta de un tercero que cita, tampoco expone.
  const again = await comment(TROLL, '@beto otra vez');
  assert.equal((await db.query('select count(*)::int n from public.comment_mentions where comment_id=$1', [again])).rows[0].n, 0);
  // Un aviso que se escribió al mismo tiempo que el bloqueo no se lee ni se cuenta.
  await db.exec(`delete from public.notifications; insert into public.notifications(user_id,actor_id,kind,comment_id) values('${BETO}','${TROLL}','reply','${again}')`);
  assert.equal(await db.rpc(BETO, 'unread_notifications'), 0); assert.equal((await db.rpc(BETO, 'get_notifications')).items.length, 0);
  // El resto sigue viendo todo; moderación y cuenta oficial, también.
  assert.ok((await page(CARO)).items.some(item => item.id === top && item.replies.some(reply => reply.id === under)));
  assert.ok((await page(null)).items.some(item => item.id === top)); assert.ok(third);
  await friend(OFICIAL, TROLL, 'block');
  const notice = await comment(OFICIAL, 'Aviso oficial');
  assert.ok((await page(TROLL)).items.some(item => item.id === notice)); assert.ok(!(await page(OFICIAL)).items.some(item => item.id === top));
  assert.equal((await db.as(MODE, 'select count(*)::int n from public.comments where user_id=$1', [TROLL]))[0].n, close ? 0 : 3);
  assert.equal(await friend(BETO, TROLL, 'unblock'), 'none');
  assert.ok((await page(BETO)).items.some(item => item.id === top));
  await db.close();
});

test('después del cierre, la API directa no entrega nada ajeno', async () => {
  const { db, comment } = await world();
  await db.exec(`${roles}('${OFICIAL}','admin'),('${MODE}','moderator')`);
  await db.as(ANA, "update public.account_settings set show_comments=false where user_id=$1", [ANA]);
  const secret = await comment(ANA, 'No quiero que se listen'), gone = await comment(ANA, 'borrado');
  await db.as(ANA, "update public.comments set status='deleted' where id=$1", [gone]);
  for (const viewer of [null, BETO, MODE]) assert.deepEqual(await db.as(viewer, 'select * from public.comments where user_id=$1', [ANA]), []);
  assert.equal((await db.as(ANA, 'select * from public.comments')).length, 2); // Lo propio sigue disponible para Mi actividad.
  await db.as(ANA, "update public.comments set content='editado' where id=$1", [secret]);
  for (const viewer of [BETO, MODE]) assert.equal((await db.as(viewer, "update public.comments set status='deleted' where id=$1 returning id", [secret])).length, 0);
  await db.as(MODE, "update public.comments set status='deleted'"); // Sin filtro tampoco alcanza a los demás.
  assert.equal((await db.query('select status from public.comments where id=$1', [secret])).rows[0].status, 'visible');
  await db.as(BETO, "insert into public.comment_reports(comment_id,reporter_id,reason) values($1,$2,'spam')", [secret, BETO]);
  for (const viewer of [BETO, MODE]) { assert.deepEqual(await db.as(viewer, 'select * from public.comment_reports'), []); await db.as(viewer, "update public.comment_reports set status='dismissed'"); }
  assert.equal((await db.rpc(MODE, 'mod_list', { p_view: 'reports' })).length, 1);
  assert.deepEqual(await db.as(null, 'select * from public.staff_roles'), []); assert.deepEqual(await db.as(ANA, 'select * from public.staff_roles'), []);
  assert.equal((await db.as(MODE, 'select role from public.staff_roles'))[0].role, 'moderator');
  // Storage: no se sube, lista, cambia ni borra nada salteando la función de servidor.
  const file = `${ANA}/${id(9)}.webp`, meta = '{"mimetype":"image/webp","size":900}';
  await db.query("insert into storage.objects(bucket_id,name,metadata) values('avatars',$1,$2)", [file, meta]);
  for (const viewer of [null, ANA, BETO]) await no(db.as(viewer, "insert into storage.objects(bucket_id,name,metadata) values('avatars',$1,$2)", [`${ANA}/${id(8)}.webp`, meta]));
  assert.deepEqual(await db.as(null, 'select * from storage.objects'), []); assert.deepEqual(await db.as(BETO, 'select * from storage.objects'), []);
  assert.equal((await db.as(ANA, 'select * from storage.objects')).length, 1);
  assert.equal((await db.as(ANA, "update storage.objects set metadata='{}' returning name")).length, 0);
  assert.equal((await db.as(BETO, 'delete from storage.objects returning name')).length, 0);
  await db.close();
});

test('la lista de amigos de otra persona no se puede obtener por ningún camino', async () => {
  const { db, befriend, friend } = await world();
  await db.exec(`${roles}('${OFICIAL}','admin'),('${MODE}','moderator')`);
  // CARO es el secreto: sólo ANA y la propia CARO pueden saber que son amigas. BETO es amigo de ANA; TROLL no.
  await befriend(ANA, BETO); await befriend(ANA, CARO); await friend(ANA, TROLL, 'request');
  assert.deepEqual((await db.rpc(ANA, 'list_people', { p_list: 'friends' })).map(row => row.id).sort(), [BETO, CARO]);
  const viewers = [null, BETO, TROLL, MODE, OFICIAL];
  for (const viewer of viewers) {
    for (const table of ['friendships', 'user_blocks', 'notifications']) await no(db.as(viewer, `select * from public.${table}`));
    for (const call of ["private.friend_ids($1)", "private.are_friends($1,$1)", "private.relation($1,$1)"]) await no(db.as(viewer, `select ${call}`, [ANA]));
    await no(db.rpc(viewer, 'list_people', { p_list: 'friends', p_user: ANA }), /does not exist|no existe/); // Ni siquiera hay dónde indicar a otra persona.
    if (viewer) assert.ok(!JSON.stringify(await db.rpc(viewer, 'list_people', { p_list: 'friends' })).includes(CARO));
    else await no(db.rpc(viewer, 'list_people', { p_list: 'friends' }));
    // Todas las funciones públicas, con el ID de ANA en cada argumento posible: nunca aparece CARO.
    const list = (await db.query("select p.proname n, coalesce(p.proargnames[1:p.pronargs],'{}') a, p.proargtypes::regtype[]::text[] t from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.provolatile='s' and has_function_privilege($1,p.oid,'execute')", [viewer ? 'authenticated' : 'anon'])).rows;
    assert.ok(list.length > 5);
    for (const { n, a, t } of list) for (const text of ['friends', 'ana', 'player', 'log', 'incoming']) {
      const args = {}; a.forEach((arg, index) => { if (t[index] === 'uuid') args[arg] = ANA; if (t[index] === 'text') args[arg] = text; if (t[index] === 'boolean') args[arg] = true; });
      const answer = await db.rpc(viewer, n, args).catch(() => null);
      if (n !== 'search_people') assert.ok(!JSON.stringify(answer).includes(CARO), `${n} ${text}`);
      else for (const person of answer || []) assert.ok(person.id !== CARO || !person.friend && person.relation === 'none', 'buscar no revela amistades ajenas');
    }
    const profile = await db.rpc(viewer, 'get_profile', { p_id: ANA });
    assert.equal(profile.friend_count, 2); assert.ok(!Object.keys(profile).some(key => /friends_|_ids$/.test(key) && key !== 'fan_team_ids'));
  }
  assert.equal((await db.query("select count(*)::int n from information_schema.columns where column_name='friends_visibility'")).rows[0].n, 0);
  await db.close();
});

test('moderación: nadie deshace lo que le moderaron y lo borrado por su autor sale de la lista', async () => {
  const { db, comment } = await world();
  await db.exec(`${roles}('${OFICIAL}','admin'),('${MODE}','moderator')`);
  const mine = await comment(MODE, 'de quien modera');
  await db.rpc(OFICIAL, 'mod_set_comment', { p_comment: mine, p_status: 'hidden' });
  await no(db.rpc(MODE, 'mod_set_comment', { p_comment: mine, p_status: 'visible' }), /restaurar/);
  await no(db.as(MODE, "update public.comments set status='visible' where id=$1", [mine]), /restaurar/);
  await db.rpc(OFICIAL, 'mod_set_comment', { p_comment: mine, p_status: 'visible' });
  const gone = await comment(ANA, 'me arrepentí');
  await db.as(BETO, "insert into public.comment_reports(comment_id,reporter_id,reason) values($1,$2,'spam')", [gone, BETO]);
  assert.equal((await db.rpc(MODE, 'mod_list', { p_view: 'reports' })).length, 1);
  await db.as(ANA, "update public.comments set status='deleted' where id=$1", [gone]);
  assert.equal((await db.rpc(MODE, 'mod_list', { p_view: 'reports' })).length, 0);
  // Un aviso de amistad que se repite días después vuelve arriba, sin duplicarse.
  await db.exec(`insert into public.notifications(user_id,actor_id,kind,created_at,read_at) values('${ANA}','${CARO}','friend_accepted',now()-interval '3 days',now()),('${ANA}','${BETO}','friend_accepted',now()-interval '2 days',now())`);
  for (let n = 0; n < 2; n += 1) await db.exec(`select private.notify('${ANA}','${CARO}','friend_accepted')`);
  const { items, unread } = await db.rpc(ANA, 'get_notifications'); assert.deepEqual([items.map(item => item.actor.username), unread], [['caro', 'beto'], 1]);
  await db.close();
});

test('superficie: funciones y permisos exactos de cada rol', async () => {
  const { db } = await world();
  const callable = async (role, schema) => (await db.query(`select p.proname as n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname=$1 and has_function_privilege($2,p.oid,'execute') order by 1`, [schema, role])).rows.map(row => row.n);
  const open = ['get_comment_thread', 'get_comments', 'get_profile', 'get_profile_comments', 'get_replies', 'get_shared_lineup', 'get_shared_section'];
  assert.deepEqual(await callable('anon', 'public'), open);
  assert.deepEqual(await callable('authenticated', 'public'), [...open, 'avatar_cleanup_ready', 'friend_action', 'get_activity_counts', 'get_notifications', 'list_people', 'mark_notifications_read',
    'mod_dismiss_reports', 'mod_list', 'mod_restrict_user', 'mod_set_comment', 'search_people', 'set_comment_like', 'unread_notifications'].sort());
  assert.deepEqual(await callable('anon', 'private'), []);
  assert.deepEqual(await callable('authenticated', 'private'), ['avatar_can_delete', 'hidden_authors', 'is_admin', 'is_staff']);
  // Toda función con privilegios fija search_path y toda tabla pública tiene RLS.
  assert.deepEqual((await db.query("select p.proname from pg_proc p join pg_namespace s on s.oid=p.pronamespace where p.prosecdef and s.nspname in ('public','private') and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')")).rows, []);
  assert.deepEqual((await db.query("select relname from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname in ('public','private') and relkind='r' and not relrowsecurity")).rows, []);
  // Valores hostiles: se tratan como datos.
  for (const text of ["'; drop table public.comments; --", '%', '_', '\\', '@', 'a'.repeat(5000)]) assert.ok(Array.isArray(await db.rpc(ANA, 'search_people', { p_query: text })));
  for (const [name, args] of [['get_comments', { p_page_type: 'player', p_page_id: '1', p_sort: "x'; --", p_limit: 100000 }], ['get_replies', { p_parent: id(9), p_offset: -5 }], ['get_shared_section', { p_user: ANA, p_section: 'email' }]]) await db.rpc(null, name, args);
  await db.close();
});

test('límites de frecuencia y de almacenamiento, también sin pasar por la web', async () => {
  const { db, comment, one } = await world();
  const target = await comment(ANA, 'base');
  // Editar una y otra vez no sirve para inundar de avisos.
  await no((async () => { for (let n = 0; n < 70; n += 1) await db.as(ANA, 'update public.comments set content=$1 where id=$2', [`edición ${n}`, target]); })(), /rate_limited/);
  await db.exec(`insert into private.rate_counters(user_id,action,hits) values('${CARO}','mention',60)`);
  await comment(CARO, 'Hola @beto');
  assert.equal((await one("select count(*)::int n from public.notifications where user_id=$1", [BETO])).n, 0);
  await no((async () => { for (let n = 0; n < 65; n += 1) await comment(BETO, `spam ${n}`); })(), /rate_limited/);
  assert.equal((await one('select count(*)::int n from public.comments where user_id=$1', [BETO])).n, 60);
  await no(db.as(ANA, "insert into public.saved_lineups(user_id,name,data) values($1,'x',jsonb_build_object('a',repeat('x',2200000)))", [ANA]), /storage_limit/);
  const [small] = await db.as(ANA, "insert into public.saved_lineups(user_id,name,data) values($1,'x','{}') returning id", [ANA]);
  await no(db.as(ANA, "update public.saved_lineups set data=jsonb_build_object('a',repeat('x',2200000)) where id=$1", [small.id]), /storage_limit/);
  await no(db.as(ANA, "insert into public.saved_lineups(user_id,name,data) select $1,'x','{}' from generate_series(1,101)", [ANA]), /storage_limit/);
  await no(db.as(ANA, "insert into public.saved_items(user_id,item_type,item_id) select $1,'player',g::text from generate_series(1,5001) g", [ANA]), /storage_limit/);
  await db.as(ANA, "insert into public.saved_items(user_id,item_type,item_id) select $1,'player',g::text from generate_series(1,300) g", [ANA]);
  for (let n = 0; n < 10; n += 1) assert.ok(await db.rpc('servidor', 'avatar_change_gate', { p_user: ANA }));
  assert.equal(await db.rpc('servidor', 'avatar_change_gate', { p_user: ANA }), null);
  await no(db.rpc(ANA, 'avatar_change_gate', { p_user: BETO })); await no(db.rpc(ANA, 'account_prepare_deletion', { p_user: BETO }));
  await db.close();
});

test('eliminar una cuenta: respeta a los demás y no deja datos personales', async () => {
  const { db, comment, befriend, friend, one, page } = await world();
  await db.exec(`${roles}('${MODE}','moderator')`);
  await befriend(ANA, BETO); await friend(CARO, ANA, 'request'); await friend(ANA, TROLL, 'block');
  const alone = await comment(ANA, 'sin respuestas');
  const mine = await comment(ANA, 'sólo me respondo yo'); await comment(ANA, 'yo misma', { parent_id: mine });
  const talk = await comment(ANA, 'con respuestas @beto'), reply = await comment(BETO, 'respuesta de beto', { parent_id: talk });
  const others = await comment(CARO, 'hilo de caro'), nested = await comment(ANA, 'mi respuesta', { parent_id: others });
  const answer = await comment(BETO, 'te contesto @ana', { parent_id: others, reply_to_id: nested });
  const quiet = await comment(ANA, 'nadie sigue', { parent_id: others });
  const already = await comment(ANA, 'ya borrado'); await comment(BETO, 'quedé', { parent_id: already });
  await db.as(ANA, "update public.comments set status='deleted' where id=$1", [already]);
  const hidden = await comment(ANA, 'texto ofensivo'); await comment(BETO, 'qué feo', { parent_id: hidden });
  await db.as(BETO, "insert into public.comment_reports(comment_id,reporter_id,reason) values($1,$2,'spam')", [hidden, BETO]);
  await db.rpc(MODE, 'mod_set_comment', { p_comment: hidden, p_status: 'hidden' });
  await db.rpc(ANA, 'set_comment_like', { p_comment: reply, p_liked: true }); await db.rpc(BETO, 'set_comment_like', { p_comment: talk, p_liked: true });
  await db.as(ANA, "insert into public.saved_items(user_id,item_type,item_id) values($1,'player','7')", [ANA]);
  await db.as(ANA, "insert into public.ratings(user_id,item_type,item_id,rating) values($1,'tactic','x',5)", [ANA]);
  const file = `${ANA}/${id(9)}.webp`;
  await db.query("insert into storage.objects(bucket_id,name,metadata) values('avatars',$1,'{\"mimetype\":\"image/webp\",\"size\":900}')", [file]);
  await db.as(ANA, 'update public.profiles set avatar_url=$1 where id=$2', [PREFIX + file, ANA]);
  await db.as(ANA, "insert into public.saved_lineups(user_id,name,data) values($1,'x',$2)", [ANA, JSON.stringify({ photo: PREFIX + file })]);

  // Simulación: informa y no toca nada. Después, los mismos pasos que eliminar_cuenta.py.
  const plan = await db.rpc('servidor', 'account_prepare_deletion', { p_user: ANA });
  assert.deepEqual([plan.exists, plan.files, plan.kept_as_deleted], [true, [file], 4]);
  assert.equal((await one('select avatar_url from public.profiles where id=$1', [ANA])).avatar_url, PREFIX + file);
  assert.deepEqual(await db.rpc('servidor', 'account_pending_files'), []);
  await no(db.as('servidor', 'delete from storage.objects where name=$1', [file]), /referenciado/);
  await db.exec(`delete from auth.users where id='${ANA}'`);
  assert.deepEqual(await db.rpc('servidor', 'account_pending_files'), [file]);
  await db.as('servidor', 'delete from storage.objects where name=$1', [file]);
  // La anotación se retira sola un día después de no quedar archivos.
  await db.rpc('servidor', 'account_pending_files'); assert.equal((await one('select count(*)::int n from private.deleted_accounts')).n, 1);
  await db.exec("update private.deleted_accounts set deleted_at = now() - interval '25 hours'");
  await db.rpc('servidor', 'account_pending_files');

  // Ni una referencia a la cuenta en ninguna tabla, columna o JSON.
  const tables = (await db.query("select format('%I.%I', s.nspname, c.relname) t from pg_class c join pg_namespace s on s.oid=c.relnamespace where c.relkind='r' and s.nspname in ('public','private','auth','storage')")).rows;
  for (const { t } of tables) assert.equal((await one(`select count(*)::int n from ${t} r where strpos(to_jsonb(r)::text, '${ANA}') > 0`)).n, 0, t);
  assert.equal((await db.query("select * from public.moderation_log where note <> ''")).rows.length, 0);
  // Los hilos siguen, con el lugar marcado y el texto de los demás intacto.
  const rows = (await db.query('select id, user_id, status, content from public.comments')).rows, find = key => rows.find(row => row.id === key);
  for (const key of [talk, nested, already, hidden]) assert.deepEqual(find(key), { id: key, user_id: null, status: 'deleted', content: '' });
  for (const key of [alone, mine, quiet]) assert.equal(find(key), undefined);
  assert.equal(find(reply).content, 'respuesta de beto'); assert.equal(find(answer).content, 'te contesto @ana');
  assert.equal((await one('select like_count from public.comments where id=$1', [reply])).like_count, 0);
  const shown = await page(BETO), thread = shown.items.find(item => item.id === talk);
  assert.deepEqual([thread.author, thread.content, thread.like_count, thread.replies.map(item => item.content)], [null, '', 0, ['respuesta de beto']]);
  assert.deepEqual((await page(null, { p_sort: 'likes' })).items.length, shown.items.length);
  await db.rpc(BETO, 'get_comment_thread', { p_comment: answer });
  await no(comment(CARO, 'le respondo a nadie', { parent_id: talk }), /comentario principal visible/);
  // Se va también quien respondía: desaparecen los lugares vacíos y queda lo de caro.
  await db.exec(`delete from auth.users where id='${BETO}'`);
  assert.deepEqual((await db.query('select id from public.comments')).rows.map(row => row.id), [others]);
  await db.exec(`delete from auth.users where id in ('${CARO}','${TROLL}','${MODE}')`);
  assert.equal((await one('select count(*)::int n from public.comments')).n, 0);
  assert.equal((await one('select count(*)::int n from public.moderation_log')).n, 1); // La acción queda, sin datos de nadie.
  await no(db.exec(`insert into public.comments(page_type,page_id,content) values('player','1','sin autor')`), /iniciar sesión|author/);
  await db.close();
});

const official = (user, rest = '') => sql('comunidad/07-administrador.sql').replace("'PEGAR_ACA_EL_ID'", `'${user}'${rest}`);
const attempt = async (db, script, pattern) => { await no(db.exec(script), pattern); await db.exec('rollback'); };
test('una sola cuenta oficial, asignada por ID y sin tocar otros permisos en silencio', async () => {
  const { db, one } = await world();
  const staff = async () => (await db.query('select user_id, role from public.staff_roles order by role, user_id')).rows.map(row => `${NAMES[row.user_id]}:${row.role}`);
  await db.exec(`${roles}('${OFICIAL}','moderator'),('${MODE}','moderator'),('${CARO}','admin')`);
  await attempt(db, sql('comunidad/07-administrador.sql'), /uuid/); // Sin reemplazar el marcador no aplica nada.
  assert.equal((await one("select to_regprocedure('private.assign_official_admin(uuid,uuid,text)') f")).f, null);
  await attempt(db, official(OFICIAL), /Ya hay 1 cuenta/);
  await attempt(db, official(id(9)), /no corresponde/);
  await attempt(db, official(OFICIAL, `, '${BETO}'`), /Ya hay 1 cuenta/); // El ID a reemplazar tiene que coincidir.
  assert.deepEqual(await staff(), ['caro:admin', 'oficial:moderator', 'mode:moderator']);
  await db.exec(official(OFICIAL, `, '${CARO}', 'moderator'`));
  await db.exec(official(OFICIAL)); // Repetible.
  assert.deepEqual(await staff(), ['oficial:admin', 'caro:moderator', 'mode:moderator']);
  assert.deepEqual((await db.query('select action, note from public.moderation_log order by id')).rows, [{ action: 'admin_replaced', note: 'moderator' }, { action: 'admin_assigned', note: 'moderator' }]);
  // Nadie más llega a ser administrador, ni con la clave de servicio ni escribiendo la tabla.
  for (const user of [OFICIAL, MODE, ANA, null, 'servidor']) {
    await no(db.as(user, `${roles}('${ANA}','admin')`)); await no(db.as(user, "update public.staff_roles set role='admin'"));
    await no(db.as(user, 'delete from public.staff_roles')); await no(db.as(user, `select private.assign_official_admin('${ANA}')`));
  }
  await no(db.exec(`${roles}('${ANA}','admin')`), /official_admin_protected/);
  await no(db.exec(`update public.staff_roles set role='moderator' where user_id='${OFICIAL}'`), /official_admin_protected/);
  await no(db.exec(`delete from auth.users where id='${OFICIAL}'`), /official_admin_protected/);
  await no(db.rpc('servidor', 'account_prepare_deletion', { p_user: OFICIAL }), /official_admin_protected/);
  await no(db.exec(`set laqp.admin_change='on'; ${roles}('${ANA}','admin')`), /staff_roles_single_admin/); await db.exec("reset laqp.admin_change");
  await db.exec(`${roles}('${ANA}','moderator'); delete from public.staff_roles where user_id='${ANA}'`); // Moderadores: como siempre.
  await db.exec(`update public.profiles set username='otro_nombre' where id='${OFICIAL}'; update auth.users set email='otro@prueba.test' where id='${OFICIAL}'`);
  assert.equal((await db.rpc(null, 'get_profile', { p_id: OFICIAL })).role, 'admin'); // No depende del nombre ni del correo.
  await db.exec(sql('comunidad/99-reversion.sql'));
  assert.deepEqual(await staff(), ['caro:admin', 'oficial:moderator', 'mode:moderator']);
  await db.close();
});

// Foto completa del catálogo: funciones, triggers, políticas, permisos, restricciones, índices, columnas, bucket y roles.
async function catalog(db) {
  const list = async query => (await db.query(query)).rows.map(row => row.x);
  const own = "in ('public','private','storage','auth')";
  return [
    ...await list(`select 'función ' || p.oid::regprocedure || md5(pg_get_functiondef(p.oid)) || coalesce((select string_agg(a::text, ',' order by a::text) from unnest(p.proacl) a), '') x from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname ${own}`),
    ...await list(`select 'trigger ' || t.tgrelid::regclass || ' ' || pg_get_triggerdef(t.oid) x from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace s on s.oid=c.relnamespace where not t.tgisinternal and s.nspname ${own}`),
    ...await list(`select 'política ' || to_jsonb(p)::text x from pg_policies p where schemaname ${own}`),
    ...await list(`select 'permiso ' || c.oid::regclass || ' ' || a::text x from pg_class c join pg_namespace s on s.oid=c.relnamespace, unnest(c.relacl) a where s.nspname ${own} and c.relkind='r'`),
    ...await list(`select 'permiso ' || t.attrelid::regclass || '.' || t.attname || ' ' || a::text x from pg_attribute t join pg_class c on c.oid=t.attrelid join pg_namespace s on s.oid=c.relnamespace, unnest(t.attacl) a where s.nspname ${own}`),
    ...await list(`select 'restricción ' || r.conrelid::regclass || ' ' || r.conname || ' ' || pg_get_constraintdef(r.oid) x from pg_constraint r join pg_namespace s on s.oid=r.connamespace where s.nspname ${own} and r.contype <> 'n'`),
    ...await list(`select 'índice ' || indexdef x from pg_indexes where schemaname ${own}`),
    ...await list(`select 'columna ' || table_schema || '.' || table_name || '.' || column_name || ' ' || data_type || is_nullable || coalesce(column_default,'') x from information_schema.columns where table_schema ${own}`),
    ...await list("select 'bucket ' || to_jsonb(b)::text x from storage.buckets b"), ...await list("select 'rol ' || to_jsonb(r)::text x from public.staff_roles r"),
  ].sort();
}
const added = (before, now) => now.filter(item => !before.includes(item));
// Las consultas que hace la web publicada hoy (js/comments.js, public-profile.js y account-features.js de esa versión).
async function oldSite(w, users) {
  const { db, comment } = w;
  const [a, b] = users;
  const top = await comment(a, 'web anterior', { page_id: 'vieja' }), reply = await comment(b, 'respuesta', { page_id: 'vieja', parent_id: top });
  for (const viewer of [null, a, b]) {
    const rows = await db.as(viewer, "select c.id, c.user_id, c.page_type, c.page_id, c.parent_id, c.content, c.status, c.created_at, c.updated_at, p.username, p.display_name, p.avatar_url from public.comments c left join public.profiles p on p.id=c.user_id where page_id='vieja' and c.status in ('visible','deleted')");
    assert.ok([top, reply].every(key => rows.some(row => row.id === key && row.username)));
    assert.equal((await db.as(viewer, 'select id,username,display_name,avatar_url,bio,created_at from public.profiles where id=$1', [a])).length, 1);
    await db.as(viewer, 'select role from public.staff_roles where user_id=$1', [a]);
  }
  await db.as(a, "update public.comments set content='editado' where id=$1", [top]);
  await db.as(b, "insert into public.comment_reports(comment_id,reporter_id,reason) values($1,$2,'spam')", [top, b]);
  await db.as(MODE, "select r.id, r.reason, c.content from public.comment_reports r join public.comments c on c.id=r.comment_id where r.status='pending'").then(rows => assert.ok(rows.length));
  await db.as(MODE, "update public.comment_reports set status='dismissed' where comment_id=$1", [top]);
  await db.as(b, "update public.comments set status='deleted' where id=$1", [reply]);
  await db.as(a, "insert into public.saved_items(user_id,item_type,item_id) values($1,'player','web') on conflict do nothing", [a]);
  await db.as(a, 'update public.profiles set bio=$1 where id=$2', ['bio', a]);
  // La foto va siempre a <id>/avatar.webp, reemplazando la anterior (upsert), sin achicar: hasta 2 MB.
  const file = `${a}/avatar.webp`, bucket = (await db.query("select * from storage.buckets where id='avatars'")).rows[0];
  assert.ok(bucket.file_size_limit > 1000000 && bucket.allowed_mime_types.includes('image/webp'));
  for (const size of [900000, 1200000]) {
    await db.as(a, "insert into storage.objects(bucket_id,name,metadata) values('avatars',$1,$2) on conflict (name) do update set metadata=excluded.metadata, updated_at=now()", [file, JSON.stringify({ mimetype: 'image/webp', size })]);
    assert.equal((await db.as(a, 'update public.profiles set avatar_url=$1 where id=$2 returning id', [PREFIX + file, a])).length, 1);
  }
  assert.equal((await db.as(a, 'select metadata from storage.objects where name=$1', [file]))[0].metadata.size, 1200000);
  await db.as(a, 'update public.profiles set avatar_url=null where id=$1', [a]);
  assert.equal((await db.as(a, 'delete from storage.objects where name=$1 returning name', [file])).length, 1);
}
const close = db => db.exec(sql('comunidad/09-cierre.sql'));

test('ciclo completo: migrar, revertir, reaplicar y volver a revertir', async () => {
  const w = await world({ migrate: false });
  const { db, comment, befriend, friend, one } = w;
  // Producción puede no coincidir con el repositorio: definición, límites, permisos y roles propios.
  await db.exec(sql('schema.sql').match(/create or replace function private\.validate_comment_insert[\s\S]*?\$\$;/)[0].replace("interval '10 seconds'", "interval '9 seconds'"));
  await db.exec(`update storage.buckets set file_size_limit=1234567; grant select (bio) on public.profiles to service_role; ${roles}('${MODE}','moderator'),('${OFICIAL}','moderator')`);
  await oldSite(w, [ANA, BETO]);
  const before = await catalog(db);
  await applyCommunity(db); await db.exec(official(OFICIAL));
  await oldSite(w, [CARO, BETO]); // La web publicada hoy sigue andando con la migración aplicada y antes del cierre.
  await applyCommunity(db); await close(db); await close(db); // Repetir no pisa la foto del estado anterior.
  const migrated = await catalog(db);
  assert.deepEqual(migrated.filter(item => item.startsWith('bucket ')), before.filter(item => item.startsWith('bucket ')), 'el SQL no toca los límites del bucket');
  await db.as(ANA, "update public.profiles set fan_team_ids='{101}' where id=$1", [ANA]);
  await befriend(ANA, BETO); await friend(ANA, TROLL, 'block');
  const liked = await comment(ANA, 'me gusta'), kept = await comment(BETO, 'otro'), talk = await comment(CARO, 'se va'); await comment(ANA, 'queda', { parent_id: talk });
  await db.rpc(BETO, 'set_comment_like', { p_comment: liked, p_liked: true }); await db.rpc(ANA, 'set_comment_like', { p_comment: kept, p_liked: true });
  await db.exec(`delete from auth.users where id='${CARO}'`);
  const count = () => one("select (select count(*)::int from auth.users) u, (select count(*)::int from public.profiles) p, (select count(*)::int from public.comments) c, (select count(*)::int from public.saved_items) s, (select count(*)::int from public.friendships) f, (select count(*)::int from public.comment_likes) l, (select count(*)::int from public.user_blocks) b");
  const data = await count();

  await db.exec(sql('comunidad/98-reabrir.sql'));
  await oldSite(w, [ANA, BETO]); const mid = await count(); assert.equal(mid.p, data.p);
  await db.exec(sql('comunidad/99-reversion.sql'));
  assert.deepEqual(await count(), mid, 'la reversión no borra nada');
  const reverted = await catalog(db);
  assert.deepEqual(added(reverted, before).filter(item => !/comments\.user_id|NOT NULL user_id/.test(item)), [], 'todo lo anterior volvió');
  const extra = added(before, reverted).filter(item => !/(user_blocks|user_restrictions|notifications|friendships|comment_likes|comment_mentions|moderation_log|rate_counters|fan_team|national_team|like_count|reply_to_id|shared_sections|show_comments|deleted_accounts|friend_requests|muted_notifications|account_settings_community)/.test(item));
  assert.deepEqual(extra, ['columna public.comments.user_id uuidYES'], 'sólo quedan los datos de la comunidad, sin uso');
  await no(db.as(ANA, "update public.profiles set fan_team_ids='{1}' where id=$1", [ANA]));
  assert.equal((await one('select count(*)::int n from public.comments where user_id is null')).n, 2);
  await oldSite(w, [ANA, BETO]);
  await attempt(db, sql('comunidad/99-reversion.sql'), /ya se revirtió/);
  await db.as(ANA, "update public.comments set status='deleted' where id=$1", [liked]); // Cambios hechos con la web anterior.

  await applyCommunity(db); await db.exec(official(OFICIAL)); await close(db);
  const lasting = item => !/^rol |^restricción public.comments comments_author/.test(item);
  assert.deepEqual(added(migrated, await catalog(db)).filter(lasting), []); assert.deepEqual(added(await catalog(db), migrated).filter(lasting), []);
  assert.equal((await db.rpc(ANA, 'get_profile', { p_id: BETO })).relation, 'friends'); // Los datos de la comunidad vuelven.
  assert.deepEqual((await db.rpc(ANA, 'get_profile', { p_id: ANA })).fan_team_ids, ['101']);
  assert.equal((await one('select count(*)::int n from public.comment_likes where comment_id=$1', [liked])).n, 0);
  assert.equal((await one('select count(*)::int n from public.comments c where like_count <> (select count(*) from public.comment_likes l where l.comment_id=c.id)')).n, 0);

  // Abandono definitivo: exige revertir antes y confirmar por escrito. La base queda como al principio.
  const wipe = sql('comunidad/99b-borrar-datos.sql'), confirmed = `set laqp.confirmar = 'BORRAR DATOS DE COMUNIDAD';\n${wipe}`;
  await attempt(db, confirmed, /Primero hay que ejecutar/);
  await db.exec(sql('comunidad/98-reabrir.sql')); await db.exec(sql('comunidad/99-reversion.sql'));
  await db.exec('reset laqp.confirmar'); await attempt(db, wipe, /Falta la confirmación/);
  await db.exec(confirmed);
  assert.deepEqual(added(before, await catalog(db)), ['columna public.comments.user_id uuidYES']);
  assert.deepEqual(added(await catalog(db), before).filter(item => !/comments\.user_id/.test(item)), []);
  await oldSite(w, [ANA, BETO]);
  await db.close();
});

test('reversión de una migración aplicada a medias, y sin cuentas eliminadas', async () => {
  for (const until of [1, 3, 5, 7]) {
    const { db } = await world({ migrate: false });
    const before = await catalog(db);
    for (const name of ['01-base', '02-notificaciones', '03-amistades', '04-comentarios', '05-moderacion', '06-avatares', '08-cuentas'].slice(0, until)) await db.exec(sql(`comunidad/${name}.sql`));
    await db.exec(sql('comunidad/99-reversion.sql'));
    assert.deepEqual(added(await catalog(db), before), [], `hasta el paso ${until}`);
    await db.exec(`set laqp.confirmar = 'BORRAR DATOS DE COMUNIDAD';\n${sql('comunidad/99b-borrar-datos.sql')}`);
    assert.deepEqual(await catalog(db), before);
    await db.close();
  }
});
