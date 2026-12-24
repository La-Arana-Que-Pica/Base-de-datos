'use strict';
// Publicaciones de Spider Patch y biblioteca de Soundtracks (diseño editorial 2026-12) + menú general.
// Uso: node Herramientas/Pruebas/spider-patch-publicaciones.browser.cjs
//   SP_OUT=<carpeta>   salida generada a probar antes de copiarla al sitio (opcional; por defecto, el sitio)
//   LAQP_CHROMIUM=<exe> navegador Chromium (opcional)
// Sin red externa: las descargas, Spotify y YouTube se comprueban por el HTML, sin pedirlos.
const path = require('path');
const os = require('os');
const fs = require('fs');
const http = require('http');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));

const ROOT = path.resolve(__dirname, '..', '..');
const ROOTS = [process.env.SP_OUT, ROOT].filter(Boolean);
const MODEL = JSON.parse(fs.readFileSync(path.join(ROOT, 'Herramientas/Recursos/Spider-Patch/publicado.json'), 'utf8'));
const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, 'Herramientas/Recursos/Spider-Patch/catalogo.json'), 'utf8'));
const LANGS = ['es', 'en', 'pt', 'it', 'ar'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

function serve() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return res.writeHead(400).end(); }
      const rel = '.' + p + (p.endsWith('/') ? 'index.html' : '');
      for (const root of ROOTS) {
        const file = path.resolve(root, rel);
        if (file.startsWith(path.resolve(root)) && fs.existsSync(file) && fs.statSync(file).isFile()) {
          res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
          return fs.createReadStream(file).pipe(res);
        }
      }
      res.writeHead(404).end('404');
    });
    server.listen(0, '127.0.0.1', () => resolve({ base: 'http://127.0.0.1:' + server.address().port, close: () => server.close() }));
  });
}

const results = [];
function check(name, ok, detail = '') { results.push({ name, ok: Boolean(ok), detail }); }

function sp(lang, rel = '') { return (lang === 'es' ? '' : '/' + lang) + '/spider-patch/' + rel; }
function platformRel(v, ed) {
  const base = v.kind === 'addon' ? v.season_id + '/kits/' : v.season_id + '/' + v.version.toLowerCase() + '/';
  if (v.kind === 'addon' || ed.platform === 'all') return base;
  return base + (ed.platform === 'pc' ? 'pc/' : 'option-file/');
}

