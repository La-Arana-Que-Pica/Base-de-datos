/* Comunidad de punta a punta: varias cuentas usan el sitio real contra PostgreSQL aislado (comunidad-servidor.cjs).
 * Uso: LAQP_CHROMIUM=… node Herramientas/Pruebas/comunidad.browser.cjs [grupo] */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { startCommunity, id } = require('./comunidad-servidor.cjs');
const PEOPLE = [
  { username: 'laqp', display_name: 'La Araña Que Pica', role: 'admin' }, { username: 'martina', display_name: 'Martina' },
  { username: 'tano', display_name: 'El Tano' }, { username: 'marcos', display_name: 'Marcos' }, { username: 'maru', display_name: 'Maru' },
];
const PLAYER = '/spider-patch-db/players/l-messi-7511/';
const [ADMIN, MARTINA, TANO, MARCOS, MARU] = [1, 2, 3, 4, 5];

async function session(only) {
  const S = await startCommunity(PEOPLE);
  const browser = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM });
  const open = {};
  const errors = [];
  // Una persona = un contexto con su sesión; se reutiliza durante todo el grupo.
  const as = async (who, url, options) => {
    if (!open[who] || options) {
      const { context, calls } = await S.contextFor(browser, who, options);
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(`${who} ${page.url()}: ${error.message}`));
      page.on('dialog', dialog => dialog.accept(dialog.type() === 'prompt' ? 'Insultos reiterados' : undefined));
      page.setDefaultTimeout(12000);
      if (options) return Object.assign(page, { calls, done: () => context.close(), goto2: target => page.goto(S.base + target) });
      open[who] = Object.assign(page, { calls });
    }
    const page = open[who];
    if (url) { await page.goto('about:blank'); await page.goto(S.base + url); }
    return page;
  };
  // Sin esperas entre publicaciones: los límites de frecuencia se prueban en comunidad-sql.test.cjs.
  const calm = () => S.db.exec("delete from private.rate_counters; set session_replication_role = replica; update public.comments set created_at = created_at - interval '1 minute'; set session_replication_role = origin");
  const comment = async (who, content, parent = null) => {
    await calm();
    return (await S.db.as(id(who), "insert into public.comments(user_id,page_type,page_id,content,parent_id) values($1,'player','7511',$2,$3) returning id", [id(who), content, parent]))[0].id;
  };
  const befriend = async (a, b) => { await S.db.rpc(id(a), 'friend_action', { p_user: id(b), p_action: 'request' }); await S.db.rpc(id(b), 'friend_action', { p_user: id(a), p_action: 'accept' }); };
  try { await only({ ...S, browser, as, calm, comment, befriend }); assert.deepEqual(errors, []); } finally { await browser.close(); S.stop(); }
}

const text = (page, selector) => page.locator(selector).first().innerText();
const seen = (page, selector) => page.locator(selector).first().waitFor();

