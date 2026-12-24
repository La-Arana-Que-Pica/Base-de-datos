'use strict';
/* Arquitectura: cada URL anterior llega a su página nueva conservando parámetros y fragmento, y cada página pública
   carga sin errores de consola, recursos 404 ni desborde horizontal. LAQP_CHROMIUM = navegador; PAGES=filtro opcional. */
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require(process.env.PLAYWRIGHT || path.join(process.env.USERPROFILE || process.env.HOME, '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const ROOT = path.resolve(__dirname, '../..'), routes = JSON.parse(fs.readFileSync(path.join(ROOT, 'Herramientas/Recursos/rutas.json'), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg' };
const server = http.createServer((q, r) => {
  let file = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (file.endsWith(path.sep)) file += 'index.html';
  fs.readFile(file, (e, b) => { if (e) return r.writeHead(404).end('404'); r.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream'); r.end(b); });
});
const failures = []; let total = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) { failures.push(name); console.log('✗', name, String(detail).slice(0, 400)); } };
const KNOWN_MISSING = /\/database\/(?:tacticas\/teams\/|DTs\/escudos\/)|\/favicon\.ico$/;
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM || undefined });
  const LANGS = ['', '/en', '/pt', '/it', '/ar'];
  const jobs = [];
  for (const p of Object.values(routes.paginas)) for (const l of LANGS) if (fs.existsSync(path.join(ROOT, l, p.ruta, 'index.html'))) jobs.push({ url: l + p.ruta });
  for (const s of Object.values(routes.guias)) for (const l of LANGS) if (fs.existsSync(path.join(ROOT, l, 'guides', s, 'index.html'))) jobs.push({ url: `${l}/guides/${s}/` });
  jobs.push({ url: '/' }, { url: '/en/' }, { url: '/ar/' }, { url: '/404.html' }, { url: '/tactics/brasil-1970/' }, { url: '/managers/xabi-alonso-2026/' }, { url: '/spider-patch-db/' }, { url: '/spider-patch-db/players/' });
  const old = [];
  for (const p of Object.values(routes.paginas)) for (const o of p.antes) old.push([o, p.ruta]);
  for (const [a, b] of Object.entries(routes.guias)) old.push([`/guia/${a}/`, `/guides/${b}/`]);
  old.push(['/articulo.html', '/guides/'], ['/articulo.html?id=importar-kits-pes-2018', '/guides/configure-kits-pes-2018/'], ['/downloads.html', '/spider-patch/'], ['/database/DTs/xabi%20alonso-2026/', '/managers/xabi-alonso-2026/']);
  for (const [from, to] of old) jobs.push({ old: from, to });
  const list = jobs.filter(j => !process.env.PAGES || new RegExp(process.env.PAGES).test(j.url || j.old));
  const run = async job => {
    const context = await browser.newContext({ viewport: { width: job.width || 1280, height: 860 } });
    await context.route(u => !u.href.startsWith(base), r => r.abort());
    const page = await context.newPage(), errors = [], missing = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|ERR_BLOCKED|supabase|net::/i.test(m.text())) errors.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400 && !KNOWN_MISSING.test(decodeURIComponent(r.url()))) missing.push(r.url().replace(base, '')); });
    try {
      if (job.old) {
        const probe = job.old.includes('?') ? job.old : job.old + '?utm_source=prueba#s=abc';
        await page.goto(base + probe, { waitUntil: 'commit' });
        await page.waitForURL(u => u.pathname === job.to, { timeout: 15000 });
        const u = new URL(page.url());
        check(`${job.old} → ${job.to}`, u.pathname === job.to && (job.old.includes('?') || /downloads|articulo/.test(job.old) || (u.searchParams.get('utm_source') === 'prueba' && u.hash.length > 1)), page.url());
      } else {
        await page.goto(base + job.url, { waitUntil: 'load' }); await page.waitForTimeout(500);
        const info = await page.evaluate(() => ({ h1: document.querySelectorAll('h1').length, nav: document.querySelectorAll('#header .header-nav details').length, over: document.documentElement.scrollWidth - innerWidth, broken: [...document.images].filter(i => i.complete && !i.naturalWidth && i.getAttribute('src') && i.src.startsWith(location.origin)).map(i => i.getAttribute('src')) }));
        check(`${job.url} sin errores de consola`, !errors.length, errors.join(' | '));
        check(`${job.url} sin recursos 404`, !missing.length, missing.join(' '));
        check(`${job.url} menú con 2 grupos`, info.nav === 2, info.nav);
        check(`${job.url} sin desborde a 1280`, info.over <= 0, info.over);
        await page.setViewportSize({ width: 375, height: 800 }); await page.waitForTimeout(150);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        check(`${job.url} sin desborde a 375`, over <= 0, over);
      }
    } catch (e) { check(job.url || job.old, false, e.message + errors.join('|')); }
    await context.close();
  };
  const queue = [...list];
  await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await run(queue.shift()); }));
  await browser.close(); server.close();
  console.log(`${total - failures.length}/${total} comprobaciones correctas`);
  process.exitCode = failures.length ? 1 : 0;
})();
