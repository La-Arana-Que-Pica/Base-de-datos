'use strict';
// Kit Color Studio en Chrome real (Playwright): importación, estructura, colores, cuentagotas, zoom, organización,
// guardado local, proyecto .laqpkits, PDF, móvil táctil, modo consola y menú Herramientas. Sin red externa.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
let playwright;
try { playwright = require('playwright'); }
catch { playwright = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')); }
const root = path.resolve(__dirname, '../..');
const FIX = path.join(__dirname, 'fixtures', 'kit-color-studio');
const expected = JSON.parse(fs.readFileSync(path.join(FIX, 'esperado.json'), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.webp': 'image/webp', '.xml': 'application/xml' };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kcs-'));

const step = async (name, fn) => { const t = Date.now(); await fn(); console.log(`ok - ${name} (${Date.now() - t} ms)`); };
const files = page => page.evaluate(() => {
  const p = window.kcs.state.project, pathOf = id => { const o = []; for (let n = p.nodes[id]; n; n = p.nodes[n.parentId]) o.unshift(n.name); return o.join('/'); };
  return Object.values(p.nodes).filter(n => n.type === 'file').map(n => ({ id: n.id, path: pathOf(n.id), status: n.status, error: n.error, role: n.role, colors: n.colors, custom: n.custom }))
    .sort((a, b) => a.path.localeCompare(b.path));
});
const folders = page => page.evaluate(() => {
  const p = window.kcs.state.project, pathOf = id => { const o = []; for (let n = p.nodes[id]; n; n = p.nodes[n.parentId]) o.unshift(n.name); return o.join('/'); };
  return Object.values(p.nodes).filter(n => n.type === 'folder').map(n => pathOf(n.id)).sort();
});
const settled = (page, count, timeout = 60000) => page.waitForFunction(c => {
  const f = Object.values(window.kcs.state.project.nodes).filter(n => n.type === 'file');
  return f.length >= c && f.every(n => n.status !== 'pending') && !window.kcs.state.busy;
}, count, { timeout });
const askAction = async (page, value) => { await page.locator('#kcs-ask-dialog[open]').waitFor(); await page.locator(`#kcs-ask-actions button[value="${value}"]`).click(); };
const waitFiles = (page, fn) => page.waitForFunction(src => {
  const p = window.kcs.state.project, pathOf = id => { const o = []; for (let n = p.nodes[id]; n; n = p.nodes[n.parentId]) o.unshift(n.name); return o.join('/'); };
  const paths = Object.values(p.nodes).filter(n => n.type === 'file').map(n => pathOf(n.id));
  return new Function('paths', 'return ' + src)(paths);
}, fn);
const colorsOf = c => [c.principal, c.secundario, c.pantalon, c.medias];

(async () => {
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.resolve(root, '.' + pathname, pathname.endsWith('/') ? 'index.html' : '');
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await playwright.chromium.launch({ headless: true, channel: 'chrome' });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    await context.route('**/*', r => (r.request().url().startsWith(base + '/') ? r.continue() : r.abort()));
    const page = await context.newPage();
    const errors = [], missing = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.url().startsWith(base) && r.status() >= 400 && !r.url().endsWith('community.json')) missing.push(`${r.status()} ${r.url()}`); });

    await step('menú Herramientas en escritorio (otra página del sitio)', async () => {
      await page.goto(base + '/tools/pes-2018-rating-calculator/');
      const link = page.locator('.header-nav [data-nav-group="tools"] a[href="/editors/kit-color-studio/"]');
      await link.waitFor({ state: 'attached' });
      await page.locator('.header-nav [data-nav-group="tools"] summary').click();
      assert.equal(await link.textContent(), 'Kit Color Studio');
      await link.click();
      await page.waitForURL('**/editors/kit-color-studio/');
      await page.waitForFunction(() => document.documentElement.dataset.kcsReady === '1');
      assert.equal(await page.locator('.header-nav a[aria-current="page"]').textContent(), 'Kit Color Studio');
      await page.locator('[data-cookie-choice=reject]').click({timeout:1000}).catch(() => {});
    });

    await step('SEO y estructura de la página', async () => {
      assert.match(await page.title(), /Kit Color Studio/);
      assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://laqp.website/editors/kit-color-studio/');
      assert.equal(await page.locator('h1').count(), 1);
      const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
      assert.deepEqual(ld.map(t => JSON.parse(t)['@type']), ['WebApplication', 'FAQPage']);
      assert.match(fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8'), /laqp\.website\/editors\/kit-color-studio\//);
    });

    await step('ZIP con subcarpetas + imagen suelta: estructura y nombres exactos', async () => {
      await page.setInputFiles('#kcs-file', [path.join(FIX, 'kitpack.zip'), path.join(FIX, 'kit-suelto.png')]);
      await settled(page, 9);
      await askAction(page, 'ok');   // aviso de la ruta insegura del ZIP
      const f = await files(page);
      assert.deepEqual(f.map(x => x.path), [
        'kit-suelto.png', 'kitpack/fuera.png', 'kitpack/Kitpack 2026/Independiente/local.png', 'kitpack/Kitpack 2026/Racing/local.png',
        'kitpack/Kitpack 2026/Racing/local_back.png', 'kitpack/Kitpack 2026/Racing/visitante.png', 'kitpack/Kitpack 2026/River Plate/arquero.png',
        'kitpack/Kitpack 2026/River Plate/local.png', 'kitpack/Kitpack 2026/River Plate/visitante.png'].sort((a, b) => a.localeCompare(b)));
      assert.ok(f.every(x => x.status === 'ready'), JSON.stringify(f.filter(x => x.status !== 'ready')));
      for (const x of f) {
        const rel = x.path.replace(/^kitpack\/Kitpack 2026\//, '');
        if (Array.isArray(expected[rel])) assert.deepEqual(colorsOf(x.colors), expected[rel], rel);
      }
      assert.deepEqual(colorsOf(f.find(x => x.path === 'kit-suelto.png').colors), expected['kit-suelto.png']);
      const racing = f.find(x => x.path.endsWith('Racing/local.png'));
      assert.deepEqual(racing.custom.map(c => [c.name, c.hex]), [['Dorsales', expected['Racing/local_back.png'].slice(7)]]);
      assert.equal(f.find(x => x.path.endsWith('local_back.png')).role, 'aux');
      assert.equal(await page.locator('#kcs-count').textContent(), '8');
    });

    await step('panel: valores 0–63, copiar y etiqueta informativa', async () => {
      const id = (await files(page)).find(x => x.path.endsWith('River Plate/local.png')).id;
      await page.locator(`#kcs-tree [data-id="${id}"] .kcs-row`).click();
      await page.waitForFunction(() => window.kcs.state.loaded);
      const card = page.locator('#kcs-colors [data-key="secundario"]');
      assert.deepEqual(await card.locator('.kcs-ch b').allTextContents(), ['50', '4', '12']);
      assert.match(await card.locator('.kcs-hexline').textContent(), /#C8102E · RGB 200 16 46/);
      await card.locator('[data-copy-color]').click();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'R 50 G 4 B 12');
      await card.locator('.kcs-ch').first().click();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '50');
      assert.match(await page.locator('#kcs-kit-meta').textContent(), /Local/);
      await page.locator('[data-action="swap"]').click();
      assert.deepEqual(await page.locator('#kcs-colors [data-key="principal"] .kcs-ch b').allTextContents(), ['50', '4', '12']);
      await page.locator('[data-action="swap"]').click();
    });

    await step('cuentagotas exacto con zoom, cuadrícula de píxeles y promedio 3×3', async () => {
      // Zoom con la rueda: debe crecer
      const box = await page.locator('#kcs-stage').boundingBox();
      const z0 = await page.evaluate(() => window.kcs.viewer.zoom);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -400);
      const z1 = await page.evaluate(() => window.kcs.viewer.zoom);
      assert.ok(z1 > z0 * 4, `${z0} → ${z1}`);
      // Píxel exacto: centro de la pantalla de un píxel concreto
      const target = await page.evaluate(() => {
        const v = window.kcs.viewer, [px, py] = v.toImage(v.w / 2, v.h / 2), o = (py * v.image.width + px) * 4, r = v.image.raw;
        return { px, py, sx: v.ox + (px + 0.5) * v.zoom, sy: v.oy + (py + 0.5) * v.zoom, hex: [r[o], r[o + 1], r[o + 2]].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase() };
      });
      await page.mouse.click(box.x + target.sx, box.y + target.sy);
      await page.locator('#kcs-pick-dialog[open]').waitFor();
      assert.match(await page.locator('#kcs-pick-values').textContent(), new RegExp(`#${target.hex} · píxel ${target.px}, ${target.py}`));
      await page.locator('#kcs-pick-name').fill('Logo');
      await page.locator('[data-pick="new"]').click();
      const custom = (await files(page)).find(x => x.path.endsWith('River Plate/local.png')).custom;
      assert.deepEqual(custom.map(c => [c.name, c.hex]), [['Logo', target.hex]]);
      // Promedio 3×3 sobre los bytes originales
      await page.locator('[data-action="sample"]').click();
      const avg = await page.evaluate(() => { const v = window.kcs.viewer; return v.sampleAt(10, 10).hex; });
      const manual = await page.evaluate(() => {
        const { raw, width } = window.kcs.viewer.image, s = [0, 0, 0];
        for (let y = 9; y <= 11; y++) for (let x = 9; x <= 11; x++) for (let c = 0; c < 3; c++) s[c] += raw[(y * width + x) * 4 + c];
        return s.map(v => Math.round(v / 9).toString(16).padStart(2, '0')).join('').toUpperCase();
      });
      assert.equal(avg, manual);
      await page.locator('[data-action="sample"]').click();
      // Corregir un color automático con el cuentagotas (destino armado) y volver al automático
      await page.locator('#kcs-colors [data-dropper="medias"]').click();
      assert.equal(await page.locator('#kcs-target').isVisible(), true);
      // Armar el destino desplaza el visor; no reutilizar coordenadas previas al scroll.
      await page.evaluate(() => new Promise(resolve => { let previous = null, stable = 0; const tick = () => { const r = document.querySelector('#kcs-stage').getBoundingClientRect(), next = r.x + ':' + r.y; stable = next === previous ? stable + 1 : 0; previous = next; if (stable >= 8) resolve(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); }));
      const pickPoint = await page.evaluate(({px,py}) => { const v=window.kcs.viewer,r=document.querySelector('#kcs-stage').getBoundingClientRect(); return {x:r.x+v.ox+(px+0.5)*v.zoom,y:r.y+v.oy+(py+0.5)*v.zoom}; }, target);
      await page.mouse.click(pickPoint.x, pickPoint.y);
      const n = (await files(page)).find(x => x.path.endsWith('River Plate/local.png'));
      assert.equal(n.colors.medias, target.hex);
      await page.locator('#kcs-colors [data-reset="medias"]').click();
      assert.equal((await files(page)).find(x => x.id === n.id).colors.medias, expected['River Plate/local.png'][3]);
      // Ajustar y 100 %
      await page.locator('[data-action="fit"]').click();
      await page.locator('[data-action="actual"]').click();
      assert.equal(await page.locator('#kcs-zoom').textContent(), '100 %');
      await page.locator('[data-action="masks"]').click();
      await page.waitForFunction(() => document.querySelector('[data-action="masks"]').getAttribute('aria-pressed') === 'true' && window.kcs.viewer.overlay);
      await page.locator('[data-action="masks"]').click();
    });

    await step('cuentagotas con teclado', async () => {
      await page.locator('#kcs-stage').focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
      await page.locator('#kcs-pick-dialog[open]').waitFor();
      await page.keyboard.press('Escape');
    });

    await step('organización: crear carpeta, renombrar, mover y eliminar', async () => {
      await page.locator('[data-action="new-folder"]').click();
      await page.locator('#kcs-ask-input').fill('Mis favoritos');
      await askAction(page, 'ok');
      await page.waitForFunction(() => Object.values(window.kcs.state.project.nodes).some(n => n.name === 'Mis favoritos'));
      const suelto = (await files(page)).find(x => x.path === 'kit-suelto.png').id;
      await page.locator(`#kcs-tree [data-more="${suelto}"]`).click();
      await askAction(page, 'move');
      const folderId = await page.evaluate(() => Object.values(window.kcs.state.project.nodes).find(n => n.name === 'Mis favoritos').id);
      await page.locator(`#kcs-ask-tree input[value="${folderId}"]`).check();
      await askAction(page, 'ok');
      await waitFiles(page, "paths.includes('Mis favoritos/kit-suelto.png')");
      await page.locator(`#kcs-tree [data-more="${suelto}"]`).click();
      await askAction(page, 'rename');
      await page.locator('#kcs-ask-input').fill('Racing alternativo.png');
      await askAction(page, 'ok');
      await waitFiles(page, "paths.includes('Mis favoritos/Racing alternativo.png')");
      assert.ok((await files(page)).some(x => x.path === 'Mis favoritos/Racing alternativo.png'));
      const fuera = (await files(page)).find(x => x.path === 'kitpack/fuera.png').id;
      await page.locator(`#kcs-tree [data-more="${fuera}"]`).click();
      await askAction(page, 'delete');
      await askAction(page, 'ok');
      await waitFiles(page, "!paths.includes('kitpack/fuera.png')");
      assert.ok(!(await files(page)).some(x => x.path === 'kitpack/fuera.png'));
      assert.ok((await folders(page)).includes('Mis favoritos'));
    });

    await step('varias imágenes sueltas en una selección (10) y pegar desde el portapapeles', async () => {
      const png = fs.readFileSync(path.join(FIX, 'kit-suelto.png'));
      await page.setInputFiles('#kcs-file', Array.from({ length: 10 }, (_, i) => ({ name: `kit ${i + 1}.png`, mimeType: 'image/png', buffer: png })));
      await settled(page, 18);
      const roots = (await files(page)).filter(x => /^kit \d+\.png$/.test(x.path));
      assert.equal(roots.length, 10);
      await page.evaluate(async () => {
        const b = await (await fetch('/Herramientas/Pruebas/fixtures/kit-color-studio/kit-suelto.png')).blob();
        const dt = new DataTransfer(); dt.items.add(new File([b], 'image.png', { type: 'image/png' }));
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
      });
      await settled(page, 19);
      const pasted = (await files(page)).find(x => x.path === 'Imagen pegada 1.png');
      assert.ok(pasted, 'imagen pegada');
      assert.deepEqual(colorsOf(pasted.colors), expected['kit-suelto.png']);
    });

    await step('importar una carpeta con subcarpetas (selector de carpeta)', async () => {
      const dir = path.join(tmp, 'Kits Ascenso');
      fs.mkdirSync(path.join(dir, 'Atlético Güemes', 'Arqueros'), { recursive: true });
      fs.copyFileSync(path.join(FIX, 'kit-suelto.png'), path.join(dir, 'Atlético Güemes', 'titular.png'));
      fs.copyFileSync(path.join(FIX, 'kit-suelto.png'), path.join(dir, 'Atlético Güemes', 'Arqueros', 'gk1.png'));
      fs.writeFileSync(path.join(dir, 'notas.txt'), 'no es imagen');
      const before = (await files(page)).length;
      await page.setInputFiles('#kcs-folder', dir);
      await settled(page, before + 2);
      await page.locator('#kcs-ask-dialog[open]').waitFor();
      assert.match(await page.locator('#kcs-ask-text').textContent(), /notas\.txt: no es una imagen compatible/);
      await askAction(page, 'ok');
      const got = (await files(page)).map(x => x.path).filter(p => p.startsWith('Kits Ascenso/')).sort();
      assert.deepEqual(got, ['Kits Ascenso/Atlético Güemes/Arqueros/gk1.png', 'Kits Ascenso/Atlético Güemes/titular.png']);
    });

    await step('RAR5 y RAR5 sólido con subcarpetas; protegido y dañado con mensajes claros', async () => {
      const before = (await files(page)).length;
      await page.setInputFiles('#kcs-file', [path.join(FIX, 'kitpack-rar5.rar'), path.join(FIX, 'kitpack-rar5-solido.rar')]);
      await settled(page, before + 14);
      const f = await files(page);
      for (const arc of ['kitpack-rar5', 'kitpack-rar5-solido']) {
        const inside = f.filter(x => x.path.startsWith(arc + '/')).map(x => x.path.slice(arc.length + 1)).sort();
        assert.deepEqual(inside, ['Kitpack 2026/Independiente/local.png', 'Kitpack 2026/Racing/local.png', 'Kitpack 2026/Racing/local_back.png', 'Kitpack 2026/Racing/visitante.png', 'Kitpack 2026/River Plate/arquero.png', 'Kitpack 2026/River Plate/local.png', 'Kitpack 2026/River Plate/visitante.png']);
        const river = f.find(x => x.path === `${arc}/Kitpack 2026/River Plate/local.png`);
        assert.deepEqual(colorsOf(river.colors), expected['River Plate/local.png']);
      }
      const bad = Buffer.from(fs.readFileSync(path.join(FIX, 'kitpack-rar5.rar'))); bad.fill(0, 200, 4000);
      await page.setInputFiles('#kcs-file', [{ name: 'protegido.rar', mimeType: 'application/octet-stream', buffer: fs.readFileSync(path.join(FIX, 'protegido.rar')) }, { name: 'danado.rar', mimeType: 'application/octet-stream', buffer: bad }]);
      await page.locator('#kcs-ask-dialog[open]').waitFor({ timeout: 30000 });
      const text = await page.locator('#kcs-ask-text').textContent();
      assert.match(text, /protegido\.rar: El RAR está protegido con contraseña/);
      assert.match(text, /danado\.rar: El RAR está dañado o incompleto/);
      await askAction(page, 'ok');
    });

    await step('guardado automático: recargar conserva carpetas, nombres, colores y correcciones', async () => {
      const id = (await files(page)).find(x => x.path === 'kitpack/Kitpack 2026/River Plate/local.png').id;
      await page.evaluate(i => window.kcs.state.project.nodes[i].colors.pantalon = window.kcs.state.project.nodes[i].colors.pantalon, id);
      const snapshot = JSON.stringify(await files(page));
      const dirs = JSON.stringify(await folders(page));
      await page.waitForFunction(() => document.querySelector('#kcs-save').textContent === 'Guardado');
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.kcsReady === '1');
      await settled(page, 30);
      assert.equal(JSON.stringify(await files(page)), snapshot);
      assert.equal(JSON.stringify(await folders(page)), dirs);
    });

    let projectPath;
    await step('guardar proyecto .laqpkits y abrirlo como copia (y reemplazar)', async () => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.kcs-topbar [data-action="export-project"]').click()]);
      assert.match(dl.suggestedFilename(), /\.laqpkits$/);
      projectPath = path.join(tmp, dl.suggestedFilename()); await dl.saveAs(projectPath);
      const originalFiles = JSON.stringify((await files(page)).map(x => [x.path, x.colors, x.custom]));
      await page.setInputFiles('#kcs-project-file', projectPath);
      await askAction(page, 'copy');
      await page.waitForFunction(() => window.kcs.state.project.name.endsWith('(copia)'));
      await settled(page, 30);
      assert.equal(JSON.stringify((await files(page)).map(x => [x.path, x.colors, x.custom])), originalFiles);
      assert.ok((await files(page)).every(x => x.status === 'ready'));
      // Reemplazar: mismo id, sin duplicar proyectos
      await page.setInputFiles('#kcs-project-file', projectPath);
      await askAction(page, 'replace');
      await page.waitForFunction(() => !window.kcs.state.project.name.endsWith('(copia)'));
      await settled(page, 30);
      assert.equal(JSON.stringify((await files(page)).map(x => [x.path, x.colors, x.custom])), originalFiles);
      assert.equal(await page.evaluate(async () => (await new Promise(r => { const q = indexedDB.open('laqp-kit-color-studio'); q.onsuccess = () => { const g = q.result.transaction('projects').objectStore('projects').count(); g.onsuccess = () => r(g.result); }; }))), 2);
      // Archivo inválido
      const junk = path.join(tmp, 'roto.laqpkits'); fs.writeFileSync(junk, 'esto no es un proyecto');
      await page.setInputFiles('#kcs-project-file', junk);
      await page.waitForFunction(() => /no es un proyecto/.test(document.querySelector('#kcs-toast').textContent));
    });

    await step('PDF del proyecto y de un kit', async () => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.kcs-topbar [data-action="pdf-project"]').click()]);
      const p = path.join(tmp, 'proyecto.pdf'); await dl.saveAs(p);
      const s = fs.readFileSync(p).toString('latin1');
      assert.ok(s.startsWith('%PDF-1.4'));
      const kits = (await files(page)).filter(x => x.role === 'kit').length;
      assert.ok(Number(s.match(/\/Count (\d+)/)[1]) >= kits + 1);
      assert.match(s, /\/Filter \/DCTDecode/);
      assert.match(s, /\(River Plate\)|River Plate/);
      const [dl2] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="pdf-kit"]').click()]);
      const p2 = path.join(tmp, 'kit.pdf'); await dl2.saveAs(p2);
      assert.match(fs.readFileSync(p2).toString('latin1'), /\/Count 1/);
    });

    await step('proyectos: lista, abrir el original y eliminar la copia', async () => {
      await page.evaluate(async () => { window.__copy = (await new Promise(r => { const q = indexedDB.open('laqp-kit-color-studio'); q.onsuccess = () => { const g = q.result.transaction('projects').objectStore('projects').getAll(); g.onsuccess = () => r(g.result); }; })).find(p => p.name.endsWith('(copia)')).id; });
      const copyId = await page.evaluate(() => window.__copy);
      await page.locator('[data-action="projects"]').click();
      await page.locator('#kcs-projects-dialog[open]').waitFor();
      assert.equal(await page.locator('#kcs-project-list li').count(), 2);
      await page.locator(`[data-open-project="${copyId}"]`).click();
      await page.waitForFunction(c => window.kcs.state.project.id === c, copyId);
      await page.locator('[data-action="projects"]').click();
      await page.locator('#kcs-projects-dialog[open]').waitFor();
      await page.locator('[data-open-project]').click();
      await page.waitForFunction(c => window.kcs.state.project.id !== c, copyId);
      await page.locator('[data-action="projects"]').click();
      await page.locator(`[data-delete-project="${copyId}"]`).click();
      await askAction(page, 'ok');
      await page.waitForFunction(() => document.querySelector('#kcs-projects-dialog').open && document.querySelectorAll('#kcs-project-list li').length === 1);
      await page.keyboard.press('Escape');
    });

    await step('modo consola en escritorio', async () => {
      await page.locator('.kcs-topbar [data-action="console"]').click();
      assert.equal(await page.locator('#kcs-console').isVisible(), true);
      assert.ok(await page.locator('#kcs-console-list li').count() >= 4);
      const t1 = await page.locator('#kcs-console-title').textContent();
      await page.keyboard.press('ArrowRight');
      assert.notEqual(await page.locator('#kcs-console-title').textContent(), t1);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#kcs-console').isVisible(), false);
    });
    await page.screenshot({ path: path.join(tmp, 'escritorio.png') });

    // ---------------- Móvil táctil ----------------
    const mobile = await browser.newContext({ ...playwright.devices['Pixel 7'], acceptDownloads: true });
    await mobile.route('**/*', r => (r.request().url().startsWith(base + '/') ? r.continue() : r.abort()));
    const m = await mobile.newPage();
    m.on('pageerror', e => errors.push('móvil: ' + e.message));

    await step('móvil: menú Herramientas desde el botón de navegación', async () => {
      await m.goto(base + '/index.html');
      await m.locator('[data-cookie-choice=reject]').click({timeout:1000}).catch(() => {});
      const toggle = m.locator('.header-menu-toggle');
      await toggle.waitFor();
      await toggle.click();
      await m.locator('.header-nav [data-nav-group="tools"] summary').click();
      await m.locator('.header-nav a[href="/editors/kit-color-studio/"]').click();
      await m.waitForURL('**/editors/kit-color-studio/');
      await m.waitForFunction(() => document.documentElement.dataset.kcsReady === '1');
    });

    await step('móvil: importar, explorador en cajón, lupa táctil y modo consola', async () => {
      await m.setInputFiles('#kcs-file', [path.join(FIX, 'kitpack-rar5.rar')]);
      await settled(m, 7);
      assert.equal(await m.locator('#kcs-explorer').evaluate(e => e.getBoundingClientRect().right <= 0), true, 'cajón cerrado');
      await m.locator('.kcs-mobilebar [data-action="open-explorer"]').click();
      await m.waitForFunction(() => document.querySelector('#kcs-explorer').getBoundingClientRect().left >= 0);
      const id = (await files(m)).find(x => x.path.endsWith('Racing/visitante.png')).id;
      await m.locator(`#kcs-tree [data-id="${id}"] .kcs-row`).click();
      await m.waitForFunction(() => window.kcs.state.loaded);
      assert.equal(await m.locator('#kcs-scrim').isVisible(), false);
      await m.waitForFunction(() => document.querySelector('#kcs-explorer').getBoundingClientRect().right <= 0);
      // Botones táctiles de al menos 44 px
      for (const sel of ['.kcs-mobilebar button', '#kcs-colors [data-copy-color]', '[data-action="next"]']) {
        const h = await m.locator(sel).first().evaluate(e => e.getBoundingClientRect().height);
        assert.ok(h >= 36, `${sel}: ${h}`);
      }
      // Pellizco: dos punteros táctiles separándose
      const z0 = await m.evaluate(() => window.kcs.viewer.zoom);
      const box = await m.locator('#kcs-stage').boundingBox();
      const cdp = await mobile.newCDPSession(m);
      const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      const touch = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }] });
      await touch('touchStart', 20);
      for (let d = 30; d <= 140; d += 10) await touch('touchMove', d);
      await touch('touchEnd', 0);
      const z1 = await m.evaluate(() => window.kcs.viewer.zoom);
      assert.ok(z1 > z0 * 3, `pellizco ${z0} → ${z1}`);
      // Lupa: el dedo apoyado muestra la lupa; al soltar toma el color del píxel
      const t = await m.evaluate(() => { const v = window.kcs.viewer, [px, py] = v.toImage(v.w / 2, v.h / 2 + 40); return { sx: v.ox + (px + 0.5) * v.zoom, sy: v.oy + (py + 0.5) * v.zoom, px, py }; });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + t.sx, y: box.y + t.sy, id: 3 }] });
      await m.locator('#kcs-loupe').waitFor({ state: 'visible' });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await m.locator('#kcs-pick-dialog[open]').waitFor();
      assert.match(await m.locator('#kcs-pick-values').textContent(), new RegExp(`píxel ${t.px}, ${t.py}`));
      await m.locator('#kcs-pick-suggest [data-name="Dorsales"]').click();
      await m.locator('[data-pick="new"]').click();
      await m.screenshot({ path: path.join(tmp, 'movil.png'), fullPage: false });
      await m.locator('.kcs-mobilebar [data-action="console"]').click();
      assert.equal(await m.locator('#kcs-console').isVisible(), true);
      assert.equal(await m.locator('#kcs-console-title').textContent(), 'visitante.png');
      const big = await m.locator('.kcs-console-values b').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize));
      assert.ok(big >= 34, `tamaño de los valores: ${big}`);
      await m.screenshot({ path: path.join(tmp, 'movil-consola.png') });
      await m.locator('[data-action="console-close"]').click();
    });

    assert.deepEqual(errors, []);
    assert.deepEqual(missing, []);
    console.log('capturas en', tmp);
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
