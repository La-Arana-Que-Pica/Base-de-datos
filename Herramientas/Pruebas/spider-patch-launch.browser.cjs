/* Páginas de lanzamiento de Spider Patch (PC y PS4/PS5) en cinco idiomas y cuatro anchos.
 * Uso: LAQP_CHROMIUM=… node Herramientas/Pruebas/spider-patch-launch.browser.cjs [carpeta de capturas] */
const assert = require('node:assert/strict');
const fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '../..'), shots = process.argv[2];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' };
const find = url => { let file = path.join(root, decodeURIComponent(new URL(url, 'http://x').pathname)); if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html'); return file; };
const server = http.createServer((q, r) => fs.readFile(find(q.url), (error, body) => (error ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TYPES[path.extname(find(q.url))] || 'application/octet-stream' }).end(body))));
const read = name => JSON.parse(fs.readFileSync(path.join(root, 'Herramientas/Recursos/Spider-Patch', name), 'utf8'));
const data = read('lanzamiento-v5.json'), version = read('publicado.json').versions.find(v => v.id === data.version_id);
const pack = read('catalogo.json').face_packs.find(f => f.id === data.facepack_id);
const urls = platform => version.editions.find(e => e.platform === platform).downloads[0].files.map(f => f.url);
// Exclusivo de PC: no puede aparecer en la página de consolas.
const ONLY_PC = /face ?pack|PES2018\.exe|DpFileList|soundtrack|SmokePatch|\.cpk|EDIT0000/i;

(async () => {
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM });
  const run = async (lang, pc, width) => {
    const where = `${lang} ${pc ? 'PC' : 'PS'} ${width}`, errors = [];
    const context = await browser.newContext({ viewport: { width, height: 850 }, permissions: ['clipboard-read', 'clipboard-write'] }), page = await context.newPage();
    await page.addInitScript(l => { try { localStorage.setItem('laqpDatabaseLanguage', l); localStorage.setItem('laqp-cookie-consent', 'denied'); } catch { /* about:blank */ } }, lang);
    await page.route(url => url.origin !== base, route => route.abort());
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
    await page.goto(`${base}${lang === 'es' ? '' : '/' + lang}/spider-patch/2026/v5/${pc ? 'pc' : 'option-file'}/`);
    const info = await page.evaluate(() => ({
      dir: document.documentElement.dir, h1: document.querySelectorAll('h1').length, text: document.querySelector('main').innerText, html: document.querySelector('main').textContent,
      over: document.documentElement.scrollWidth - innerWidth, parts: [...document.querySelectorAll('.sl-parts:not(.sl-parts-face) a')].map(a => a.href), face: [...document.querySelectorAll('#descarga #face-pack .sl-parts-face a')].map(a => a.href),
      links: [...document.querySelectorAll('main a[href^="/"]')].map(a => a.getAttribute('href')), anchors: [...document.querySelectorAll('main a[href^="#"]')].filter(a => !document.getElementById(a.getAttribute('href').slice(1))).map(a => a.href),
      steps: document.querySelectorAll('.sl-step').length, leagues: document.querySelectorAll('.sl-leagues li').length, alt: document.querySelectorAll('main img:not([alt])').length,
      cut: [...document.querySelectorAll('.sl h1,.sl h2,.sl h3,.sl p,.sl b,.sl .sl-part,.sl .sl-cta')].filter(x => x.offsetParent && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline').map(x => x.textContent.slice(0, 40)) }));
    assert.equal(info.dir, lang === 'ar' ? 'rtl' : 'ltr', where); assert.equal(info.h1, 1, where); assert.ok(info.over <= 0, `${where} desborda ${info.over}`);
    assert.deepEqual(info.cut, [], where); assert.equal(info.alt, 0, where); assert.deepEqual(info.anchors, [], where);
    assert.deepEqual(info.parts, urls(pc ? 'pc' : 'playstation'), where); assert.deepEqual(info.face, pc ? pack.files.map(f => f.url) : [], where);
    assert.equal(info.steps, pc ? 12 : 8, where); assert.equal(info.leagues, 24, where); assert.doesNotMatch(info.html, /\{\w+\}|undefined|None/, where);
    if (!pc) assert.doesNotMatch(info.html, ONLY_PC, where);
    for (const href of new Set(info.links)) { assert.ok(!/\.html/.test(href) && fs.existsSync(find(href)), `${where}: ${href}`); if (lang !== 'es' && !href.startsWith('/assets/')) assert.ok(href.startsWith(`/${lang}/`), `${where}: ${href}`); }
    await page.locator('#descarga > .sp-password button').click(); await page.waitForTimeout(100); assert.equal(await page.evaluate(() => navigator.clipboard.readText()).catch(() => 'LAqP'), 'LAqP', where);
    if (pc) {
      await page.locator('.sl-gallery .sl-shot').first().click(); const viewer = page.locator('.sl-viewer'); assert.ok(await viewer.isVisible(), where);
      const first = await viewer.locator('img').getAttribute('src'); await viewer.locator('[data-sl=next]').click(); assert.notEqual(await viewer.locator('img').getAttribute('src'), first);
      await page.keyboard.press('Escape'); assert.ok(!await viewer.isVisible(), where);
    }
    if (shots) { await page.evaluate(async () => { scrollTo(0, 0); await Promise.all([...document.images].filter(i => i.offsetParent).map(i => { i.loading = 'eager'; return i.decode().catch(() => 0); })); }); await page.screenshot({ path: `${shots}/${pc ? 'pc' : 'ps'}-${lang}-${width}.png`, fullPage: true }); }
    assert.deepEqual(errors, [], where); await context.close();
  };
  const jobs = ['es', 'en', 'pt', 'it', 'ar'].flatMap(l => [true, false].flatMap(pc => [1440, 1024, 768, 375].map(w => [l, pc, w])));
  await Promise.all(Array.from({ length: 5 }, async () => { while (jobs.length) await run(...jobs.shift()); }));
  // Sin JavaScript siguen las descargas.
  const plain = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await plain.goto(base + '/spider-patch/2026/v5/pc/'); assert.equal(await plain.locator('.sl-part:visible').count(), 8);
  await browser.close(); server.close(); console.log('Lanzamiento V5: ok');
})().catch(error => { console.error(error); process.exit(1); });
