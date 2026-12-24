/* Migraciones de la comunidad sobre PostgreSQL real y aislado, con varias cuentas de prueba. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createDatabase, applyCommunity, sql } = require('./comunidad-db.cjs');
const id = n => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [ANA, BETO, CARO, DANI, OFICIAL, MODE, TROLL] = [1, 2, 3, 4, 5, 6, 7].map(id);
const names = { [ANA]: 'ana', [BETO]: 'beto', [CARO]: 'caro.9', [DANI]: 'dani', [OFICIAL]: 'cuenta_oficial', [MODE]: 'mode', [TROLL]: 'troll' };
let db, oldComment;

// Los límites por tiempo se corren hacia atrás para no esperar.
const rest = () => db.exec("update public.comments set created_at = created_at - interval '1 minute', updated_at = updated_at - interval '1 minute' where false; alter table public.comments disable trigger user; update public.comments set created_at = created_at - interval '11 seconds', updated_at = updated_at - interval '11 seconds'; alter table public.comments enable trigger user;");
async function comment(user, content, extra = {}) {
  await rest();
  const row = { user_id: user, page_type: 'player', page_id: '7511', content, ...extra };
  const keys = Object.keys(row);
  const [saved] = await db.as(user, `insert into public.comments(${keys}) values(${keys.map((_, i) => `$${i + 1}`)}) returning id`, Object.values(row));
  return saved.id;
}
const friend = (user, other, action) => db.rpc(user, 'friend_action', { p_user: other, p_action: action });
const inbox = async user => (await db.rpc(user, 'get_notifications')).items;
const denied = (promise, pattern = /permission denied|row-level security/) => assert.rejects(promise, pattern);

before(async () => {
  db = await createDatabase({ migrate: false, async seed(database) {
    for (const [user, name] of Object.entries(names)) await database.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)', [user, `${name}@prueba.test`, { username: name, display_name: name.toUpperCase() }]);
  } });
  // Datos anteriores a la migración: tienen que quedar intactos.
  oldComment = await comment(ANA, 'Comentario anterior con @beto');
  await db.as(ANA, "insert into public.saved_items(user_id,item_type,item_id) values($1,'player','7511')", [ANA]);
  await db.as(ANA, "insert into public.ratings(user_id,item_type,item_id,rating) values($1,'tactic','brasil-1982',5)", [ANA]);
  await db.as(ANA, "insert into public.saved_lineups(user_id,name,data) values($1,'Mi once','{\"a\":1}')", [ANA]);
  await applyCommunity(db);
  await applyCommunity(db); // Se puede repetir.
  await db.exec(`insert into public.staff_roles values('${OFICIAL}','admin'),('${MODE}','moderator')`);
});
after(() => db.close());

test('conserva los datos y completa la configuración', async () => {
  const [counts] = (await db.query(`select (select count(*)::int from public.profiles) p, (select count(*)::int from public.comments) c,
    (select count(*)::int from public.saved_items) s, (select count(*)::int from public.ratings) r, (select count(*)::int from public.saved_lineups) l, (select count(*)::int from public.account_settings) a`)).rows;
  assert.deepEqual(counts, { p: 7, c: 1, s: 1, r: 1, l: 1, a: 7 });
  const [row] = (await db.query('select content, like_count from public.comments where id=$1', [oldComment])).rows;
  assert.deepEqual(row, { content: 'Comentario anterior con @beto', like_count: 0 });
});

test('tablas nuevas cerradas y sin escalada de privilegios', async () => {
  for (const table of ['user_blocks', 'user_restrictions', 'notifications', 'friendships', 'comment_likes', 'comment_mentions', 'moderation_log']) {
    await denied(db.as(ANA, `select * from public.${table}`));
    await denied(db.as(null, `select * from public.${table}`));
    await denied(db.as(ANA, `delete from public.${table}`));
  }
  await denied(db.as(ANA, `insert into public.staff_roles values('${ANA}','admin')`));
  await denied(db.as(MODE, `update public.staff_roles set role='admin' where user_id='${MODE}'`));
  await denied(db.as(ANA, `delete from public.staff_roles`));
  await denied(db.as(ANA, `update public.comments set like_count=999 where id='${oldComment}'`));
  await denied(db.as(ANA, `insert into public.comments(user_id,page_type,page_id,content,like_count) values('${ANA}','player','1','x',50)`));
  await denied(db.as(ANA, `update public.account_settings set username_changed_at=null where user_id='${ANA}'`));
  await denied(db.as(ANA, 'select * from private.rate_counters'));
  for (const call of ['private.notify($1,$1,\'mention\')', 'private.friend_ids($1)', 'private.user_card($1)', 'private.role_of($1)']) await denied(db.as(ANA, `select ${call}`, [BETO]));
  for (const [name, args] of [['mod_list', { p_view: 'reports' }], ['mod_set_comment', { p_comment: oldComment, p_status: 'hidden' }], ['mod_restrict_user', { p_user: BETO, p_hours: 1 }], ['mod_dismiss_reports', { p_comment: oldComment }]]) {
    await denied(db.rpc(ANA, name, args), /staff_only/);
    await denied(db.rpc(null, name, args));
  }
  for (const [name, args] of [['friend_action', { p_user: ANA, p_action: 'request' }], ['search_people', { p_query: 'ana' }], ['get_notifications', {}], ['set_comment_like', { p_comment: oldComment, p_liked: true }]]) await denied(db.rpc(null, name, args));
});

test('perfil: identidad pública, correo y ajustes privados', async () => {
  await db.as(ANA, "update public.profiles set fan_team_ids='{101,109}', national_team_id='9' where id=$1", [ANA]);
  await assert.rejects(db.as(ANA, "update public.profiles set fan_team_ids='{1,2,3}' where id=$1", [ANA]), /fan_teams/);
  await assert.rejects(db.as(ANA, "update public.profiles set fan_team_ids='{1,1}' where id=$1", [ANA]), /fan_teams/);
  await assert.rejects(db.as(ANA, "update public.profiles set fan_team_ids=array['<b>'] where id=$1", [ANA]), /fan_teams/);
  await assert.rejects(db.as(ANA, "update public.profiles set national_team_id='x' where id=$1", [ANA]), /national_team/);
  assert.equal((await db.as(BETO, "update public.profiles set bio='hackeado' where id=$1 returning id", [ANA])).length, 0);
  const profile = await db.rpc(null, 'get_profile', { p_username: '@ANA' });
  assert.deepEqual(profile.fan_team_ids, ['101', '109']);
  assert.equal(profile.relation, 'guest');
  assert.ok(!JSON.stringify(profile).includes('prueba.test'));
  assert.equal(await db.rpc(null, 'get_profile', { p_username: 'nadie' }), null);
  assert.equal((await db.as(BETO, 'select * from public.account_settings')).length, 1);
  assert.equal((await db.as(BETO, "update public.account_settings set shared_sections='{player}' where user_id=$1 returning user_id", [ANA])).length, 0);
  await assert.rejects(db.as(ANA, "update public.account_settings set shared_sections='{email}' where user_id=$1", [ANA]), /community/);
});

test('nombres reservados para la cuenta oficial', async () => {
  for (const name of ['laqp', 'L.A.q.P', 'laqp_oficial', 'admin', 'soporte1']) await assert.rejects(db.as(BETO, 'update public.profiles set username=$1 where id=$2', [name, BETO]), /username_reserved/);
  await db.as(OFICIAL, "update public.profiles set username='laqp' where id=$1", [OFICIAL]);
  await db.query("insert into auth.users(id,raw_user_meta_data) values($1,$2)", [id(8), { username: 'laqp_soporte' }]);
  assert.match((await db.query('select username::text from public.profiles where id=$1', [id(8)])).rows[0].username, /^usuario_/);
});

test('amistades: ciclo completo sin duplicados', async () => {
  await assert.rejects(friend(ANA, ANA, 'request'), /self_relation/);
  assert.equal(await friend(ANA, BETO, 'request'), 'outgoing');
  assert.equal(await friend(ANA, BETO, 'request'), 'outgoing');
  assert.equal((await inbox(BETO)).filter(item => item.kind === 'friend_request').length, 1);
  await assert.rejects(friend(ANA, BETO, 'accept'), /request_not_found/); // Nadie acepta su propia solicitud.
  assert.deepEqual((await db.rpc(BETO, 'list_people', { p_list: 'incoming' })).map(x => x.username), ['ana']);
  assert.deepEqual((await db.rpc(ANA, 'list_people', { p_list: 'outgoing' })).map(x => x.username), ['beto']);
  assert.equal(await friend(BETO, ANA, 'accept'), 'friends');
  assert.equal((await inbox(BETO)).length, 0);
  assert.deepEqual((await inbox(ANA)).map(x => [x.kind, x.actor.username]), [['friend_accepted', 'beto']]);
  assert.equal((await db.query('select count(*)::int n from public.friendships')).rows[0].n, 1);
  assert.equal((await db.rpc(BETO, 'get_profile', { p_id: ANA })).friend_count, 1);
  assert.deepEqual((await db.rpc(ANA, 'list_people', { p_list: 'friends' })).map(x => x.username), ['beto']);
  assert.equal(await friend(ANA, BETO, 'remove'), 'none');
  assert.equal(await friend(BETO, ANA, 'request'), 'outgoing');
  assert.equal(await friend(ANA, BETO, 'request'), 'friends'); // Solicitudes cruzadas.
});

test('rechazar, cancelar y cerrar solicitudes', async () => {
  await friend(CARO, ANA, 'request');
  assert.equal(await friend(ANA, CARO, 'decline'), 'none');
  assert.equal(await friend(CARO, ANA, 'request'), 'outgoing'); // No insiste ni se entera.
  // A los 30 días deja de figurar como enviada y puede volver a pedirla.
  assert.equal((await db.rpc(CARO, 'list_people', { p_list: 'outgoing' })).length, 1);
  await db.exec("begin; update public.friendships set decided_at = now() - interval '31 days' where status='declined'");
  const later = await db.rpc(CARO, 'get_profile', { p_id: ANA });
  assert.deepEqual([later.relation, later.can_request, (await db.rpc(CARO, 'list_people', { p_list: 'outgoing' })).length], ['none', true, 0]);
  await db.exec('rollback');
  await friend(CARO, ANA, 'cancel');
  await friend(CARO, ANA, 'request');
  assert.equal((await inbox(ANA)).filter(x => x.kind === 'friend_request').length, 0);
  assert.equal(await friend(ANA, CARO, 'request'), 'outgoing'); // Quien rechazó sí puede pedirla.
  assert.equal(await friend(ANA, CARO, 'cancel'), 'none');
  assert.equal((await inbox(CARO)).length, 0);
  await db.as(DANI, "update public.account_settings set friend_requests='nobody' where user_id=$1", [DANI]);
  await assert.rejects(friend(CARO, DANI, 'request'), /requests_closed/);
  assert.equal((await db.rpc(CARO, 'get_profile', { p_id: DANI })).can_request, false);
});

test('bloqueos: cortan la relación y no se revelan', async () => {
  await friend(BETO, TROLL, 'request'); await friend(TROLL, BETO, 'accept');
  assert.equal(await friend(BETO, TROLL, 'block'), 'blocked');
  assert.equal((await inbox(TROLL)).length, 0);
  const seen = await db.rpc(TROLL, 'get_profile', { p_id: BETO });
  assert.equal(seen.relation, 'none'); assert.equal(seen.can_request, false);
  await assert.rejects(friend(TROLL, BETO, 'request'), /requests_closed/);
  assert.equal((await db.rpc(TROLL, 'search_people', { p_query: 'beto' })).length, 0);
  const own = await comment(BETO, 'Hola a todos');
  await assert.rejects(comment(TROLL, 'respuesta', { parent_id: own }), /relation_unavailable/);
  await assert.rejects(db.rpc(TROLL, 'set_comment_like', { p_comment: own, p_liked: true }), /relation_unavailable/);
  const spam = await comment(TROLL, 'Ey @beto contestame');
  assert.equal((await inbox(BETO)).filter(x => x.actor.username === 'troll').length, 0);
  assert.ok(!(await db.rpc(BETO, 'get_comments', { p_page_type: 'player', p_page_id: '7511' })).items.some(x => x.id === spam));
  assert.ok((await db.rpc(ANA, 'get_comments', { p_page_type: 'player', p_page_id: '7511' })).items.some(x => x.id === spam));
  await assert.rejects(friend(TROLL, OFICIAL, 'block'), /cannot_block_admin/);
  assert.deepEqual((await db.rpc(BETO, 'list_people', { p_list: 'blocked' })).map(x => x.username), ['troll']);
  assert.equal(await friend(BETO, TROLL, 'unblock'), 'none');
});

test('likes: uno por cuenta, se retiran y el contador es exacto', async () => {
  const target = await comment(ANA, 'Gran jugador');
  for (let i = 0; i < 3; i += 1) assert.deepEqual(await db.rpc(BETO, 'set_comment_like', { p_comment: target, p_liked: true }), { liked: true, like_count: 1 });
  assert.equal((await db.rpc(CARO, 'set_comment_like', { p_comment: target, p_liked: true })).like_count, 2);
  assert.equal((await db.rpc(BETO, 'set_comment_like', { p_comment: target, p_liked: false })).like_count, 1);
  assert.equal((await db.rpc(BETO, 'set_comment_like', { p_comment: target, p_liked: false })).like_count, 1);
  const item = async user => (await db.rpc(user, 'get_comments', { p_page_type: 'player', p_page_id: '7511' })).items.find(x => x.id === target);
  assert.equal((await item(CARO)).liked, true); assert.equal((await item(null)).liked, false);
  assert.equal((await item(null)).edited, false); // Un like no marca el comentario como editado.
  await assert.rejects((async () => { for (let i = 0; i < 65; i += 1) await db.rpc(DANI, 'set_comment_like', { p_comment: target, p_liked: i % 2 === 0 }); })(), /rate_limited/);
});

test('orden, paginación y respuestas unidas a su comentario', async () => {
  const page = { p_page_type: 'team', p_page_id: '101' }, ids = [];
  for (let i = 0; i < 7; i += 1) ids.push(await comment(i % 2 ? ANA : CARO, `Comentario ${i}`, { page_type: 'team', page_id: '101' }));
  for (let i = 0; i < 5; i += 1) await comment(ANA, `Respuesta ${i}`, { page_type: 'team', page_id: '101', parent_id: ids[2] });
  for (const user of [ANA, BETO, CARO]) await db.rpc(user, 'set_comment_like', { p_comment: ids[1], p_liked: true });
  await db.rpc(ANA, 'set_comment_like', { p_comment: ids[4], p_liked: true });
  const all = async sort => {
    const seen = []; let after = null, more = true;
    while (more) { const result = await db.rpc(null, 'get_comments', { ...page, p_sort: sort, p_after: after, p_limit: 3 }); seen.push(...result.items.map(x => x.id)); more = result.more; after = seen.at(-1); }
    return seen;
  };
  assert.deepEqual(await all('oldest'), ids);
  assert.deepEqual(await all('recent'), [...ids].reverse());
  assert.deepEqual(await all('likes'), [ids[1], ids[4], ids[6], ids[5], ids[3], ids[2], ids[0]]);
  const first = await db.rpc(null, 'get_comments', { ...page, p_sort: 'oldest' });
  assert.equal(first.total, 12);
  const thread = first.items.find(x => x.id === ids[2]);
  assert.equal(thread.reply_count, 5); assert.deepEqual(thread.replies.map(x => x.content), ['Respuesta 0', 'Respuesta 1', 'Respuesta 2']);
  assert.deepEqual((await db.rpc(null, 'get_replies', { p_parent: ids[2], p_offset: 3 })).map(x => x.content), ['Respuesta 3', 'Respuesta 4']);
});

test('menciones y avisos: por ID, sin duplicados y sin avisarse a uno mismo', async () => {
  await db.exec('delete from public.notifications');
  const main = await comment(BETO, 'Hola @ANA, @ana y @laqp. Escribime a x@caro.9 @beto @nadie123');
  assert.deepEqual((await inbox(ANA)).map(x => [x.kind, x.comment.id]), [['mention', main]]);
  assert.equal((await inbox(OFICIAL)).length, 1); // Sin ser amigos.
  assert.equal((await inbox(BETO)).length, 0); assert.equal((await inbox(CARO)).length, 0);
  const shown = await db.rpc(null, 'get_comment_thread', { p_comment: main });
  assert.deepEqual(shown.mentions.map(x => x.username).sort(), ['ana', 'laqp']);
  // Editar no vuelve a avisar; quien se agrega, sí.
  await db.as(BETO, "update public.comments set content='Hola @ana y @dani' where id=$1", [main]);
  assert.equal((await inbox(ANA)).length, 1); assert.equal((await inbox(DANI)).length, 1);
  assert.deepEqual((await db.rpc(null, 'get_comment_thread', { p_comment: main })).mentions.map(x => x.username).sort(), ['ana', 'dani']);
  // Respuesta que además menciona: un solo aviso.
  const reply = await comment(ANA, 'Tenés razón @beto', { parent_id: main });
  assert.deepEqual((await inbox(BETO)).map(x => x.comment.id), [reply]);
  // Respuesta a una respuesta: avisa a los dos autores.
  const second = await comment(CARO, 'Coincido', { parent_id: main, reply_to_id: reply });
  assert.ok((await inbox(ANA)).some(x => x.kind === 'reply' && x.comment.id === second));
  assert.ok((await inbox(BETO)).some(x => x.kind === 'reply' && x.comment.id === second));
  // El vínculo sobrevive a un cambio de nombre.
  await db.as(DANI, "update public.profiles set username='daniel' where id=$1", [DANI]);
  assert.ok((await db.rpc(null, 'get_comment_thread', { p_comment: second })).mentions.some(x => x.handle === 'dani' && x.username === 'daniel' && x.id === DANI));
  // Silenciar una categoría.
  await db.as(ANA, "update public.account_settings set muted_notifications='{reply}' where user_id=$1", [ANA]);
  const before = (await inbox(ANA)).length;
  await comment(CARO, 'Otra más', { parent_id: main, reply_to_id: reply });
  assert.equal((await inbox(ANA)).length, before);
  // Leer una y todas; nadie marca las ajenas.
  const [one] = await inbox(ANA);
  await db.rpc(CARO, 'mark_notifications_read', { p_ids: [one.id] });
  assert.equal(await db.rpc(ANA, 'unread_notifications'), before);
  assert.equal(await db.rpc(ANA, 'mark_notifications_read', { p_ids: [one.id] }), before - 1);
  assert.equal(await db.rpc(ANA, 'mark_notifications_read'), 0);
  // Borrar el comentario limpia sus avisos.
  await db.as(BETO, "update public.comments set status='deleted' where id=$1", [main]);
  assert.equal((await inbox(DANI)).length, 0);
});

test('selector de menciones: amigos, cuenta oficial y resto', async () => {
  const empty = await db.rpc(ANA, 'search_people', { p_query: '', p_mention: true });
  assert.deepEqual(empty.map(x => x.username), ['beto', 'laqp']); assert.equal(empty[1].role, 'admin');
  assert.deepEqual((await db.rpc(TROLL, 'search_people', { p_query: 'l', p_mention: true })).map(x => x.username), ['laqp']);
  assert.ok((await db.rpc(TROLL, 'search_people', { p_query: 'car' })).some(x => x.username === 'caro.9'));
  assert.equal((await db.rpc(TROLL, 'search_people', { p_query: '%%' })).length, 0);
  assert.equal((await db.rpc(TROLL, 'search_people', { p_query: 'a' })).length, 0);
});

test('contenido guardado privado salvo que se comparta', async () => {
  const get = (user, section) => db.rpc(user, 'get_shared_section', { p_user: ANA, p_section: section });
  for (const section of ['player', 'tactic', 'lineups', 'ratings']) assert.deepEqual(await get(BETO, section), []);
  const [lineup] = (await db.query('select id from public.saved_lineups')).rows;
  assert.equal(await db.rpc(BETO, 'get_shared_lineup', { p_id: lineup.id }), null);
  await db.as(ANA, "update public.account_settings set shared_sections='{player,lineups}' where user_id=$1", [ANA]);
  assert.equal((await get(BETO, 'player')).length, 1); assert.deepEqual(await get(BETO, 'ratings'), []);
  assert.equal((await db.rpc(null, 'get_shared_lineup', { p_id: lineup.id })).name, 'Mi once');
  assert.equal((await db.as(BETO, 'select * from public.saved_items')).length, 0);
  assert.ok((await db.rpc(BETO, 'get_profile_comments', { p_user: ANA })).length > 0);
  await db.as(ANA, "update public.account_settings set show_comments=false where user_id=$1", [ANA]);
  assert.equal((await db.rpc(BETO, 'get_profile_comments', { p_user: ANA })).length, 0);
  assert.ok((await db.rpc(ANA, 'get_profile_comments', { p_user: ANA })).length > 0);
});

test('moderación: reportes, ocultar, restringir y registro', async () => {
  const bad = await comment(TROLL, 'Algo inapropiado');
  for (const user of [ANA, BETO]) await db.as(user, "insert into public.comment_reports(comment_id,reporter_id,reason) values($1,$2,'spam')", [bad, user]);
  await assert.rejects(db.as(ANA, "insert into public.comment_reports(comment_id,reporter_id,reason) values($1,$2,'spam')", [bad, ANA]), /comment_reports_once/);
  const [report] = await db.rpc(MODE, 'mod_list', { p_view: 'reports' });
  assert.equal(report.id, bad); assert.equal(report.reports, 2);
  await db.rpc(MODE, 'mod_set_comment', { p_comment: bad, p_status: 'hidden' });
  assert.equal((await db.rpc(MODE, 'mod_list', { p_view: 'reports' })).length, 0);
  assert.ok(!(await db.rpc(ANA, 'get_comments', { p_page_type: 'player', p_page_id: '7511' })).items.some(x => x.id === bad));
  await assert.rejects(db.as(TROLL, "update public.comments set status='visible' where id=$1", [bad]), /restaurar/);
  await db.rpc(MODE, 'mod_restrict_user', { p_user: TROLL, p_hours: 24, p_reason: 'Insultos' });
  await assert.rejects(comment(TROLL, 'sigo'), /account_restricted/);
  await assert.rejects(friend(TROLL, CARO, 'request'), /account_restricted/);
  await assert.rejects(db.rpc(TROLL, 'set_comment_like', { p_comment: oldComment, p_liked: true }), /account_restricted/);
  await db.rpc(MODE, 'mod_restrict_user', { p_user: TROLL, p_hours: 0 });
  await comment(TROLL, 'Gracias');
  for (const target of [OFICIAL, MODE]) await assert.rejects(db.rpc(MODE, 'mod_restrict_user', { p_user: target, p_hours: 1 }), /cannot_restrict_staff/);
  const official = await comment(OFICIAL, 'Aviso oficial');
  await assert.rejects(db.rpc(MODE, 'mod_set_comment', { p_comment: official, p_status: 'hidden' }), /administración/);
  await assert.rejects(db.as(ANA, "update public.comments set status='hidden' where id=$1", [official]).then(rows => { if (!rows.length) throw new Error('sin efecto'); }), /sin efecto|ajenos/);
  const log = await db.rpc(OFICIAL, 'mod_list', { p_view: 'log' });
  assert.deepEqual(log.map(x => x.action), ['user_released', 'user_restricted', 'comment_hidden']);
  assert.equal(log[2].moderator.username, 'mode');
});

test('avatares: referencia por dueño', async () => {
  const prefix = 'https://npyvbqzgcdoujfxefsdr.supabase.co/storage/v1/object/public/avatars/', file = `${ANA}/${id(9)}.webp`;
  await db.as(ANA, "insert into storage.objects(bucket_id,name,metadata) values('avatars',$1,'{\"mimetype\":\"image/webp\",\"size\":9000}')", [file]);
  await db.as(ANA, 'update public.profiles set avatar_url=$1 where id=$2', [prefix + file, ANA]);
  assert.equal((await db.as(ANA, 'delete from storage.objects where name=$1 returning name', [file])).length, 0);
  await db.as(ANA, "update public.profiles set avatar_url='/assets/avatars/avatar-2.svg' where id=$1", [ANA]);
  assert.equal((await db.as(BETO, 'delete from storage.objects where name=$1 returning name', [file])).length, 0);
  assert.equal((await db.as(ANA, 'delete from storage.objects where name=$1 returning name', [file])).length, 1);
});

test('totales de actividad: sólo los propios', async () => {
  await db.as(ANA, "insert into public.saved_items(user_id,item_type,item_id) values($1,'manager','x'),($1,'manager','y')", [ANA]);
  const saved = (await db.query('select item_type, count(*)::int n from public.saved_items where user_id=$1 group by 1', [ANA])).rows;
  const mine = await db.rpc(ANA, 'get_activity_counts');
  const [{ n }] = (await db.query('select count(*)::int n from public.comments where user_id=$1', [ANA])).rows;
  assert.equal(mine.comments, n);
  assert.equal(mine.manager, 2);
  saved.forEach(row => assert.equal(mine[row.item_type], row.n));
  assert.equal((await db.rpc(BETO, 'get_activity_counts')).manager, 0);
  await assert.rejects(db.rpc(null, 'get_activity_counts'));
});

test('borrar una cuenta no deja restos', async () => {
  // Los casos con respuestas ajenas están en comunidad-seguridad.test.cjs.
  await db.exec(`delete from auth.users where id='${DANI}'`);
  const [left] = (await db.query(`select (select count(*)::int from public.notifications where actor_id=$1 or user_id=$1) n,
    (select count(*)::int from public.comment_likes where user_id=$1) l, (select count(*)::int from public.friendships where $1 in (user_low,user_high)) f`, [DANI])).rows;
  assert.deepEqual(left, { n: 0, l: 0, f: 0 });
  assert.equal((await db.query('select count(*)::int n from public.comments c where like_count <> (select count(*) from public.comment_likes l where l.comment_id=c.id)')).rows[0].n, 0);
});

test('verificación y reversión se ejecutan', async () => {
  await db.exec(sql('comunidad/90-verificacion.sql'));
  const comments = (await db.query('select count(*)::int n from public.comments')).rows[0].n;
  await db.exec(sql('comunidad/99-reversion.sql'));
  assert.equal((await db.query('select count(*)::int n from public.comments')).rows[0].n, comments);
  await comment(ANA, 'La web anterior sigue comentando');
});