(async () => {
  const srv = await serve();
  const browser = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM || undefined });
  const open = async (url, opts = {}) => {
    const context = await browser.newContext({ viewport: { width: opts.width || 1440, height: 900 }, javaScriptEnabled: opts.js !== false, permissions: opts.clipboard ? ['clipboard-read', 'clipboard-write'] : [] });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource|net::ERR_FAILED/.test(message.text())) errors.push(message.text()); });
    await page.goto(srv.base + url, { waitUntil: 'load' });
    await page.waitForTimeout(150);
    return { page, context, errors };
  };

  // 1 · Integridad de las diez publicaciones (y kits) en los cinco idiomas
  const published = MODEL.versions.filter(v => v.status === 'published');
  const faceBase = new Set(CATALOG.face_packs.filter(fp => fp.status === 'published').map(fp => fp.base_edition));
  for (const v of published) {
    for (const ed of v.editions.filter(e => e.status === 'published')) {
      for (const lang of LANGS) {
        const url = sp(lang, platformRel(v, ed));
        const { page, context, errors } = await open(url);
        const label = `${lang} ${v.season_id} ${v.version} ${ed.platform}`;
        const info = await page.evaluate(() => {
          const ids = new Set([...document.querySelectorAll('[id]')].map(n => n.id));
          return {
            h1: document.querySelectorAll('h1').length,
            dir: document.documentElement.dir,
            lang: document.documentElement.lang,
            toc: [...document.querySelectorAll('.sp-toc a, .sl-nav a')].map(a => a.getAttribute('href')),
            tocOk: [...document.querySelectorAll('.sp-toc a, .sl-nav a')].every(a => ids.has(a.getAttribute('href').slice(1))),
            hrefs: [...document.querySelectorAll('#descarga a[href^="http"]')].map(a => a.href),
            password: [...document.querySelectorAll('[data-copy-password]')].filter(b => !b.closest('.sl-face')).map(b => b.dataset.copyPassword),
            face: !!document.querySelector('.sp-face'),
            faceAfterMain: (() => { const f = document.querySelector('.sp-face'), m = document.querySelector('.sp-package'); return !f || (m && (m.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING) && f.closest('#descarga')); })(),
            outlineFace: [...document.querySelectorAll('.sp-face .sp-btn')].every(b => b.classList.contains('sp-alt')),
            solidMain: [...document.querySelectorAll('.sp-package .sp-parts .sp-btn')].every(b => !b.classList.contains('sp-alt')),
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            headings: [...document.querySelectorAll('main h1, main h2, main h3, main h4, main h5')].map(h => +h.tagName[1]),
          };
        });
        const main = ed.downloads.find(d => d.kind === 'complete') || ed.downloads[0];
        const expected = ed.downloads.filter(d => d.status === 'published' && (d.kind === 'complete' || faceBase.has(ed.id) || !CATALOG.face_packs.some(fp => fp.download_id === d.id))).flatMap(d => d.files.map(f => f.url));
        check(`${label}: un H1, idioma y dirección`, info.h1 === 1 && info.lang === lang && info.dir === (lang === 'ar' ? 'rtl' : 'ltr'), JSON.stringify([info.h1, info.lang, info.dir]));
        check(`${label}: índice interno apunta a secciones existentes`, info.toc.length >= 2 && info.tocOk, info.toc.join(' '));
        check(`${label}: enlaces de descarga del modelo, en orden`, expected.every(u => info.hrefs.includes(u)) && main.files.every((f, i) => info.hrefs.indexOf(f.url) === i), `${info.hrefs.length} enlaces`);
        check(`${label}: contraseña sólo si existe`, JSON.stringify(info.password) === JSON.stringify(main.password ? [main.password] : []), info.password.join(','));
        check(`${label}: Face Pack sólo con compatibilidad confirmada`, info.face === faceBase.has(ed.id) && info.faceAfterMain && info.outlineFace && info.solidMain);
        check(`${label}: jerarquía sin saltos`, info.headings.every((h, i) => i === 0 || h <= info.headings[i - 1] + 1), info.headings.join(''));
        check(`${label}: sin desborde ni errores`, info.overflow <= 0 && !errors.length, errors.join(' | '));
        if (v.id === 'laqp-sp-2026-v4' && lang === 'es') {
          const tut = await page.locator('[data-sp-video]').first();
          const start = await tut.getAttribute('data-start');
          check(`${label}: tutorial con su tiempo original`, start === (ed.platform === 'pc' ? '362' : '697'), start);
          check(`${label}: YouTube no se carga hasta pedirlo`, await page.locator('iframe').count() === 0);
          await tut.click();
          const src = await page.locator('.sp-video iframe').getAttribute('src');
          check(`${label}: el tutorial se abre bajo demanda en su segundo`, /youtube-nocookie\.com\/embed\/1ioQsBhgsBY\?autoplay=1&rel=0&start=(362|697)/.test(src), src);
          if (ed.platform === 'pc') {
            const fix = await page.locator('#correccion-libertadores a').getAttribute('href');
            check('es V4 PC: corrección de Libertadores con fecha y MediaFire', /mediafire\.com\/file\/bebndsrclx0va62/.test(fix) && await page.locator('#correccion-libertadores time[datetime="2026-11-11T19:42-03:00"]').count() === 1);
            const fp = await page.locator('.sp-face a.sp-text-link').getAttribute('href');
            check('es V4 PC: acceso a la ficha del Face Pack', fp === '/spider-patch/face-packs/v1/', fp);
          }
        }
        await context.close();
      }
    }
  }

  // 2 · Copiar contraseña (con permiso y sin permiso: alternativa manual)
  {
    const { page, context } = await open(sp('es', '2026/v4/pc/'), { clipboard: true });
    await page.click('[data-copy-password]');
    await page.waitForTimeout(150);
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    check('copiar contraseña: portapapeles y confirmación accesible', copied === 'LAqP' && await page.locator('.sp-copy-status').textContent() === 'Copiada', copied);
    await context.close();
    const denied = await open(sp('es', '2026/v4/pc/'));
    await denied.page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) } }); document.execCommand = () => false; });
    await denied.page.click('[data-copy-password]');
    await denied.page.waitForTimeout(150);
    check('copiar contraseña: si el navegador lo deniega, indica copia manual', /manualmente/.test(await denied.page.locator('.sp-copy-status').textContent()));
    check('copiar contraseña: el valor queda visible y seleccionable', await denied.page.locator('.sp-password-value').textContent() === 'LAqP');
    await denied.context.close();
  }

  // 3 · Biblioteca musical: filtros, tarjetas, sin JS
  for (const lang of LANGS) {
    const { page, context, errors } = await open(sp(lang, 'soundtracks/'));
    const cards = page.locator('.sp-record');
    check(`${lang} catálogo: cuatro publicaciones con enlace`, await cards.count() === 4);
    const counts = await page.$$eval('.sp-record .sp-record-count', n => n.map(x => x.textContent));
    check(`${lang} catálogo: PES 2013 indica 8 canciones`, /\b8\b/.test(counts[3]) && counts.slice(0, 3).every(c => /\b32\b/.test(c)), counts.join(' / '));
    const visible = async () => (await page.$$eval('.sp-record', n => n.filter(x => !x.hidden).map(x => x.getAttribute('href').split('/').slice(-2, -1)[0]))).join(',');
    const buttons = page.locator('[data-sp-filter]');
    check(`${lang} catálogo: filtros visibles con JS`, await page.locator('[data-sp-filters]').isVisible() && await buttons.count() === 4);
    await buttons.nth(3).click();
    const games = await visible();
    check(`${lang} filtro Videojuegos`, games === 'fifa-21,pes-2013' && await buttons.nth(3).getAttribute('aria-pressed') === 'true' && await buttons.nth(0).getAttribute('aria-pressed') === 'false', games);
    await buttons.nth(1).click();
    check(`${lang} filtro Rock argentino`, await visible() === 'rock-nacional');
    await buttons.nth(2).click();
    check(`${lang} filtro Spider Patch`, await visible() === 'soundtrack-v3');
    await buttons.nth(0).click();
    check(`${lang} filtro Todo`, await visible() === 'rock-nacional,soundtrack-v3,fifa-21,pes-2013');
    check(`${lang} catálogo: sin aviso de silencios`, await page.locator('.sp-silent-note, .sp-warn-silent').count() === 0);
    check(`${lang} catálogo: sin errores`, !errors.length, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context } = await open(sp('es', 'soundtracks/'), { js: false });
    check('catálogo sin JS: filtros ocultos y los cuatro enlaces presentes', !(await page.locator('[data-sp-filters]').isVisible()) && await page.locator('.sp-record:visible').count() === 4);
    await context.close();
  }
  for (const width of [1440, 820, 390, 345, 320]) {
    const { page, context } = await open(sp('es', 'soundtracks/'), { width });
    const columns = await page.$eval('.sp-shelf', n => getComputedStyle(n).gridTemplateColumns.split(' ').length);
    const ratios = await page.$$eval('.sp-record-art img', imgs => imgs.map(i => Math.round(i.getBoundingClientRect().width / i.getBoundingClientRect().height * 100) / 100));
    const expect = width > 960 ? 4 : width > 345 ? 2 : 1;
    check(`catálogo ${width}px: ${expect} columnas y portadas 16:9 uniformes`, columns === expect && ratios.every(r => Math.abs(r - 1.78) < 0.02), `${columns} · ${ratios.join(',')}`);
    await context.close();
  }

  // 4 · Fichas de soundtrack
  const spotify = { 'rock-nacional': '40vhIk1Xz2dUlOIBayAIEm', 'soundtrack-v3': '1LN8PZ4xxAfz5Juf29IPLS', 'fifa-21': '098JCBRrQsT12ZoqF7nTvR', 'pes-2013': '2Qg22VyU1Hpj99M84TETis' };
  for (const lang of LANGS) {
    for (const [slug, playlist] of Object.entries(spotify)) {
      const { page, context, errors } = await open(sp(lang, 'soundtracks/' + slug + '/'));
      const s = CATALOG.soundtracks.find(x => x.slug === slug);
      const href = await page.locator('#spotify').getAttribute('href');
      check(`${lang} ${slug}: botón de Spotify a su playlist, en pestaña nueva`, href === 'https://open.spotify.com/playlist/' + playlist && await page.locator('#spotify').getAttribute('target') === '_blank');
      check(`${lang} ${slug}: sin reproductores incrustados`, await page.locator('iframe').count() === 0);
      check(`${lang} ${slug}: lista completa, numerada en orden`, (await page.$$eval('.sp-songs .sp-num', n => n.map(x => x.textContent))).join() === s.tracks.map((_, i) => String(i + 1).padStart(2, '0')).join());
      check(`${lang} ${slug}: descarga del CPK conservada`, await page.locator('#descarga').getAttribute('href') === s.download.url);
      const order = await page.evaluate(() => ['.sp-songs', '.sp-record-files', '.sp-record-install', '.sp-related'].map(q => document.querySelector(q)).every((n, i, a) => !i || (a[i - 1].compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING)));
      check(`${lang} ${slug}: canciones → descarga → instalación → otros álbumes`, order);
      check(`${lang} ${slug}: sin errores`, !errors.length, errors.join(' | '));
      if (slug === 'pes-2013') {
        check(`${lang} PES 2013: sólo las 8 canciones, aviso entre la lista y la descarga`, await page.locator('.sp-songs li').count() === 8 && await page.locator('.sp-silent-note').count() === 1
          && await page.evaluate(() => { const n = document.querySelector('.sp-silent-note'); return !!(document.querySelector('.sp-songs').compareDocumentPosition(n) & 4) && !!(n.compareDocumentPosition(document.querySelector('#descarga')) & 4); }));
        if (lang === 'es') {
          const text = await page.locator('.sp-silent-note').innerText();
          check('es PES 2013: frase destacada y explicación', /EL SOUNDTRACK CONTIENE LAS 8 CANCIONES ORIGINALES DE PES 2013 Y 4 PISTAS SILENCIOSAS\./.test(text) && /aproximadamente un segundo/.test(text) && /mínimo de 12 pistas/.test(text) && /configuración musical de PES 2018/.test(text), text);
          await page.fill('#sp-song-query', 'dragons');
          check('es PES 2013: buscar por artista', await page.locator('.sp-songs li:visible').count() === 1 && await page.locator('.sp-silent-note').isVisible());
          await page.fill('#sp-song-query', 'zzzz');
          check('es PES 2013: mensaje sin resultados', /No hay canciones/.test(await page.locator('.sp-search-status').textContent()));
          await page.click('[data-sp-search-clear]');
          check('es PES 2013: limpiar búsqueda restituye la lista', await page.locator('.sp-songs li:visible').count() === 8);
          await page.fill('#sp-song-query', 'SUENAME');
          check('es PES 2013: búsqueda sin tildes ni mayúsculas', await page.locator('.sp-songs li:visible').count() === 1);
        }
      }
      if (slug === 'soundtrack-v3') check(`${lang} V3: portada original`, /soundtrack-v3-(320|480|640)\.webp/.test(await page.locator('.sp-record-cover source').getAttribute('srcset')));
      await context.close();
    }
  }
  {
    const { page, context } = await open(sp('es', 'soundtracks/rock-nacional/'), { js: false });
    check('ficha sin JS: lista completa y buscador oculto', await page.locator('.sp-songs li:visible').count() === 32 && !(await page.locator('#sp-song-search').isVisible()));
    await context.close();
  }

  // 5 · Persistencia del idioma con la preferencia global de LAqP
  {
    const { page, context } = await open(sp('en', 'soundtracks/'));
    const stored = await page.evaluate(() => localStorage.getItem('laqpDatabaseLanguage'));
    await page.goto(srv.base + sp('es', '2026/v4/pc/'), { waitUntil: 'load' });
    await page.waitForURL(/\/en\/spider-patch\/2026\/v4\/pc\//, { timeout: 5000 }).catch(() => {});
    check('idioma: se guarda en laqpDatabaseLanguage y se respeta al volver', stored === 'en' && /\/en\/spider-patch\/2026\/v4\/pc\/$/.test(page.url()), page.url());
    await page.click('#site-footer a[data-laqp-language="es"]');
    await page.waitForLoadState('load');
    check('idioma: elegir Español en el pie vuelve a español y se recuerda', await page.evaluate(() => localStorage.getItem('laqpDatabaseLanguage')) === 'es' && /\/spider-patch\/2026\/v4\/pc\/$/.test(page.url()) && !/\/en\//.test(page.url()));
    await context.close();
  }

  // 6 · Menú general: Explorar (Spider Patch DB, DT, tácticas) y Herramientas (con Scouting Master League), escritorio y celular, cinco idiomas
  const explore = { es: 'Explorar', en: 'Explore', pt: 'Explorar', it: 'Esplora', ar: 'استكشف' };
  for (const lang of LANGS) {
    for (const width of [1440, 390]) {
      for (const url of [sp(lang, 'soundtracks/'), lang === 'es' ? '/' : '/' + lang + '/']) {
        const { page, context } = await open(url, { width });
        if (width === 390) await page.click('.header-menu-toggle');
        const groups = await page.$$eval('#header .header-nav details.site-nav-group', ds => ds.map(d => ({ key: d.dataset.navGroup, label: d.querySelector('summary').textContent.trim(), links: [...d.querySelectorAll('a')].map(a => a.getAttribute('href')) })));
        const top = await page.$$eval('#header .header-nav > a.header-nav-link', as => as.map(a => a.getAttribute('href')));
        const ex = groups.find(g => g.key === 'explore');
        const pre = lang === 'es' ? '' : '/' + lang;
        check(`menú ${lang} ${width}px ${url}: Explorar con Spider Patch DB, DT y tácticas`, ex && ex.label === explore[lang] && JSON.stringify(ex.links) === JSON.stringify([pre + '/spider-patch-db/', pre + '/managers/', pre + '/tactics/']), JSON.stringify(ex));
        const tools = groups.find(g => g.key === 'tools');
        const scouting = await page.locator(`#header .header-nav a[href="${pre}/tools/scouting-master-league/"]`).textContent();
        check(`menú ${lang} ${width}px ${url}: sólo Explorar y Herramientas, con Scouting Master League segundo`, groups.map(g => g.key).join() === 'explore,tools' && tools.links.slice(0, 3).join() === ['football-lineup-builder', 'scouting-master-league', 'pes-2018-rating-calculator'].map(x => `${pre}/tools/${x}/`).join() && tools.links.length === 6 && scouting.trim() === 'Scouting Master League' && top.length === 3 && !top.some(h => /spider-patch-db/.test(h)), JSON.stringify([tools, top, scouting]));
        await context.close();
      }
    }
  }

  // 7 · Anchos, zoom 200 % (≈720 px) y teclado
  for (const width of [320, 390, 720, 820, 1024, 1440]) {
    for (const url of [sp('es', '2026/v4/pc/'), sp('ar', '2026/v4/option-file/'), sp('es', 'soundtracks/pes-2013/'), sp('ar', 'soundtracks/')]) {
      const { page, context } = await open(url, { width });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`${width}px ${url}: sin desplazamiento lateral`, over <= 0, String(over));
      await context.close();
    }
  }
  {
    const { page, context } = await open(sp('es', '2026/v4/pc/'));
    let reached = false;
    for (let i = 0; i < 60 && !reached; i++) { await page.keyboard.press('Tab'); reached = await page.evaluate(() => document.activeElement?.matches('[data-copy-password]')); }
    check('teclado: se llega al botón de copiar contraseña con Tab', reached);
    const toc = await page.locator('.sp-toc a[href="#descarga"]');
    await toc.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const top = await page.$eval('#descarga-title', h => h.getBoundingClientRect().top);
    const header = await page.$eval('#header', h => h.getBoundingClientRect().bottom);
    const nav = await page.$eval('.sp-toc', n => n.getBoundingClientRect().bottom);
    check('índice interno: la sección queda visible bajo el encabezado y el índice fijos', top >= Math.max(header, nav) - 1, `${top} / ${header} / ${nav}`);
    await context.close();
  }

  await browser.close();
  srv.close();
  const failed = results.filter(r => !r.ok);
  for (const r of failed) console.log('FALLA', r.name, r.detail);
  console.log(`${results.length - failed.length}/${results.length} comprobaciones correctas`);
  process.exitCode = failed.length ? 1 : 0;
})();
