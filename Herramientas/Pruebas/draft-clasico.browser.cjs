// LAqP Draft público (/games/draft/): menú, descarga diferida, una partida completa, idiomas y redirecciones de /draft/.
// Uso: node Herramientas/Pruebas/draft-clasico.browser.cjs   (LAQP_CHROMIUM: ruta del navegador)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const OTHER_MODES = /career-catalog|album-catalog|js\/expansion\/|ui\/(?:expansion|ecosystem|menuShell)|campaignPersistence|accounts\/game|survival\/boot/;

async function open(browser, base, url, options) {
  const context = await browser.newContext(options), page = await context.newPage(), problems = [], requests = [];
  await page.addInitScript(() => localStorage.setItem('laqp-draft-motion', 'reduced'));
  await page.route(u => !u.href.startsWith(base) && !u.href.startsWith('data:'), r => r.abort());
  page.on('pageerror', e => problems.push(e.message)); page.on('dialog', d => d.accept());
  page.on('response', r => { requests.push(r.url().replace(base, '')); if (r.status() >= 400 && !/\/img\/flags\//.test(r.url())) problems.push(r.status() + ' ' + r.url()); });
  await page.goto(base + url);
  return { context, page, problems, requests };
}
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const screen = page => page.evaluate(async () => (await import('/draft/js/state.js')).state.currentScreen);

async function play(page) {
  await page.waitForSelector('[data-choice-formation]'); assert.ok(await fits(page), 'formación sin desborde');
  await page.locator('[data-choice-formation]').first().click(); await page.click('#btn-start-draft');
  await page.locator('[data-coach-id]').first().click(); assert.ok(await fits(page), 'cancha sin desborde');
  for (let i = 0; i < 23; i++) {
    await page.locator('[data-draft-slot]').first().click();
    assert.equal(await page.locator('.candidates-grid .player-card').count(), 5);
    await page.locator('.candidates-grid .player-card').first().click();
    await page.waitForFunction(() => !document.querySelector('.pick-panel'));
  }
  for (let i = 0; i < 20; i++) {
    const now = await screen(page); assert.ok(await fits(page), now + ' sin desborde');
    if (now === 'CAMPAIGN_END') {
      const glory = page.locator('[data-glory-continue]'); if (await glory.count()) await glory.click();
      return;
    }
    await page.locator({ REVIEW: '#btn-preview-rival', MATCH: '[data-quick-skip]', MATCH_RESULT: '#btn-advance-tournament' }[now]).first().click();
    await page.waitForFunction(async previous => (await import('/draft/js/state.js')).state.currentScreen !== previous, now);
  }
  throw Error('El torneo no terminó');
}

(async () => {
  const server = http.createServer((q, r) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    fs.readFile(f, (e, b) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }).end(b));
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + server.address().port, browser = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM });
  try {
    await Promise.all([
      (async () => { // escritorio, español
        const { context, page, problems, requests } = await open(browser, base, '/games/draft/', { viewport: { width: 1440, height: 900 } });
        assert.equal(await page.locator('[data-draft-play]').count(), 2);
        assert.doesNotMatch(await page.locator('main').innerText(), /carrera|supervivencia|dream team|mi cuenta|iniciar sesión|próximamente|beta/i);
        assert.ok(!requests.some(u => u.startsWith('/draft/js/main.js')), 'el juego se descarga al empezar');
        await page.locator('[data-draft-play=EUROPA]').click(); await play(page);
        assert.ok(!requests.some(u => OTHER_MODES.test(u)), 'no se descarga código de los otros modos');
        await page.click('#btn-final-menu'); await page.locator('#draft-menu').waitFor({ state: 'visible' });
        await page.locator('[data-draft-play=AMERICA]').click(); await page.waitForSelector('[data-choice-formation]');
        await page.click('#btn-back-region'); await page.locator('#draft-menu').waitFor({ state: 'visible' });
        await page.locator('[data-draft-play=AMERICA]').click(); await page.waitForSelector('[data-choice-formation]');
        await page.click('#draft-exit'); await page.locator('#draft-menu').waitFor({ state: 'visible' });
        assert.deepEqual(problems, []); await context.close(); console.log('✓ Escritorio: menú, torneo completo, volver y salir');
      })(),
      (async () => { // celular, árabe
        const { context, page, problems } = await open(browser, base, '/ar/games/draft/', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        assert.ok(await fits(page)); await page.locator('[data-draft-play=AMERICA]').tap(); await play(page);
        assert.doesNotMatch(await page.locator('#draft-game').innerText(), /[¡¿]|\b(partido|equipo|volver|química|jugador)\b/i);
        assert.deepEqual(problems, []); await context.close(); console.log('✓ Celular en árabe: torneo completo sin textos en español');
      })(),
      (async () => { // idiomas y redirecciones
        for (const [lang, h] of [['en', 'How to play'], ['pt', 'Como se joga'], ['it', 'Come si gioca']]) {
          const html = fs.readFileSync(path.join(ROOT, lang, 'games/draft/index.html'), 'utf8'); assert.ok(html.includes(h), lang);
        }
        for (const old of ['/draft/?utm_source=x', '/draft/clasico/?utm_source=x', '/draft/carrera/?utm_source=x', '/draft/classic/?utm_source=x']) {
          const { context, page } = await open(browser, base, old, {}); await page.waitForURL('**/games/draft/?utm_source=x'); await context.close();
        }
        console.log('✓ Idiomas y redirecciones de /draft/ con sus parámetros');
      })()
    ]);
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
