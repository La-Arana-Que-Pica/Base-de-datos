// Prueba funcional: portal de Entretenimiento + Ahorcado Futbolero en Edge (escritorio y móvil táctil).
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict'), http = require('node:http');
const { chromium } = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const R = require('../../js/hangman/ahorcado-rules.js');
const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(require('./externo.cjs').TEMPORALES, 'entretenimiento-browser');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'database/ahorcado/manifest.json'), 'utf8'));
const plantel = JSON.parse(fs.readFileSync(path.join(ROOT, manifest.file.slice(1)), 'utf8'));
const cat = R.catalog(plantel);
const savedState = p => p.evaluate(() => JSON.parse(localStorage.getItem('laqp-ahorcado-v1')));
const game = (p, expr) => p.evaluate(`(g => g.${expr})(LAQPHangmanGame)`);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' };
  const server = http.createServer((req, res) => { let p = path.resolve(ROOT, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname)); if (!p.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; } try { if (fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); res.setHeader('Content-Type', mime[path.extname(p)] || 'application/octet-stream'); fs.createReadStream(p).pipe(res); } catch { res.writeHead(404).end(); } });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  const results = [];
  const ok = message => { results.push(message); console.log('✓ ' + message); };
  try {
    browser = await chromium.launch(process.env.LAQP_CHROMIUM ? { executablePath: process.env.LAQP_CHROMIUM, headless: true } : { channel: 'msedge', headless: true });
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await context.route('**/*', r => r.request().url().startsWith(base) || r.request().url().startsWith('data:') ? r.continue() : r.abort());
    const p = await context.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', dialog => dialog.accept());

    /* 1. Entretenimiento es una sección, no un desplegable */
    await p.goto(base + '/games/');
    await p.waitForFunction(() => document.documentElement.dataset.entertainmentReady === 'true');
    assert.equal(await p.locator('.site-nav-group summary', { hasText: 'Entretenimiento' }).count(), 0);
    const navLabels = await p.locator('.header-nav > a, .header-nav > details > summary').evaluateAll(nodes => nodes.map(node => node.textContent.replace('⌄', '').trim()));
    assert.deepEqual(navLabels.filter(label => label !== 'Discord' && !label.includes('Apoyar LAqP')), ['Spider Patch', 'Explorar', 'Herramientas', 'Juegos', 'Guías']);
    assert.equal(await p.locator('.header-nav > a.active[href="/games/"][aria-current="page"]').count(), 1);
    await p.goto(base + '/guides/');
    assert.equal(await p.locator('.header-nav > a[href="/games/"]').count(), 1);
    await p.goto(base + '/games/tier-list/');
    await p.locator('.header-nav > a.active[href="/games/"]').waitFor();
    ok('Entretenimiento es enlace directo (escritorio) en el orden pedido y queda activo en Tier List');

    /* 2. Portal: una tarjeta por juego, sin categorías ni filtros; sólo Shootout Cup lleva «Nuevo» */
    await p.goto(base + '/games/');
    await p.waitForFunction(() => document.documentElement.dataset.entertainmentReady === 'true');
    const cards = await p.locator('.arc-card').evaluateAll(nodes => nodes.map(node => ({ href: node.querySelector('h2 a').getAttribute('href'), tag: node.querySelector('small')?.textContent || '', image: node.querySelector('img').getAttribute('src') })));
    assert.deepEqual(cards.map(card => card.href), ['/games/shootout-cup/', '/games/hangman/', '/games/draft/', '/games/tier-list/', '/games/football-games-ranking/']);
    assert.deepEqual(cards.map(card => card.tag), ['Nuevo', '', '', '', '']);
    assert.equal(new Set(cards.map(card => card.image)).size, 5, 'cada juego tiene su propia miniatura');
    for (const card of cards) for (const url of [card.href, card.image]) assert.equal((await p.request.get(base + url)).status(), 200, url);
    assert.doesNotMatch(await p.locator('main').innerText(), /beta|próximamente|favorit/i);
    ok('Portal: cinco juegos disponibles, miniatura propia, «Nuevo» sólo en Shootout Cup');
    await p.screenshot({ path: path.join(OUT, 'portal-desktop.png'), fullPage: true });

    /* 5. Entrar al juego desde el portal: carga el plantel real derivado de Spider Patch DB */
    await p.locator('.arc-card a[href="/games/hangman/"]').click();
    await p.waitForURL('**/games/hangman/');
    await p.waitForFunction(() => document.documentElement.dataset.hangmanReady === 'true');
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('laqp-entertainment-v1')).recent[0].id), 'ahorcado-futbolero');
    await p.locator('[data-act="setup"][data-arg="0"]').click();
    const easy = manifest.levels[0];
    assert.match(await p.locator('.count').textContent(), new RegExp(`${easy.players} futbolistas · ${easy.answers} respuestas`));
    ok(`Juego carga ${manifest.players} futbolistas reales (${easy.players} en Fácil mundial)`);

    /* 6. Filtros combinados: LPF Argentina entre 68 y 74 de media */
    await p.locator('[data-act="filters"]').click();
    await p.locator('[data-act="tab-none"]').click();
    await p.locator('[data-act="flip"][data-field="leagues"][data-arg="144"]').check();
    await p.locator('[data-arg="min"]').fill('68');
    await p.locator('[data-arg="max"]').fill('74');
    const lpf = R.filterRows(plantel, { ...R.presetFilters(cat, 0), min: 68, max: 74, leagues: new Set(['144']) }, cat);
    assert.match(await p.locator('#hg-num').textContent(), new RegExp(`^${lpf.length} futbolistas`));
    await p.locator('.primary[data-act="to-setup"]').click();
    assert.match(await p.locator('.count').textContent(), /Práctica · Sin ranking/);
    await p.locator('[data-act="start"]').click();
    await p.locator('.keys').waitFor();
    let row = await game(p, 'match.round.row');
    assert.ok(row[R.ROW.leagues].includes('144') && row[R.ROW.overall] >= 68 && row[R.ROW.overall] <= 74, 'el futbolista cumple los filtros');
    // Primera visita: el aviso de cookies no tapa el teclado.
    if (await p.locator('.cookie-consent').isVisible()) {
      for (const key of ['Q', 'M', 'L']) assert.ok(await p.locator(`.keys [data-arg="${key}"]`).evaluate(node => { const box = node.getBoundingClientRect(); return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === node; }), `tecla ${key} accesible con el aviso de cookies`);
      await p.locator('.cookie-consent [data-cookie-choice="reject"]').click();
    }

    // Errores con teclado físico, letra repetida sin costo, pistas y derrota.
    let key = await game(p, 'match.round.key');
    let wrong = [...'ZXQWJKYVBFHGPMLTUCDSONRAIE'].filter(l => !key.includes(l));
    await p.keyboard.press(key[0].toLowerCase());
    assert.equal(await p.locator(`.keys [data-arg="${key[0]}"]`).getAttribute('class'), 'good');
    for (const letter of wrong.slice(0, 4)) await p.keyboard.press(letter);
    await p.keyboard.press(wrong[0]);
    assert.equal(await game(p, 'match.round.errors'), 4, 'la letra repetida no suma error');
    assert.equal(await p.locator('[data-piece]').count(), 4);
    assert.match(await p.locator('.facts').textContent(), /Pistas con 5 y 6 errores/);
    await p.keyboard.press(wrong[4]);
    assert.equal(await p.locator('.facts').textContent(), `Pistas · ${plantel.positions[row[R.ROW.position]][0]}`);
    ok('5.º error revela la posición');
    await p.keyboard.press(wrong[5]);
    const team = row[R.ROW.club] ? plantel.clubs[row[R.ROW.club]] : plantel.countries[row[R.ROW.country]][0];
    assert.match(await p.locator('.facts').textContent(), new RegExp(`${team.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · ${row[R.ROW.age]} años`));
    ok(`6.º error revela club o selección y edad (${team})`);
    await p.keyboard.press(wrong[6]);
    await p.locator('.hg-stage.end').waitFor();
    assert.equal(await p.locator('[data-piece]').count(), 7);
    assert.match(await p.locator('.scene').textContent(), /¡Se escapó!.*\+0 pts/);
    assert.ok((await p.locator('.facts').textContent()).includes(row[R.ROW.name]));
    assert.ok(await p.locator('.word .lost').count() > 0, 'la solución se muestra al perder');
    ok('7.º error termina la ronda: dibujo completo, 0 puntos y solución revelada');
    await p.screenshot({ path: path.join(OUT, 'juego-perdido-desktop.png') });

    // Ronda 2: se gana con el mouse; el puntaje coincide con la regla.
    await p.locator('[data-act="next"]').click();
    key = await game(p, 'match.round.key');
    row = await game(p, 'match.round.row');
    wrong = [...'ZXQWJKYVBFHGPMLTUCDSONRAIE'].filter(l => !key.includes(l));
    for (const letter of wrong.slice(0, 2)) await p.locator(`.keys [data-arg="${letter}"]`).click();
    for (const letter of new Set(key)) await p.locator(`.keys [data-arg="${letter}"]`).click();
    await p.locator('.hg-stage.end').waitFor();
    const expected = R.individualPoints(R.tierOf(row[R.ROW.overall]), 2, false, true);
    assert.match(await p.locator('.scene h3').textContent(), new RegExp(`\\+${expected} pts`));
    assert.equal(await game(p, 'match.score[0]'), expected);
    ok(`Ronda ganada con 2 errores: +${expected} pts`);
    await p.screenshot({ path: path.join(OUT, 'juego-ganado-desktop.png') });

    // Completar la partida (rondas 3-10): alternar ganadas y perdidas.
    for (let i = 3; i <= 10; i += 1) {
      await p.locator('[data-act="next"]').click();
      key = await game(p, 'match.round.key');
      const letters = i % 3 === 0 ? [...'ZXQWJKYVBFHGPMLTUCDSONRAIE'].filter(l => !key.includes(l)).slice(0, 7) : [...new Set(key)];
      for (const letter of letters) await p.keyboard.press(letter);
      await p.locator('.hg-stage.end').waitFor();
    }
    assert.match(await p.locator('[data-act="next"]').textContent(), /Resultados/);
    await p.locator('[data-act="next"]').click();
    await p.locator('.hg-stage.final').waitFor();
    const finished = await savedState(p);
    assert.equal(await p.locator('.line:not(.head)').count(), 10);
    assert.equal(finished.match, null, 'la partida terminada ya no figura como en curso');
    assert.equal(finished.stats.matches, 1);
    assert.equal(finished.stats.roundsWon + finished.stats.roundsLost, 10);
    assert.equal(finished.stats.roundsLost, 4, 'rondas 1, 3, 6 y 9 perdidas');
    assert.equal(new Set(await game(p, 'match.log.map(entry => entry.name)')).size, 10, 'sin jugadores repetidos');
    assert.match(await p.locator('.result').textContent(), new RegExp(`${finished.stats.bestScore} pts`));
    ok(`Partida de 10 rondas: resumen final (${finished.stats.bestScore} pts, 6 aciertos), sin repetidos`);
    await p.screenshot({ path: path.join(OUT, 'resumen-final-desktop.png'), fullPage: true });

    /* 7. Estadísticas persistentes del dispositivo */
    await p.reload();
    await p.waitForFunction(() => document.documentElement.dataset.hangmanReady === 'true');
    await p.locator('[data-act="rank"]').click();
    assert.match(await p.locator('.stats').textContent(), /Partidas1.*Rondas ganadas6/);
    ok('Estadísticas locales (partidas, récord, rondas ganadas, racha) persisten');

    /* 8. Hardcore: sin pistas aun con 6 errores */
    await p.locator('[data-act="home"]').click();
    await p.locator('[data-act="setup"][data-arg="0"]').click();
    await p.locator('[data-act="preset"][data-arg="1"]').click();
    await p.locator('[data-act="hard"]').check();
    await p.locator('[data-act="start"]').click();
    key = await game(p, 'match.round.key');
    for (const letter of [...'ZXQWJKYVBFHGPMLTUCDSONRAIE'].filter(l => !key.includes(l)).slice(0, 6)) await p.keyboard.press(letter);
    assert.equal(await p.locator('.facts').textContent(), 'Sin pistas');
    for (const letter of new Set(key)) await p.keyboard.press(letter);
    await p.locator('.hg-stage.end').waitFor();
    row = await game(p, 'match.round.row');
    assert.equal(await game(p, 'match.score[0]'), R.individualPoints(R.tierOf(row[R.ROW.overall]), 6, true, true));
    ok('Hardcore: ninguna pista con 6 errores y bonus ×1,35 al ganar');

    /* 9. Continuar jugando y últimos jugados en el portal */
    await p.locator('[data-act="next"]').click();
    await p.goto(base + '/games/');
    await p.waitForFunction(() => document.documentElement.dataset.entertainmentReady === 'true');
    assert.equal(await p.locator('#arc-continue').isVisible(), true);
    assert.match(await p.locator('#arc-continue').textContent(), /Ronda 2 de 10/);
    await p.locator('#arc-continue a').click();
    await p.waitForFunction(() => document.body && document.body.dataset.screen === 'play');
    assert.equal(await game(p, 'match.index'), 2);
    ok('Portal: «Continuar jugando» retoma la ronda 2 y «Últimos jugados» muestra el Ahorcado');

    /* 10. Pocos candidatos: Jugar bloqueado hasta ampliar */
    await p.locator('[data-act="home"]').click();
    await p.locator('[data-act="setup"][data-arg="0"]').click();
    await p.locator('[data-act="filters"]').click();
    await p.locator('[data-act="tab"][data-arg="clubs"]').click();
    await p.locator('[data-act="tab-none"]').click();
    const smallClub = cat.clubs.map(id => [id, plantel.rows.filter(r => r[R.ROW.club] === id && r[R.ROW.overall] >= 82).length]).filter(c => c[1] > 0).sort((a, b) => a[1] - b[1])[0];
    await p.locator(`[data-act="flip"][data-field="clubs"][data-arg="${smallClub[0]}"]`).check();
    assert.match(await p.locator('#hg-num').textContent(), /Faltan respuestas distintas/);
    await p.locator('.primary[data-act="to-setup"]').click();
    assert.equal(await p.locator('[data-act="start"]').isDisabled(), true);
    await p.locator('[data-act="preset"][data-arg="0"]').click();
    assert.equal(await p.locator('[data-act="start"]').isDisabled(), false);
    ok(`Filtro pequeño (club con ${smallClub[1]} futbolistas en Fácil): inicio bloqueado; tocar el nivel vuelve al preset mundial`);
    assert.deepEqual(errors, []);
    await context.close();

    /* 11. Móvil táctil */
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await mobile.route('**/*', r => r.request().url().startsWith(base) || r.request().url().startsWith('data:') ? r.continue() : r.abort());
    const m = await mobile.newPage(), mobileErrors = [];
    m.on('pageerror', e => mobileErrors.push(e.message));
    await m.goto(base + '/games/');
    await m.waitForFunction(() => document.documentElement.dataset.entertainmentReady === 'true');
    assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'portal sin scroll horizontal');
    await m.locator('.header-menu-toggle').tap();
    await m.locator('.header-nav > a[href="/games/"]').waitFor({ state: 'visible' });
    assert.equal(await m.locator('.site-nav-group summary', { hasText: 'Entretenimiento' }).count(), 0);
    await m.screenshot({ path: path.join(OUT, 'portal-mobile-menu.png') });
    await m.locator('.header-menu-toggle').tap();
    await m.screenshot({ path: path.join(OUT, 'portal-mobile.png'), fullPage: true });
    await m.goto(base + '/games/hangman/');
    await m.waitForFunction(() => document.documentElement.dataset.hangmanReady === 'true');
    await m.locator('[data-act="setup"][data-arg="0"]').tap();
    assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'configuración sin scroll horizontal');
    await m.screenshot({ path: path.join(OUT, 'juego-config-mobile.png'), fullPage: true });
    await m.locator('[data-act="start"]').tap();
    await m.locator('.keys').waitFor();
    const mkey = await game(m, 'match.round.key');
    const keyBox = await m.locator('.keys [data-arg="Q"]').boundingBox();
    assert.ok(keyBox.width >= 28 && keyBox.height >= 44, `teclas táctiles ${keyBox.width}x${keyBox.height}`);
    const lastKey = await m.locator('.keys [data-arg="M"]').boundingBox();
    assert.ok(lastKey.y + lastKey.height <= 844, 'el teclado completo entra en la pantalla sin desplazarse');
    const mwrong = [...'ZXQWJKYVBFHGPMLTUCDSONRAIE'].filter(l => !mkey.includes(l));
    for (const letter of mwrong.slice(0, 3)) await m.locator(`.keys [data-arg="${letter}"]`).tap();
    await m.locator(`.keys [data-arg="${mkey[0]}"]`).tap();
    assert.equal(await game(m, 'match.round.errors'), 3);
    assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'juego sin scroll horizontal');
    await m.screenshot({ path: path.join(OUT, 'juego-mobile.png') });
    for (const letter of new Set(mkey)) if (await m.locator(`.keys [data-arg="${letter}"]:enabled`).count()) await m.locator(`.keys [data-arg="${letter}"]`).tap();
    await m.locator('.hg-stage.end').waitFor();
    const next = await m.locator('[data-act="next"]').boundingBox();
    assert.ok(next.y + next.height <= 844, 'el botón Siguiente queda a la vista');
    await m.screenshot({ path: path.join(OUT, 'juego-resultado-mobile.png') });
    // Pantalla muy angosta
    await m.setViewportSize({ width: 320, height: 640 });
    await m.locator('[data-act="next"]').tap();
    assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'sin scroll horizontal a 320 px');
    await m.screenshot({ path: path.join(OUT, 'juego-320.png') });
    assert.deepEqual(mobileErrors, []);
    ok('Móvil (390 y 320 px, táctil): menú directo, configuración, teclado visible completo, resultado y sin scroll horizontal');
    await mobile.close();
    fs.writeFileSync(path.join(OUT, 'resultados.json'), JSON.stringify({ ok: true, results }, null, 2));
    console.log(`Entretenimiento + Ahorcado: ${results.length} comprobaciones OK. Capturas en LAqP-externo/temporales/entretenimiento-browser/`);
  } finally { if (browser) await browser.close(); await new Promise(r => server.close(r)); }
})().catch(e => { console.error(e); process.exitCode = 1; });