const GROUPS = {
  async amistad({ as, db }) {
    const martina = await as(MARTINA, `/profile/?id=${id(TANO)}`);
    await martina.getByRole('button', { name: 'Agregar a amigos' }).click();
    await seen(martina, 'button:text-is("Cancelar solicitud")');
    const tano = await as(TANO, '/');
    await seen(tano, '.laqp-bell-count:text-is("1")');
    await tano.click('.laqp-bell-button');
    assert.match(await text(tano, '.laqp-notice'), /Martina te envió una solicitud de amistad/);
    await tano.click('.laqp-notice-main');
    await tano.waitForURL('**/account/#friends');
    await tano.getByRole('button', { name: 'Aceptar' }).click();
    await seen(tano, 'button:text-is("Eliminar amistad")');
    assert.equal(await tano.locator('.laqp-bell-count').isVisible(), false, 'el aviso queda leído');
    await as(MARTINA, '/account/');
    assert.equal(await text(martina, '.laqp-hero-friends'), '1 amigo');
    await seen(martina, '#friends .laqp-person:has-text("El Tano")');
    // En el perfil de otra persona, sólo la cantidad: ni botón, ni lista, ni nombres; tampoco para quien es su amiga.
    for (const [who, page] of [[MARTINA, martina], [TANO, tano]]) {
      const other = who === MARTINA ? TANO : MARTINA;
      await as(who, `/profile/?id=${id(other)}`);
      await page.locator('.laqp-hero-facts li:text-is("1 amigo")').waitFor();
      await page.waitForLoadState('networkidle');
      assert.equal(await page.locator('.laqp-hero-friends, #friends, .laqp-profile-body .laqp-person').count(), 0);
    }
    await as(MARTINA, `/profile/?id=${id(MARTINA)}`); await martina.click('.laqp-hero-friends'); await martina.waitForURL('**/account/#friends');
    await martina.click('.laqp-bell-button');
    assert.match(await text(martina, '.laqp-notice'), /El Tano aceptó tu solicitud/);
    // Buscar, bloquear y desaparecer para la otra persona.
    await martina.getByRole('button', { name: 'Buscar personas' }).click();
    await martina.fill('.laqp-people-search input', 'marcos');
    await seen(martina, '.laqp-person:has-text("Marcos")');
    await as(MARTINA, `/profile/?id=${id(TANO)}`);
    await martina.getByRole('button', { name: 'Bloquear' }).click();
    await seen(martina, 'button:text-is("Desbloquear")');
    assert.equal(Number((await db.query('select count(*) from public.friendships')).rows[0].count), 0);
    await as(TANO, `/profile/?id=${id(MARTINA)}`);
    await tano.locator('.laqp-hero, .laqp-page-state').first().waitFor();
    assert.equal(await tano.getByRole('button', { name: 'Agregar a amigos' }).count(), 0);
    await as(MARTINA, '/account/#settings');
    await martina.locator('.laqp-setting:has-text("Personas bloqueadas")').getByRole('button', { name: 'Desbloquear' }).click();
    await seen(martina, '.laqp-setting:has-text("No bloqueaste a nadie.")');
    // Eliminar la amistad la elimina para ambos; la cuenta oficial no se puede bloquear.
    await as(MARTINA, `/profile/?id=${id(ADMIN)}`);
    await seen(martina, '.laqp-hero.is-official .laqp-role-badge:text-is("Administrador")');
    assert.equal(await martina.getByRole('button', { name: 'Bloquear' }).count(), 0);
  },

  async comentarios({ as, db, calm, comment, befriend }) {
    await befriend(MARTINA, MARU);
    const visitor = await as(0, PLAYER);
    await seen(visitor, '.laqp-comments :text("Todavía no hay comentarios")');
    assert.equal(await visitor.locator('.laqp-composer, .laqp-bell').count(), 0);
    assert.deepEqual([...new Set(visitor.calls.map(call => call.name))], ['POST rpc/get_comments'], 'un visitante hace una sola consulta');
    // Publicar con el selector de menciones: la amiga primero, y teclado.
    const martina = await as(MARTINA, PLAYER);
    const field = martina.locator('[data-comments-composer] textarea');
    await field.click();
    await field.pressSequentially('Qué jugador, <img src=x onerror=alert(1)> @mar');
    await seen(martina, '.laqp-mentions li');
    const options = await martina.locator('.laqp-mentions li').allInnerTexts();
    assert.match(options[0], /Maru/); assert.match(options[0], /Amigo/); assert.match(options[1], /Marcos/);
    await field.press('ArrowDown'); await field.press('ArrowUp'); await field.press('Enter');
    assert.match(await field.inputValue(), /@maru $/);
    await field.pressSequentially('y @laq');
    await seen(martina, '.laqp-mentions .laqp-role-badge');
    await field.press('Enter');
    await martina.click('[data-comments-composer] .laqp-primary-button');
    await seen(martina, '.laqp-comment');
    assert.equal(await field.inputValue(), '');
    assert.equal(await martina.locator('.laqp-comment-content img').count(), 0, 'el HTML se muestra como texto');
    assert.equal(await martina.locator('.laqp-mention').first().getAttribute('href'), `/profile/?id=${id(MARU)}`);
    // La mención llega una vez y abre el comentario resaltado.
    const maru = await as(MARU, '/');
    await seen(maru, '.laqp-bell-count:text-is("1")');
    await maru.click('.laqp-bell-button');
    await maru.click('.laqp-notice:has-text("te mencionó") .laqp-notice-main');
    await maru.waitForURL('**/players/l-messi-7511/#comment-*');
    await seen(maru, '.laqp-comment.is-highlighted');
    // Responder y responder a una respuesta: queda en el mismo hilo y avisa a cada quien.
    await calm();
    await maru.click('.laqp-comment-reply');
    await maru.locator('.laqp-reply-slot textarea').fill('Coincido');
    await maru.click('.laqp-reply-slot .laqp-primary-button');
    await seen(maru, '.laqp-replies .laqp-comment:has-text("Coincido")');
    const tano = await as(TANO, PLAYER);
    await calm();
    await tano.locator('.laqp-replies .laqp-comment-reply').click();
    assert.equal(await tano.locator('.laqp-reply-slot textarea').inputValue(), '@maru ');
    await tano.locator('.laqp-reply-slot textarea').press('End');
    await tano.locator('.laqp-reply-slot textarea').pressSequentially('yo no');
    await tano.click('.laqp-reply-slot .laqp-primary-button');
    await seen(tano, '.laqp-replies .laqp-comment:has-text("yo no")');
    assert.equal(await tano.locator('.laqp-thread').count(), 1);
    const notices = (await db.query('select kind, count(*)::int n from public.notifications where user_id = $1 group by kind order by kind', [id(MARU)])).rows;
    assert.equal(notices.filter(row => ['mention', 'reply'].includes(row.kind)).reduce((sum, row) => sum + row.n, 0), 2, 'una por la mención y una por la respuesta, sin repetir');
    // Like: uno por cuenta, se quita, y persiste.
    const like = tano.locator('.laqp-like').first();
    await like.click(); await seen(tano, '.laqp-like.is-liked');
    assert.equal(await like.getAttribute('aria-pressed'), 'true');
    await as(TANO, PLAYER); await seen(tano, '.laqp-like.is-liked');
    await tano.locator('.laqp-like').first().click();
    await tano.waitForFunction(() => !document.querySelector('.laqp-like.is-liked') && !document.querySelector('.laqp-like').disabled);
    assert.equal(Number((await db.query('select count(*) from public.comment_likes')).rows[0].count), 0);
    // Orden y paginación.
    const old = (await db.query('select id from public.comments where parent_id is null')).rows[0].id;
    for (let n = 1; n <= 22; n += 1) await comment(MARCOS, `Comentario ${n}`);
    await db.rpc(id(MARU), 'set_comment_like', { p_comment: old, p_liked: true });
    await as(MARTINA, PLAYER);
    const first = () => text(martina, '.laqp-thread .laqp-comment-content');
    await seen(martina, '.laqp-thread');
    assert.deepEqual(await martina.locator('[data-comments-sort] option').allInnerTexts(), ['Más recientes', 'Más antiguos', 'Con más likes']);
    assert.match(await first(), /Comentario 22/);
    const page = await martina.locator('.laqp-thread').count();
    await martina.click('[data-comments-more]');
    await martina.waitForFunction(count => document.querySelectorAll('.laqp-thread').length > count, page);
    for (const order of ['oldest', 'likes']) {
      await martina.selectOption('[data-comments-sort]', order);
      await martina.waitForFunction(() => /Qué jugador/.test(document.querySelector('.laqp-thread .laqp-comment-content')?.textContent));
    }
    // Enlace directo a un comentario que no entra en la primera página.
    await as(MARTINA, `${PLAYER}#comment-${old}`); await seen(martina, `#comment-${old}.is-highlighted`);
    // Editar y eliminar lo propio.
    await martina.locator(`#comment-${old} summary`).click();
    await martina.locator(`#comment-${old}`).getByRole('button', { name: 'Editar', exact: true }).click();
    await martina.locator(`#comment-${old} textarea`).fill('Editado por mí');
    await martina.locator(`#comment-${old} .laqp-primary-button`).click();
    await seen(martina, `#comment-${old}:has-text("Editado por mí"):has-text("editado")`);
    await martina.locator(`#comment-${old} summary`).click();
    await martina.locator(`#comment-${old}`).getByRole('button', { name: 'Eliminar', exact: true }).click();
    await seen(martina, `#comment-${old}.is-deleted`);
    assert.ok(await martina.locator('.laqp-replies:has-text("Coincido")').count(), 'la conversación se conserva');
  },

  async moderacion({ as, db, comment }) {
    const bad = await comment(MARCOS, 'Mensaje ofensivo');
    const tano = await as(TANO, PLAYER);
    await tano.locator('.laqp-comment summary').click();
    assert.equal(await tano.getByText('Ocultar (moderación)').count(), 0);
    await tano.getByRole('button', { name: 'Reportar' }).click();
    await tano.selectOption('.laqp-report-dialog select', 'harassment');
    await tano.getByRole('button', { name: 'Enviar reporte' }).click();
    await seen(tano, '.laqp-toast.is-visible:has-text("Reporte enviado")');
    await as(TANO, '/account/comments/');
    await seen(tano, ':text("No tenés permisos de moderación.")');
    const admin = await as(ADMIN, '/account/');
    await admin.getByRole('link', { name: 'Moderación' }).click();
    await seen(admin, '.laqp-mod-row:has-text("Mensaje ofensivo"):has-text("1 reporte"):has-text("Insultos/acoso")');
    await admin.selectOption('.laqp-mod-restrict select', '24');
    await seen(admin, '.laqp-toast.is-visible');
    await admin.getByRole('button', { name: 'Ocultar', exact: true }).click();
    await seen(admin, ':text("No hay reportes pendientes.")');
    await admin.getByRole('button', { name: 'Registro' }).click();
    await seen(admin, '.laqp-mod-row:has-text("Ocultó un comentario")');
    await seen(admin, '.laqp-mod-row:has-text("Restringió la cuenta")');
    await as(TANO, PLAYER); await seen(tano, ':text("Todavía no hay comentarios")');
    const marcos = await as(MARCOS, PLAYER);
    await db.exec('delete from private.rate_counters');
    await marcos.locator('[data-comments-composer] textarea').fill('Vuelvo');
    await marcos.click('[data-comments-composer] .laqp-primary-button');
    await seen(marcos, '.laqp-composer .is-error:has-text("restricción temporal")');
    await admin.getByRole('button', { name: 'Cuentas restringidas' }).click();
    await admin.getByRole('button', { name: 'Levantar restricción' }).click();
    await seen(admin, ':text("No hay cuentas restringidas.")');
    await admin.getByRole('button', { name: 'Comentarios ocultos' }).click();
    await admin.getByRole('button', { name: 'Restaurar' }).click();
    await seen(admin, ':text("No hay comentarios ocultos.")');
    assert.equal((await db.query('select status from public.comments where id=$1', [bad])).rows[0].status, 'visible');
  },

  // Baja voluntaria completa desde la web, con contraseña y con Google, y lo que pasa después.
  async baja({ as, db, comment, befriend, files, failures }) {
    const talk = await comment(MARTINA, 'Tema de Martina'); await comment(TANO, 'Respuesta del Tano', talk); await comment(MARTINA, 'Sin respuestas');
    await befriend(MARTINA, TANO);
    const file = `${id(MARTINA)}/${id(99)}.webp`; files.set(file, Buffer.from('foto'));
    await db.query("insert into storage.objects(bucket_id,name,metadata) values('avatars',$1,'{\"mimetype\":\"image/webp\",\"size\":900}')", [file]);
    await db.as(id(MARTINA), 'update public.profiles set avatar_url=$1 where id=$2', [`https://npyvbqzgcdoujfxefsdr.supabase.co/storage/v1/object/public/avatars/${file}`, id(MARTINA)]);
    const alive = async who => (await db.query('select 1 from auth.users where id=$1', [id(who)])).rows.length;
    const zone = '#delete-account ';
    const begin = async page => { await page.locator(zone + ':text-is("Eliminar mi cuenta")').click(); await seen(page, ':text("Se borra para siempre")'); await page.locator(zone + ':text-is("Continuar")').click(); };
    const confirm = async (page, name) => { await page.fill('[name=confirm]', name); await page.check('.laqp-deletion-accept input'); };

    const martina = await as(MARTINA, '/account/#settings'), other = await as(MARTINA, null, {}); await other.goto2('/account/#settings'); await seen(other, zone);
    await begin(martina);
    await martina.fill('[name=current]', 'incorrecta'); await martina.click(zone + ':text-is("Comprobar contraseña")');
    await seen(martina, ':text("La contraseña no es correcta.")'); assert.equal(await alive(MARTINA), 1);
    await martina.locator(zone + ':text-is("Cancelar")').click(); await seen(martina, zone + ':text-is("Eliminar mi cuenta")');
    await begin(martina); await martina.fill('[name=current]', 'correcta'); await martina.click(zone + ':text-is("Comprobar contraseña")');
    const final = martina.locator('.is-final'); await final.waitFor(); assert.ok(await final.isDisabled());
    await confirm(martina, 'tano'); assert.ok(await final.isDisabled(), 'exige el propio nombre');
    await martina.fill('[name=confirm]', '@Martina'); assert.ok(!await final.isDisabled());
    failures.add('baja'); await final.click(); await seen(martina, ':text("No se borró nada")'); assert.equal(await alive(MARTINA), 1);
    failures.clear(); await final.click(); await seen(martina, ':text("Tu cuenta fue eliminada")');
    assert.equal(await alive(MARTINA), 0); assert.ok(!files.has(file));
    assert.equal(await martina.evaluate(owner => Object.keys(localStorage).filter(key => key.includes(owner) || (key === 'laqp-auth-v1')).length, id(MARTINA)), 0);
    await as(MARTINA, '/account/'); await seen(martina, '.laqp-page-state :text("Iniciar sesión")');
    // La otra sesión, abierta en otro dispositivo, ya no puede hacer nada.
    await other.evaluate(async () => { const c = window.LAQP_SUPABASE; const out = await c.from('comments').insert({ user_id: (await c.auth.getSession()).data.session.user.id, page_type: 'player', page_id: '7511', content: 'sigo acá' }); if (!out.error) throw new Error('escribió después de la baja'); });
    await other.done();
    const tano = await as(TANO, PLAYER); await seen(tano, '.laqp-comment:has-text("Comentario eliminado")'); await seen(tano, ':text("Respuesta del Tano")');
    assert.equal(await tano.locator(':text("Martina")').count(), 0); assert.equal(await tano.locator(':text("Sin respuestas")').count(), 0);
    await as(TANO, `/profile/?id=${id(MARTINA)}`); await seen(tano, '.laqp-page-state');

    // Google: cancelar o elegir otra cuenta no borra nada; con la misma cuenta, sí. Se pierde la respuesta final y lo detecta.
    for (const [google, expected] of [[0, 'No se completó la comprobación con Google.'], [MARU, 'Entraste con otra cuenta'], [MARCOS, 'Última confirmación']]) {
      const page = await as(MARCOS, null, { providers: ['google'], google }); await page.goto2('/account/#settings');
      await begin(page); assert.equal(await page.locator('[name=current]').count(), 0); await page.locator(zone + ':text-is("Comprobar con Google")').click();
      await seen(page, `${zone}:text("${expected}")`); assert.ok(page.calls.some(call => call.name === 'GOOGLE select_account'));
      if (google === MARCOS) { failures.add('respuesta'); await confirm(page, 'marcos'); await page.locator('.is-final').click(); await seen(page, ':text("Tu cuenta fue eliminada")'); failures.clear(); }
      await page.done();
    }
    assert.deepEqual([await alive(MARCOS), await alive(MARU)], [0, 1]);
    // La cuenta oficial, no.
    const admin = await as(ADMIN, '/account/#settings'); await begin(admin); await admin.fill('[name=current]', 'correcta'); await admin.click(zone + ':text-is("Comprobar contraseña")');
    await admin.locator('.is-final').waitFor(); await confirm(admin, 'laqp'); await admin.locator('.is-final').click();
    await seen(admin, ':text("La cuenta oficial no se puede eliminar.")'); assert.equal(await alive(ADMIN), 1);
  },

  async cuenta({ as, db, comment }) {
    await comment(MARTINA, 'Mi comentario');
    await db.as(id(MARTINA), "insert into public.saved_items(user_id,item_type,item_id) values($1,'player','7511')", [id(MARTINA)]);
    const martina = await as(MARTINA, '/account/#activity');
    await seen(martina, '.laqp-chip:has-text("Jugadores favoritos") b:text-is("1")');
    assert.equal(await martina.locator('.laqp-chip').count(), 7);
    await martina.locator('.laqp-chip:has-text("Jugadores favoritos")').click();
    await seen(martina, '.laqp-line a:has-text("Messi")');
    // Otra persona no ve lo guardado hasta que se comparte.
    const tano = await as(TANO, `/profile/?id=${id(MARTINA)}`);
    await seen(tano, '.laqp-block:has-text("Mi comentario")');
    assert.equal(await tano.locator(':text("Jugadores favoritos")').count(), 0);
    await martina.getByRole('link', { name: 'Configuración' }).first().click();
    await martina.locator('.laqp-switch:has-text("Jugadores favoritos") input').click();
    await seen(martina, '.laqp-toast.is-visible:has-text("Cambio guardado.")');
    await martina.locator('.laqp-switch:has-text("Mostrar mis comentarios") input').click();
    await martina.locator('.laqp-switch:has-text("Menciones") input').click();
    await martina.fill('[name=bio]', 'Hincha y jugadora de Master League');
    const club = await martina.locator('[name=club_1] option').nth(5).getAttribute('value');
    await martina.selectOption('[name=club_1]', club);
    await martina.selectOption('[name=national]', { index: 3 });
    await martina.click('.laqp-profile-editor [type=submit]');
    await seen(martina, '[data-profile-message]:is(.is-success, .is-error)');
    assert.equal(await text(martina, '[data-profile-message]'), 'Perfil actualizado.');
    const saved = (await db.query('select s.shared_sections, s.show_comments, s.muted_notifications, p.fan_team_ids from public.account_settings s join public.profiles p on p.id = s.user_id where p.id = $1', [id(MARTINA)])).rows[0];
    assert.deepEqual(saved, { shared_sections: ['player'], show_comments: false, muted_notifications: ['mention'], fan_team_ids: [club] });
    await as(TANO, `/profile/?u=martina`);
    await seen(tano, '.laqp-block:has-text("Jugadores favoritos") .laqp-line');
    assert.equal(await tano.locator('.laqp-colours-team').count(), 2);
    assert.equal(await tano.locator(':text("Mi comentario")').count(), 0);
    assert.doesNotMatch(await tano.content(), /prueba\.test.*martina|martina@/, 'el correo nunca aparece');
    // Una alineación compartida se abre desde otra cuenta; una privada, no.
    const [lineup] = await db.as(id(MARTINA), `insert into public.saved_lineups(user_id,name,data) values($1,'Mi once','{"schemaVersion":4,"formationId":"4-3-3","xi":{},"bench":[]}') returning id`, [id(MARTINA)]);
    assert.equal(await db.rpc(id(TANO), 'get_shared_lineup', { p_id: lineup.id }), null);
    await db.as(id(MARTINA), "update public.account_settings set shared_sections = array['lineups'] where user_id = $1", [id(MARTINA)]);
    await as(TANO, `/tools/football-lineup-builder/?lineup=${lineup.id}`);
    await tano.waitForFunction(() => /Alineación cargada/.test(document.body.innerText));
    // Una alineación hostil, guardada salteando la web: ningún dato ajeno llega a ejecutarse como HTML, en ninguna vista.
    const evil = '"><img src=x onerror="window.__xss=1"><b>', position = { x: 50, y: 50 };
    const bad = { id: 'custom_1', name: evil, position: evil, overall: evil, age: evil, teamName: evil, nationality: evil, nationalityId: evil, countryId: evil, secondaryPositions: [evil, { a: 1 }], imageRef: { type: 'inline', data: evil }, miniface: evil };
    const data = { schemaVersion: 4, name: evil, formationId: evil, budget: evil, baseTeamId: 'custom_team_1', customTeam: { id: 'custom_team_1', name: evil, crest: evil, crestRef: { type: 'url', url: evil }, primary: evil }, customPlayers: [bad, { ...bad, id: `custom_${evil}` }],
      xi: Object.fromEntries(['GK', 'CF', 'ST', 'LB', 'RB'].map(slot => [slot, { playerId: 'custom_1', estimatedTransferFee: evil, originTeamId: evil, ...position }])), slots: { CF: { role: evil, x: evil } }, bench: [{ playerId: `custom_${evil}`, estimatedTransferFee: evil }, { playerId: 'custom_1' }, { playerId: evil }] };
    await db.as(id(MARTINA), 'update public.saved_lineups set data = $1 where id = $2', [JSON.stringify(data), lineup.id]);
    await as(TANO, `/tools/football-lineup-builder/?lineup=${lineup.id}`);
    await tano.waitForFunction(() => /Alineación cargada/.test(document.body.innerText));
    for (const view of await tano.locator('[data-builder-view]').all()) { await view.click(); await tano.waitForTimeout(150); }
    await tano.evaluate(() => { const field = document.querySelector('#builder-global-query'); field.value = 'img'; field.dispatchEvent(new Event('input', { bubbles: true })); });
    await tano.waitForTimeout(400);
    assert.deepEqual(await tano.evaluate(() => [window.__xss, document.querySelectorAll('[onerror*="__xss"]').length]), [undefined, 0]);
  },

  // Foto de perfil por la función de servidor, y una cuenta eliminada en medio de una conversación.
  async avatar({ as, db, files, comment }) {
    const martina = await as(MARTINA, '/account/#edit');
    const mine = async () => (await db.query('select avatar_url from public.profiles where id = $1', [id(MARTINA)])).rows[0].avatar_url;
    const upload = async color => {
      const picture = await martina.evaluate(async fill => { const canvas = document.createElement('canvas'); canvas.width = 1600; canvas.height = 900; const pen = canvas.getContext('2d'); pen.fillStyle = fill; pen.fillRect(0, 0, 1600, 900); return canvas.toDataURL('image/png').split(',')[1]; }, color);
      const before = await mine();
      await martina.setInputFiles('[data-avatar-file-input]', { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') });
      await martina.locator('[data-avatar-upload-btn]').click();
      await seen(martina, '[data-avatar-custom-message]:is(.is-success, .is-error):not(:has-text("Subiendo"))').catch(() => {});
      for (let n = 0; n < 50 && await mine() === before; n += 1) await martina.waitForTimeout(100);
      assert.notEqual(await mine(), before);
    };
    await upload('#c00'); await upload('#00c');
    assert.equal(files.size, 1, 'la foto anterior se borró');
    assert.equal((await db.query("select count(*)::int n from storage.objects")).rows[0].n, 1);
    assert.ok(martina.calls.some(call => call.name === 'POST /functions/v1/avatar') && !martina.calls.some(call => /POST \/storage/.test(call.name)));
    const top = await comment(MARTINA, 'Abro el tema'), reply = await comment(TANO, 'Contesto', top);
    const tano = await as(TANO, PLAYER);
    await tano.locator('.laqp-thread').first().scrollIntoViewIfNeeded(); // La foto se carga al llegar.
    await tano.waitForFunction(address => [...document.querySelectorAll('.laqp-thread img')].some(image => image.src === address && image.naturalWidth === 400), await mine());
    // Saltear la web: ni con la sesión iniciada se puede escribir en el bucket o mandar algo que no cumpla.
    const direct = await tano.evaluate(async () => {
      const client = window.LAQP_SUPABASE, me = window.LAQPAuth.user.id, blob = new Blob(['no es una imagen'], { type: 'image/webp' });
      const upload = await client.storage.from('avatars').upload(`${me}/${crypto.randomUUID()}.webp`, blob, { contentType: 'image/webp' });
      const sent = await client.functions.invoke('avatar', { body: blob });
      const others = await client.from('comments').select('*');
      return { upload: Boolean(upload.error), sent: sent.error.context.status, authors: [...new Set(others.data.map(row => row.user_id))], me };
    });
    assert.deepEqual([direct.upload, direct.sent, direct.authors], [true, 422, [direct.me]]);
    // Volver al avatar predeterminado borra el archivo.
    await as(MARTINA, '/account/#edit');
    await martina.click('[data-avatar-remove-btn]');
    await seen(martina, '[data-avatar-custom-message]:has-text("Foto de perfil actualizada.")');
    assert.equal(files.size, 0);
    await db.exec(`delete from auth.users where id = '${id(MARTINA)}'`);
    await as(TANO, `${PLAYER}#comment-${reply}`);
    await seen(tano, `#comment-${reply}.is-highlighted:has-text("Contesto")`);
    await seen(tano, `#comment-${top}.is-deleted:has-text("Comentario eliminado")`);
    assert.equal(await tano.locator('.laqp-comments :text("Abro el tema")').count(), 0);
    const visitor = await as(0, PLAYER); await seen(visitor, '.laqp-comment:has-text("Contesto")');
  },

  // Cabecera estable, sin desbordes y todo traducido, en cinco idiomas y cuatro anchos.
  async idiomas({ as, comment, befriend, db, contextFor, browser, base }) {
    await befriend(MARTINA, TANO); await db.rpc(id(MARU), 'friend_action', { p_user: id(MARTINA), p_action: 'request' });
    const top = await comment(TANO, 'Hola @martina'); await comment(MARTINA, 'Respuesta', top);
    const SPANISH = require('node:fs').readFileSync(`${__dirname}/../Recursos/Paginas/interfaz.json`, 'utf8') && ['interfaz', 'account', 'profile']
      .flatMap(name => JSON.parse(require('node:fs').readFileSync(`${__dirname}/../Recursos/Paginas/${name}.json`, 'utf8')));
    const views = ['/account/', '/account/#activity', '/account/#settings', `/profile/?id=${id(TANO)}`, PLAYER];
    const problems = [];
    await Promise.all(['es', 'en', 'pt', 'it', 'ar'].map(async (lang, column) => {
      const own = new Set(SPANISH.filter(row => row[column] !== row[0] && !SPANISH.some(other => other[column] === row[0])).map(row => row[0]));
      const { context } = await contextFor(browser, MARTINA);
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      for (const view of views) for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 850 });
        if (width === 320) {
          await page.goto('about:blank');
          await page.goto(base + (lang === 'es' ? '' : `/${lang}`) + view);
          await page.locator(view === PLAYER ? '.laqp-thread' : view.includes('settings') ? '.laqp-switch' : '.laqp-line').first().waitFor();
          await page.locator('.laqp-bell').waitFor();
          await page.evaluate(() => new Promise(done => setTimeout(done, 400)));
        }
        const result = await page.evaluate(() => {
          const root = document.querySelector('.laqp-account-page, .laqp-public-profile-page, .laqp-comments');
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          const texts = [];
          while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('[data-no-i18n]')) texts.push(walker.currentNode.data.trim());
          root.querySelectorAll('[aria-label],[placeholder],[title]').forEach(node => { if (!node.closest('[data-no-i18n]')) ['aria-label', 'placeholder', 'title'].forEach(key => texts.push(node.getAttribute(key) || '')); });
          const clipped = [...root.querySelectorAll('button, .laqp-chip, h1, h2')].filter(node => node.offsetWidth && node.scrollWidth > node.offsetWidth + 2).map(node => node.textContent);
          const header = [...document.querySelectorAll('#header .header-logo-link, #header .site-search-button, #header .laqp-bell-button, #header .laqp-user-summary, #header .header-menu-toggle')].map(node => node.getBoundingClientRect()).filter(box => box.width).sort((a, b) => a.left - b.left);
          return { texts, clipped, overflow: document.documentElement.scrollWidth - innerWidth, overlap: header.some((box, index) => index && header[index - 1].right > box.left + 1), outside: header.some(box => box.left < -1 || box.right > innerWidth + 1), dir: document.documentElement.dir };
        });
        const where = `${lang} ${view} ${width}`;
        if (result.overflow > 0) problems.push(`${where}: desborda ${result.overflow}`);
        if (result.overlap || result.outside) problems.push(`${where}: cabecera superpuesta`);
        if (result.clipped.length) problems.push(`${where}: cortado ${result.clipped}`);
        if (lang !== 'es') result.texts.filter(item => own.has(item)).forEach(item => problems.push(`${where}: sin traducir «${item}»`));
        if ((result.dir === 'rtl') !== (lang === 'ar')) problems.push(`${where}: dirección`);
      }
      await context.close();
    }));
    assert.deepEqual([...new Set(problems)], []);
    // El menú no se corre: visitante, cargando y con sesión dejan los enlaces en el mismo lugar.
    for (const width of [1440, 1150]) {
      const places = [];
      for (const who of [0, MARTINA]) {
        const page = await as(who, null, { viewport: { width, height: 800 } });
        await page.goto2('/');
        await page.locator(who ? '.laqp-bell' : '.laqp-login-button').waitFor();
        places.push(await page.evaluate(() => [...document.querySelectorAll('.header-nav > *')].map(node => Math.round(node.getBoundingClientRect().left)).join()));
        await page.done();
      }
      assert.equal(places[0], places[1], `menú estable a ${width}`);
    }
  },
};

(async () => {
  const names = process.argv[2] ? process.argv[2].split(',') : Object.keys(GROUPS);
  const results = await Promise.all(names.map(async name => {
    const start = Date.now();
    try { await session(GROUPS[name]); console.log(`ok ${name} (${Math.round((Date.now() - start) / 1000)} s)`); return true; }
    catch (error) { console.error(`FALLA ${name}: ${error.stack}`); return false; }
  }));
  process.exit(results.every(Boolean) ? 0 : 1);
})();
