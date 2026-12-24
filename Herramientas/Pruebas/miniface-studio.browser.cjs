'use strict';
// Miniface Studio en un navegador real: importación, encuadre, quitar fondo (IA local), exportación DDS / CPK / ZIP / PNG,
// uso personal, proyecto .laqpmf (guardar y reabrir), cinco idiomas y celular. Sin red externa.
// Opcional: LAQP_EDIT=<copia de EDIT00000000> comprueba también la lectura de planteles.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../..');
const TYPES = { html: 'text/html; charset=utf-8', js: 'application/javascript', mjs: 'application/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', png: 'image/png', webp: 'image/webp' };
const step = async (name, fn) => { const t = Date.now(); await fn(); console.log(`ok - ${name} (${Date.now() - t} ms)`); };
const face = id => path.join(root, `img/players/player_${id}.webp`);

(async () => {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(root, p.endsWith('/') ? p + 'index.html' : p);
    if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
    res.setHeader('Content-Type', TYPES[file.split('.').pop()] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: process.env.LAQP_CHROMIUM || undefined });
  try {
    const open = async (route, options = {}) => {
      const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true, ...options });
      const page = await context.newPage();
      page.errors = [];
      page.on('pageerror', e => page.errors.push(e.message));
      await page.route(url => !url.href.startsWith(base) && /^http/.test(url.protocol), r => r.abort());
      await page.goto(base + route);
      await page.waitForSelector('.ms-app');
      await page.waitForTimeout(500);
      return page;
    };
    const act = (page, name) => page.locator(`[data-action="${name}"]:visible`).first();
    const download = async (page, name) => {
      const [d] = await Promise.all([page.waitForEvent('download'), act(page, name).click()]);
      return { name: d.suggestedFilename(), bytes: fs.readFileSync(await d.path()) };
    };
    const pixels = page => page.evaluate(() => {
      const c = document.querySelector('#ms-preview'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 20) clear++;
      return { clear: clear / (d.length / 4), data: [...d] };
    });
    const distance = (a, b) => a.data.reduce((n, v, i) => n + Math.abs(v - b.data[i]), 0) / a.data.length;
    const page = await open('/editors/miniface-studio/');

    await step('importa dos imágenes', async () => {
      await page.setInputFiles('#ms-file', [face(7511), face(4522)]);
      await page.waitForFunction(() => document.querySelectorAll('[data-uid]').length >= 2);
      await page.waitForTimeout(500);
    });
    await step('mover y ampliar cambia la vista; Restablecer la recupera', async () => {
      await act(page, 'reset').click(); await page.waitForTimeout(500);
      const before = await pixels(page);
      await act(page, 'zoom-in-10').click(); await page.locator('.ms-stage').first().focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(500);
      const moved = distance(await pixels(page), before);
      assert.ok(moved > 3, `movido ${moved}`);
      await act(page, 'reset').click(); await page.waitForTimeout(500);
      const back = distance(await pixels(page), before);
      console.log('   diferencia media: movido', moved.toFixed(2), '· restablecido', back.toFixed(3));
      assert.ok(back < 0.5, `restablecido ${back}`);
    });
    await step('ID inválido no exporta; el válido genera el DDS del juego', async () => {
      await page.fill('#ms-player-id', 'abc'); await act(page, 'export-dds').click();
      assert.equal(await page.getAttribute('#ms-player-id', 'aria-invalid'), 'true');
      await page.fill('#ms-player-id', '7511');
      const dds = await download(page, 'export-dds');
      assert.equal(dds.name, 'player_7511.dds');
      assert.equal(dds.bytes.toString('latin1', 0, 4), 'DDS ');
      console.log('   DDS', dds.bytes.readUInt32LE(16) + '×' + dds.bytes.readUInt32LE(12), dds.bytes.toString('latin1', 84, 88), dds.bytes.length, 'bytes');
    });
    await step('PNG al tamaño pedido, ZIP y CPK', async () => {
      await page.fill('#ms-png-size', '256');
      const png = await download(page, 'export-png');
      assert.equal(png.bytes.readUInt32BE(16), 256);
      const zip = await download(page, 'export-zip');
      assert.ok(zip.bytes.includes('player_7511.dds'));
      const cpk = await download(page, 'export-cpk');
      assert.equal(cpk.bytes.toString('latin1', 0, 4), 'CPK ');
    });
    await step('quita el fondo con el modelo local y lo restaura', async () => {
      const jpg = await page.evaluate(async () => {   // fondo verde opaco detrás del jugador
        const img = new Image(); img.src = '/img/players/player_7511.webp'; await img.decode();
        const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
        x.fillStyle = '#3a7d44'; x.fillRect(0, 0, 512, 512); x.drawImage(img, 0, 0, 512, 512);
        return c.toDataURL('image/jpeg', .95).split(',')[1];
      });
      await page.setInputFiles('#ms-file', { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') });
      await page.waitForTimeout(600);
      const before = await pixels(page);
      await act(page, 'remove-bg').click();
      await page.waitForFunction(() => document.querySelector('[data-action="remove-bg"]').classList.contains('is-restore'), null, { timeout: 90000 });
      await page.waitForTimeout(300);
      const after = await pixels(page);
      console.log('   transparente', before.clear.toFixed(2), '→', after.clear.toFixed(2));
      assert.ok(after.clear > before.clear + 0.15);
      await act(page, 'remove-bg').click(); await page.waitForTimeout(400);
      assert.ok(Math.abs((await pixels(page)).clear - before.clear) < 0.02);
    });
    await step('encuadre automático con el detector local', async () => {
      for (let i = 0; i < 4; i++) await act(page, 'zoom-out-10').click();   // la deja mal encuadrada
      await page.waitForTimeout(500);
      const before = await pixels(page);
      await act(page, 'auto-frame').click();
      await page.waitForFunction(() => document.querySelector('[data-action="auto-frame"]').getAttribute('aria-busy') !== 'true', null, { timeout: 60000 });
      await page.waitForFunction(() => !document.querySelector('[data-action="undo-frame"]').disabled, null, { timeout: 5000 });
      await page.waitForTimeout(500);
      assert.ok(distance(await pixels(page), before) > 1);
    });
    let project;
    await step('guarda el proyecto y lo reabre en un navegador limpio', async () => {
      await page.click('#ms-tab-btn-project');
      project = await download(page, 'export-project');
      assert.match(project.name, /\.laqpmf$/);
      const other = await open('/editors/miniface-studio/');
      other.on('dialog', d => d.accept());
      await other.setInputFiles('#ms-project-file', { name: project.name, mimeType: 'application/zip', buffer: project.bytes });
      await other.waitForFunction(() => document.querySelectorAll('[data-uid]').length >= 3, null, { timeout: 15000 });
      assert.deepEqual(other.errors, []);
      await other.context().close();
    });
    await step('uso personal: JPG con nombre propio', async () => {
      await page.click('[data-mode="personal"]');
      await page.click('#ms-tab-btn-mini');
      await page.fill('#ms-file-base', 'Mi jugador'); await page.selectOption('#ms-format', { index: 1 });
      const img = await download(page, 'export-image');
      assert.match(img.name, /^Mi jugador\.(jpe?g|webp)$/);
    });
    if (process.env.LAQP_EDIT) await step('lee los planteles del EDIT', async () => {
      await page.click('[data-mode="pes2018"]'); await page.click('#ms-tab-btn-team');
      await page.setInputFiles('#ms-edit-file', process.env.LAQP_EDIT);
      await page.click('#ms-sub-player', { timeout: 60000 });
      await page.waitForFunction(() => !document.querySelector('#ms-player-global').disabled, null, { timeout: 60000 });
      await page.fill('#ms-player-global', '7511'); await page.waitForTimeout(500);
      console.log('  ', (await page.locator('#ms-view-player').innerText()).replace(/\s+/g, ' ').slice(0, 160));
      assert.match(await page.locator('#ms-view-player').innerText(), /messi/i);
    });
    assert.deepEqual(page.errors, []);

    await step('cinco idiomas y tres anchos sin desborde ni errores', async () => {
      for (const lang of ['', 'en/', 'pt/', 'it/', 'ar/']) for (const width of [1366, 820, 390]) {
        const p = await open(`/${lang}editors/miniface-studio/`, { viewport: { width, height: 850 }, isMobile: width < 500, hasTouch: width < 500 });
        await p.setInputFiles('#ms-file', face(7511));
        await p.waitForFunction(() => !document.querySelector('[data-action="export-dds"]').disabled);
        const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(over <= 0, `${lang || 'es/'} ${width}: ${over}px`);
        if (lang) assert.doesNotMatch(await p.locator('.ms-app').innerText(), /Quitar fondo|Restablecer|Jugador nuevo/, lang);
        assert.deepEqual(p.errors, []);
        if (process.env.CAPS) await p.screenshot({ path: `${process.env.CAPS}/ms-${lang.slice(0, 2) || 'es'}-${width}.png` });
        await p.context().close();
      }
    });
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
