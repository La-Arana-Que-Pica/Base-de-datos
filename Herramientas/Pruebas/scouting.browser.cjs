'use strict';
// Recorre Scouting Master League como una persona: node Herramientas/Pruebas/scouting.browser.cjs
const assert = require('node:assert/strict');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const os = require('node:os'), { ROOT, base: datos, fakeSave } = require('./fixtures/scouting.cjs');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.csv': 'text/csv', '.svg': 'image/svg+xml' };
const server = http.createServer((request, response) => {
  let file = path.join(ROOT, decodeURIComponent(new URL(request.url, 'http://x').pathname));
  if (!file.startsWith(ROOT)) return response.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(response);
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch(process.env.LAQP_CHROMIUM ? { executablePath: process.env.LAQP_CHROMIUM } : { channel: 'msedge' });
  const open = async (options, url) => {
    const context = await browser.newContext(options), page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(target => !target.href.startsWith(base) && !/^(data|blob):/.test(target.href), route => route.abort());
    await page.goto(base + url);
    return { page, errors, context };
  };
  const URL_BASE = '/tools/scouting-master-league/';
  const state = (page, code) => page.evaluate(`(() => { const s = ScoutingEstado(); return (${code})(s); })()`);
  const planned = page => page.waitForSelector('.sc-need', { timeout: 25000 });
  const temp = fs.mkdtempSync(path.join(process.env.LAQP_TMP || os.tmpdir(), 'scouting-'));

  async function desktop() {
    const { page, errors, context } = await open({ viewport: { width: 1440, height: 900 } }, URL_BASE);
    // Ligas en el orden de la base → clubes → volver.
    await page.waitForSelector('.sc-league');
    assert.ok(await page.locator('.sc-league').count() >= 15);
    await page.locator('.sc-league').first().click();
    assert.ok(await page.locator('#sc-leagues .sc-club').count() >= 10);
    await page.click('.sc-league-head button');
    assert.ok(await page.isVisible('.sc-league'));
    // Promesas menores de 21, con enlace a fichas que existen.
    const links = await page.$$eval('#sc-promises a', list => list.map(link => link.getAttribute('href')));
    assert.equal(links.length, 12);
    for (const href of links) assert.ok(fs.existsSync(path.join(ROOT, decodeURIComponent(href), 'index.html')), href);

    // Buscar por nombre, sin tildes, con teclado.
    await page.fill('#sc-search', 'zzzz');
    assert.match(await page.textContent('#sc-found'), /No/);
    await page.fill('#sc-search', 'velez');
    assert.equal(await page.locator('#sc-found [data-pick]').count(), 1);
    await page.fill('#sc-search', 'river plate');
    await page.keyboard.press('Enter');
    await planned(page);
    assert.equal(page.url(), `${base}${URL_BASE}?club=138`);
    assert.equal(await page.isVisible('#sc-about'), false);
    assert.equal(await page.locator('.sc-pitch [data-place]').count(), 11);
    assert.ok(await page.locator('.sc-pick').count() >= 6);
    assert.ok(await page.$$eval('.sc-pick', list => list.every(card => card.querySelector('.sc-because').textContent.trim() && card.querySelector('.sc-chance').textContent.trim())));

    // Guardar conserva el formato que ya usan las listas de la gente.
    await page.evaluate(() => localStorage.setItem('laqp_scouted_players', JSON.stringify([{ playerId: '7511', teamId: '2700', name: 'L. Messi', pos: 'DC', overall: 88, age: 39, teamName: 'Inter Miami', leagueName: '', fit: 70, savedAt: 1 }])));
    await page.locator('[data-save]').first().click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('laqp_scouted_players')));
    assert.equal(saved.length, 2);
    assert.deepEqual(Object.keys(saved[0]).sort(), ['age', 'fit', 'leagueName', 'name', 'overall', 'playerId', 'pos', 'savedAt', 'teamId', 'teamName']);
    await page.click('#sc-work [data-act=saved]');
    assert.equal(await page.locator('.sc-saved li').count(), 2);
    await page.locator('[data-unsave]').first().click();
    assert.equal(await page.locator('.sc-saved li').count(), 1);
    await page.keyboard.press('Escape');

    // Informe, con enlace a una ficha que existe, y jugadores parecidos.
    await page.locator('.sc-pick-open').first().click();
    const profile = await page.getAttribute('.sc-dialog footer a', 'href');
    assert.ok(fs.existsSync(path.join(ROOT, decodeURIComponent(profile), 'index.html')), profile);
    await page.click('[data-similar]');
    assert.equal(await page.getAttribute('[data-goal=todos]', 'aria-pressed'), 'true');

    // Cada puesto y objetivo: rápido, sin propios ni rivales y con las edades pedidas.
    const banned = ['138', ...datos.clubs.get('138').rivals];
    for (const index of [0, 2, 5, 10]) {
      await page.locator('.sc-pitch [data-place]').nth(index).click();
      for (const goal of ['titular', 'suplente', 'sucesor', 'promesa', 'experiencia', 'todos']) {
        const started = Date.now();
        await page.click(`[data-goal=${goal}]`);
        assert.ok(Date.now() - started < 2500, `${index}/${goal} tardó ${Date.now() - started} ms`);
        const list = await state(page, 's => s.items.map(item => [item.player.club.id, item.player.age])');
        assert.ok(list.every(([club]) => !banned.includes(club)), `${index}/${goal}`);
        if (goal === 'promesa') assert.ok(list.every(([, age]) => age <= 20), goal);
        if (goal === 'experiencia') assert.ok(list.every(([, age]) => age >= 30), goal);
      }
    }

    // Filtros, aviso de rango imposible, limpieza, orden y «Ver más».
    const total = await state(page, 's => s.items.length');
    await page.fill('[data-filter=maxAge]', '25'); await page.keyboard.press('Tab');
    assert.ok(await state(page, 's => s.items.length > 0 && s.items.every(item => item.player.age <= 25)'));
    await page.fill('[data-filter=minAge]', '30'); await page.keyboard.press('Tab');
    assert.match(await page.textContent('#sc-live'), /mínimo/);
    await page.click('[data-act=reset]');
    assert.equal(await state(page, 's => s.items.length'), total);
    await page.selectOption('[data-filter=market]', 'pais');
    assert.ok(await state(page, 's => s.items.length > 0 && s.items.every(item => item.player.club.country === s.club.country)'));
    await page.click('[data-act=reset]');
    await page.selectOption('[data-filter=sort]', 'media');
    assert.ok(await state(page, 's => s.items.every((item, at) => !at || s.items[at - 1].value >= item.value)'));
    await page.click('[data-act=more]');
    assert.equal(await page.locator('.sc-row').count(), 16);

    // Comparar hasta tres, junto al titular propio.
    for (const index of [0, 1, 2]) await page.locator('[data-compare]').nth(index).click();
    assert.equal(await page.locator('[data-compare]').nth(3).isDisabled(), true);
    await page.click('[data-act=compare]');
    assert.equal(await page.locator('.sc-table thead th').count(), 4);
    await page.keyboard.press('Escape');

    // Otra táctica cambia el plan, se recuerda y se puede volver a la original.
    await page.click('[data-act=plan]');
    const before = await state(page, 's => s.plan.needs.flatMap(need => need.options.map(item => item.player.id)).join()');
    await page.click('[data-act=tactic]');
    await page.click('[data-shape="4-3-3"]');
    await page.locator('[name=estilo][value="1"]').evaluate(input => input.closest('label').click());
    await page.click('#sc-tactic [type=submit]');
    await planned(page);
    assert.equal(await state(page, 's => s.tactic.formation'), '4-3-3');
    assert.notEqual(await state(page, 's => s.plan.needs.flatMap(need => need.options.map(item => item.player.id)).join()'), before);
    await page.reload(); await planned(page);
    assert.equal(await state(page, 's => s.tactic.formation'), '4-3-3');
    await page.click('[data-act=tactic]'); await page.click('[data-act=original]');
    assert.equal(await state(page, 's => s.plan.needs.flatMap(need => need.options.map(item => item.player.id)).join()'), before);

    // Cambiar club, volver con el navegador y recientes.
    await page.click('[data-act=change]');
    assert.equal(await page.isVisible('#sc-start'), true);
    await page.goBack(); await planned(page);
    await page.goto(base + URL_BASE);
    await page.waitForSelector('#sc-recent .sc-club');
    assert.deepEqual(errors, []);
    await context.close();
  }

  // La partida se lee en el navegador: ningún pedido lleva el archivo afuera.
  async function partida() {
    const { page, errors, context } = await open({ viewport: { width: 1280, height: 900 } }, URL_BASE);
    const posts = []; page.on('request', request => { if (request.method() !== 'GET') posts.push(request.url()); });
    const player = datos.clubs.get('138').squad[0], good = path.join(temp, 'ML00000000'), bad = path.join(temp, 'cualquiera');
    fs.writeFileSync(good, Buffer.from(fakeSave({ change: row => row.id === player.id ? { ...row, age: 39 } : row }))); fs.writeFileSync(bad, 'no es una partida');
    const size = fs.readFileSync(good);
    await page.waitForSelector('.sc-league');
    await page.click('[data-act=import]');
    await page.setInputFiles('#sc-file', bad);
    await page.waitForSelector('.sc-error');
    assert.match(await page.textContent('.sc-error'), /no es una partida/);
    await page.setInputFiles('#sc-file', good);
    await planned(page);
    assert.match(await page.textContent('.sc-save-note'), /1\/2\/2027.*Spider Patch/s);
    assert.equal(await state(page, `s => s.club.squad.find(row => row.id === '${player.id}').age`), 39);
    assert.ok(size.equals(fs.readFileSync(good)));
    assert.deepEqual(posts, []);
    await page.click('[data-act=change]');
    assert.equal(await page.isVisible('#sc-start'), true);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // Celular y tablet: sin desborde, cancha sin espejar, botones cómodos y textos traducidos.
  async function small(language, width) {
    const { page, errors, context } = await open({ viewport: { width, height: 800 }, isMobile: width < 700, hasTouch: true }, `${language}${URL_BASE}?club=258`);
    const flat = async where => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${language} ${width} ${where}`);
    await planned(page); await flat('plan');
    const [left, right] = await page.$$eval('.sc-pitch [data-place]', list => { const xs = list.map(row => row.getBoundingClientRect().left); return [xs, ScoutingEstado().tactic.slots.map(slot => slot.x)]; });
    assert.ok(left.every((x, a) => left.every((y, b) => right[a] - right[b] < 20 || x > y)), 'cancha espejada');
    await page.locator('[data-need]').first().click(); await flat('puesto');
    const low = await page.$$eval('.sc-pitch button,.sc-goal button,.sc-row-actions button,.sc-save', list => list.filter(button => { const box = button.getBoundingClientRect(); return box.width && box.height < 44; }).length);
    assert.equal(low, 0);
    if (language) assert.doesNotMatch(await page.innerText('#sc-work'), /titular|Candidatos|Filtros|años|Realista/);
    await page.click('[data-act=tactic]'); await flat('táctica');
    assert.deepEqual(await page.evaluate(() => { const box = document.querySelector('#sc-dialog'), edge = box.getBoundingClientRect(); return box.scrollWidth <= box.clientWidth + 1 ? [] : [...box.querySelectorAll('*')].filter(item => { const at = item.getBoundingClientRect(); return at.right > edge.right + 1 || at.left < edge.left - 1; }).slice(0, 5).map(item => `${item.tagName}.${item.className} ${item.textContent.slice(0, 30)}`); }), [], 'diálogo con desborde');
    assert.deepEqual(errors, []);
    await context.close();
  }

  try {
    await Promise.all([desktop(), partida(), small('', 390), small('/ar', 390), small('/en', 820)]);
    console.log('scouting: ok');
  } finally { await browser.close(); server.close(); fs.rmSync(temp, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exit(1); });
