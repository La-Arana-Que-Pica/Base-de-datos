/* Portada: «Actualización de diciembre», última edición V5 y enlaces, en cinco idiomas y tres anchos.
 * Uso: LAQP_CHROMIUM=… node Herramientas/Pruebas/portada-novedades.browser.cjs [carpeta de capturas] [raíz del sitio] */
const assert = require('node:assert/strict');
const fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[3] || path.join(__dirname, '../..')), shots = process.argv[2];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' };
const find = url => { let file = path.join(root, decodeURIComponent(new URL(url, 'http://x').pathname)); if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html'); return file; };
const server = http.createServer((request, response) => fs.readFile(find(request.url), (error, body) => (error ? response.writeHead(404).end() : response.writeHead(200, { 'content-type': TYPES[path.extname(find(request.url))] || 'application/octet-stream' }).end(body))));
const update = JSON.parse(fs.readFileSync(path.join(root, 'Herramientas/Recursos/Portada/portada.json'), 'utf8')).update;
(async () => {
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM });
  await Promise.all(['es', 'en', 'pt', 'it', 'ar'].flatMap(lang => [1360, 768, 360].map(async width => {
    const page = await browser.newPage({ viewport: { width, height: 800 } }), errors = [], where = `${lang} ${width}`;
    await page.addInitScript(language => { try { localStorage.setItem('laqpDatabaseLanguage', language); localStorage.setItem('laqp-cookie-consent', 'denied'); } catch { /* about:blank */ } }, lang);
    await page.route(url => url.origin !== base, route => route.abort());
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + (lang === 'es' ? '/' : `/${lang}/`));
    const news = page.locator('.update');
    assert.equal(await news.locator('h3').innerText(), update.title[lang], where);
    assert.equal(await news.locator('.update-list > ul > li').count(), update.highlights.length);
    const text = await news.innerText();
    assert.match(text, /V5/);
    const links = await news.locator('a').evaluateAll(all => all.map(a => a.getAttribute('href')));
    assert.equal(links.filter(href => /spider-patch\/2026\/v5\//.test(href)).length, 2, where);
    for (const href of links) { assert.ok(!/\.html/.test(href)); assert.ok(fs.existsSync(find(href)), `${where}: ${href}`); if (lang !== 'es') assert.ok(href.startsWith(`/${lang}/`), `${where}: ${href}`); }
    if (shots) await news.screenshot({ path: `${shots}/novedades-${lang}-${width}.png` });
    await news.locator('summary').click(); assert.equal(await news.locator('details li:visible').count(), update.more.length);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where} desborda`);
    assert.deepEqual(await news.evaluate(box => [...box.querySelectorAll('h3,h4,p,li,a')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)), [], where);
    if (shots) await page.screenshot({ path: `${shots}/portada-${lang}-${width}.png`, fullPage: true });
    assert.deepEqual(errors, [], where); await page.close();
  })));
  // «Hora de jugar» avanza sola; se detiene con el puntero encima y si se pide menos movimiento.
  await Promise.all([['es', 1440, 'no-preference'], ['ar', 375, 'no-preference'], ['es', 1440, 'reduce']].map(async ([lang, width, reducedMotion]) => {
    const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion }), page = await context.newPage(), where = `carrusel ${lang} ${width} ${reducedMotion}`;
    await page.goto(base + (lang === 'es' ? '/' : `/${lang}/`));
    const count = () => page.locator('.arcade .rot-nav bdi').innerText();
    await page.locator('.arcade .deck').evaluate(deck => deck.scrollIntoView({ block: 'center' }));
    await page.mouse.move(1, 1);
    const first = await count();
    await page.waitForTimeout(6200);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where}: desborde al deslizar`);
    if (process.argv[2]) await page.screenshot({ path: `${process.argv[2]}/carrusel-${lang}-${width}-${reducedMotion}.png` });
    await page.waitForTimeout(800);
    const second = await count();
    assert.equal(second !== first, reducedMotion !== 'reduce', `${where}: avance automático`);
    assert.equal(await page.locator('.arcade .deck > a.visible').count(), 1, where);
    assert.ok(await page.locator('.arcade .deck > a.visible img').evaluate(img => img.naturalWidth > 0), `${where}: imagen`);
    if (width === 1440 && reducedMotion !== 'reduce') {
      await page.locator('.arcade .deck').hover();
      const held = await count();
      await page.waitForTimeout(7000);
      assert.equal(await count(), held, `${where}: con el puntero encima no avanza`);
      await page.locator('.arcade .rot-nav button').last().click();
      assert.notEqual(await count(), held, `${where}: flecha`);
      await page.mouse.move(1, 1);
      const moved = await count();
      await page.waitForTimeout(7000);
      assert.notEqual(await count(), moved, `${where}: retoma al salir`);
    }
    await context.close();
  }));
  await browser.close(); server.close(); console.log('Portada y novedades: ok');
})().catch(error => { console.error(error); process.exit(1); });
