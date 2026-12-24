/* Face Pack V2: lista única en CSV, búsqueda, descargas y presentación en cinco idiomas, escritorio y celular.
 * Uso: LAQP_CHROMIUM=… node Herramientas/Pruebas/facepack.browser.cjs [carpeta de capturas] */
const assert = require('node:assert/strict');
const fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../..'), shots = process.argv[2];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.csv': 'text/csv', '.txt': 'text/plain', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((request, response) => {
  let file = path.join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname));
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  fs.readFile(file, (error, body) => (error ? response.writeHead(404).end() : response.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(body)));
});
(async () => {
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM });
  const csv = fs.readFileSync(path.join(root, 'database/facepacks/facepack-v2.csv'), 'utf8').replace(/^\uFEFF/, '').trim().split('\r\n').slice(1).map(line => line.split(';'));
  assert.equal(csv.length, 1382); assert.equal(new Set(csv.map(row => row[0])).size, 1382); assert.deepEqual(csv.filter(row => !row[1]), [['4034', '']]);
  const txt = fs.readFileSync(path.join(root, 'database/facepacks/facepack-v2.txt'), 'utf8'); for (const [id, name] of csv) assert.ok(new RegExp(`(^|\\n)${id} +${(name || '(sin identificar)').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\r?(\\n|$)`).test(txt), id);
  const titles = new Set();
  await Promise.all(['es', 'en', 'pt', 'it', 'ar'].flatMap(lang => [1360, 768, 360].map(async width => {
    const page = await browser.newPage({ viewport: { width, height: 800 } }), errors = [], wanted = [];
    await page.addInitScript(language => { try { localStorage.setItem('laqpDatabaseLanguage', language); localStorage.setItem('laqp-cookie-consent', 'denied'); } catch { /* about:blank */ } }, lang);
    await page.route(url => url.origin !== base, route => route.abort());
    page.on('pageerror', error => errors.push(error.message)); page.on('request', request => { if (request.url().endsWith('.csv')) wanted.push(request.url()); });
    const url = `${lang === 'es' ? '' : `/${lang}`}/spider-patch/face-packs/v2/`;
    await page.goto(base + url);
    if (width === 1360) { titles.add(await page.title()); assert.equal(await page.locator('link[rel=alternate][hreflang]').count(), 6); assert.ok((await page.locator('link[rel=canonical]').getAttribute('href')).endsWith(url)); }
    const parts = await page.locator('#descarga a').evaluateAll(all => all.map(a => a.href)); assert.equal(await page.locator('#descarga .sp-password-value').innerText(), 'LAqP'); assert.equal(await page.locator('#instalacion .sp-pack-list li').count(), 4);
    assert.deepEqual(parts.map(href => href.match(/^https:\/\/sharemods\.com\/[a-z0-9]{12}\/Spider_Patch_Facepack_V2\.part(\d)\.rar\.html$/)?.[1]), ['1', '2', '3', '4']); assert.equal(new Set(parts).size, 4);
    assert.equal(await page.locator('#instalacion ol li').count(), 5);
    if (shots) await page.screenshot({ path: `${shots}/fp-${lang}-${width}.png`, fullPage: true });
    await page.locator('#jugadores').scrollIntoViewIfNeeded(); await page.locator('.sp-players li').first().waitFor();
    const visible = () => page.locator('.sp-players li:not([hidden])').count();
    assert.equal(await visible(), 1382); assert.equal(wanted.length, 1);
    for (const [query, count, name] of [['guimaraes', null, 'Bruno Guimarães'], ['115444', 1, 'Lee Kang-In'], ['zzzz', 0]]) {
      await page.fill('#sp-player-query', query); const shown = await visible(); if (count !== null) assert.equal(shown, count);
      if (name) assert.ok((await page.locator('.sp-players li:not([hidden])').allInnerTexts()).some(text => text.includes(name)), name);
    }
    assert.ok((await page.locator('.sp-search-status').innerText()).length > 5); await page.fill('#sp-player-query', '');
    for (const link of await page.locator('.sp-pack-lists a').all()) assert.ok((await page.request.get(base + await link.getAttribute('href'))).ok());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang} ${width} desborda`);
    assert.equal(await page.locator('.sp-pack-shots img').count(), 2);
    if (shots) await page.locator('#jugadores').screenshot({ path: `${shots}/fp-lista-${lang}-${width}.png` });
    assert.deepEqual(errors, []); await page.close();
  })));
  assert.equal(titles.size, 5);
  const catalog = await browser.newPage(); await catalog.goto(`${base}/spider-patch/face-packs/`); assert.deepEqual(await catalog.locator('.sp-edition h2').allInnerTexts(), ['Face Pack V2', 'Face Pack V1'], 'de la más nueva a la más vieja');
  await browser.close(); server.close(); console.log('ok facepack');
})().catch(error => { console.error(error); process.exit(1); });
