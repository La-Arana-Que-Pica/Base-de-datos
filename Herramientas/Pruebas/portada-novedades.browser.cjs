/* Portada: «Actualización de diciembre», última edición V4 y enlaces, en cinco idiomas y tres anchos.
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
    assert.match(text, /V4/); assert.doesNotMatch(await page.locator('main').innerText(), /V5/, where);
    const links = await news.locator('a').evaluateAll(all => all.map(a => a.getAttribute('href')));
    assert.equal(links.filter(href => /spider-patch\/2026\/v4\//.test(href)).length, 2, where);
    for (const href of links) { assert.ok(!/\.html/.test(href)); assert.ok(fs.existsSync(find(href)), `${where}: ${href}`); if (lang !== 'es') assert.ok(href.startsWith(`/${lang}/`), `${where}: ${href}`); }
    if (shots) await news.screenshot({ path: `${shots}/novedades-${lang}-${width}.png` });
    await news.locator('summary').click(); assert.equal(await news.locator('details li:visible').count(), update.more.length);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where} desborda`);
    assert.deepEqual(await news.evaluate(box => [...box.querySelectorAll('h3,h4,p,li,a')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)), [], where);
    if (shots) await page.screenshot({ path: `${shots}/portada-${lang}-${width}.png`, fullPage: true });
    assert.deepEqual(errors, [], where); await page.close();
  })));
  await browser.close(); server.close(); console.log('Portada y novedades: ok');
})().catch(error => { console.error(error); process.exit(1); });
